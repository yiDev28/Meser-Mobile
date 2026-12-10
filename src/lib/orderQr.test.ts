import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeBusinessHash,
  findMatchingFreeTable,
  parseCustomerOrderQr,
  resolveOrderQrItems,
  stripColombianDialCode,
  type CustomerOrderQrPayload,
} from "./orderQr.ts";
import type { MenuDTO, MenuItemDTO, TableDTO } from "./types.ts";

function makeMenuItem(id: number, name: string, price: string): MenuItemDTO {
  return {
    id,
    menuId: 10,
    price,
    product: {
      id: id * 100,
      name,
      description: null,
      urlImage: null,
      imagePath: null,
      productCategory: {
        id: 1,
        name: "Platos",
        urlImage: null,
        imagePath: null,
      },
    },
  };
}

describe("computeBusinessHash", () => {
  it("es determinista, insensible a mayúsculas/espacios y retorna 8 chars hex", () => {
    const clientId = "550e8400-e29b-41d4-a716-446655440000";
    const h1 = computeBusinessHash(clientId);
    const h2 = computeBusinessHash(`  ${clientId.toUpperCase()}  `);
    assert.equal(h1, h2);
    assert.match(h1, /^[0-9a-f]{8}$/);
  });

  it("produce hashes distintos para negocios distintos", () => {
    const a = computeBusinessHash("550e8400-e29b-41d4-a716-446655440000");
    const b = computeBusinessHash("550e8400-e29b-41d4-a716-446655440001");
    assert.notEqual(a, b);
  });
});

describe("parseCustomerOrderQr", () => {
  const clientId = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
  const businessCode = computeBusinessHash(clientId);

  it("acepta un payload válido y sanitiza notas", () => {
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode.toUpperCase(),
      m: 10,
      r: "AbCdEf1234567890",
      i: [
        [101, 2, "  Sin cebolla\x00\x07\n  "],
        [102, 1],
      ],
      n: "  Traer\x1f cubiertos  ",
    });

    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.payload.c, businessCode);
    assert.equal(res.payload.m, 10);
    assert.equal(res.payload.r, "AbCdEf1234567890");
    assert.deepEqual(res.payload.i, [
      [101, 2, "Sin cebolla"],
      [102, 1],
    ]);
    assert.equal(res.payload.n, "Traer cubiertos");
  });

  it("trunca notas de ítem a 50 chars y nota general a 80 chars", () => {
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[5, 1, "a".repeat(80)]],
      n: "b".repeat(120),
    });

    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.payload.i[0][2]?.length, 50);
    assert.equal(res.payload.n?.length, 80);
  });

  it("rechaza payloads mayores a 4096 bytes antes de parsear", () => {
    const oversized = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[1, 1]],
      n: "x".repeat(4200),
    });
    const res = parseCustomerOrderQr(oversized, clientId);
    assert.equal(res.ok, false);
  });

  it("rechaza un QR de conexión LAN de MeserDesktop", () => {
    const lanQr = JSON.stringify({
      v: 1,
      host: "192.168.1.10",
      port: 3457,
      clientId,
      clientName: "Restaurante Demo",
    });
    const res = parseCustomerOrderQr(lanQr, clientId);
    assert.equal(res.ok, false);
  });

  it("rechaza un QR de otro establecimiento", () => {
    const otherCode = computeBusinessHash("00000000-0000-0000-0000-000000000099");
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: otherCode,
      m: 10,
      r: "ref_123456789012",
      i: [[1, 2]],
    });
    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error, "Este QR pertenece a otro establecimiento.");
    }
  });

  it("rechaza cantidades fuera de rango (0, negativas, >99, decimales)", () => {
    for (const badQty of [0, -1, 100, 1.5]) {
      const raw = JSON.stringify({
        t: "mo",
        v: 1,
        c: businessCode,
        m: 10,
        r: "ref_123456789012",
        i: [[1, badQty]],
      });
      const res = parseCustomerOrderQr(raw, clientId);
      assert.equal(res.ok, false);
    }
  });

  it("usa ot='ONSITE' por defecto cuando se omite (retrocompatibilidad Fase 1)", () => {
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[101, 1]],
    });
    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.payload.ot, "ONSITE");
    assert.equal(res.payload.tb, undefined);
    assert.equal(res.payload.cn, undefined);
  });

  it("acepta QR con ot='ONSITE' y mesa sugerida tb sanitizada a máx. 20 chars", () => {
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[101, 1]],
      ot: "ONSITE",
      tb: "  5\x00\n  ",
      cn: "Ignorado en onsite",
    });
    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.payload.ot, "ONSITE");
    assert.equal(res.payload.tb, "5");
    assert.equal(res.payload.cn, undefined);

    const longTbRaw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[101, 1]],
      ot: "ONSITE",
      tb: "Terraza VIP 123456789012345",
    });
    const longRes = parseCustomerOrderQr(longTbRaw, clientId);
    assert.equal(longRes.ok, true);
    if (!longRes.ok) return;
    assert.equal(longRes.payload.tb?.length, 20);
  });

  it("acepta QR con ot='CARRY' y nombre de cliente cn sanitizado a máx. 60 chars", () => {
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[101, 2]],
      ot: "CARRY",
      cn: "  Carlos\x07  ",
      tb: "Ignorada en carry",
    });
    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.payload.ot, "CARRY");
    assert.equal(res.payload.cn, "Carlos");
    assert.equal(res.payload.tb, undefined);

    const longCnRaw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[101, 1]],
      ot: "CARRY",
      cn: "C".repeat(80),
    });
    const longRes = parseCustomerOrderQr(longCnRaw, clientId);
    assert.equal(longRes.ok, true);
    if (!longRes.ok) return;
    assert.equal(longRes.payload.cn?.length, 60);
  });

  it("rechaza valores inválidos de ot", () => {
    const raw = JSON.stringify({
      t: "mo",
      v: 1,
      c: businessCode,
      m: 10,
      r: "ref_123456789012",
      i: [[101, 1]],
      ot: "DELIVERY",
    });
    const res = parseCustomerOrderQr(raw, clientId);
    assert.equal(res.ok, false);
  });
});

describe("stripColombianDialCode", () => {
  it("limpia prefijo +57, 0057 y 573 de 12 dígitos manteniendo números locales intactos", () => {
    assert.equal(stripColombianDialCode("+57 300 123 4567"), "3001234567");
    assert.equal(stripColombianDialCode("(+57) 300-123-4567"), "3001234567");
    assert.equal(stripColombianDialCode("0057 300 123 4567"), "3001234567");
    assert.equal(stripColombianDialCode("573109876543"), "3109876543");
    assert.equal(stripColombianDialCode("3001234567"), "3001234567");
    assert.equal(stripColombianDialCode("5731234"), "5731234");
  });
});

describe("findMatchingFreeTable", () => {
  function makeTable(id: number, name: string, statusTab: "FREE" | "OCCUPIED" = "FREE"): TableDTO {
    return { id, name, seats: 4, statusTab };
  }

  it("encuentra mesa libre quitando prefijo 'Mesa ' o '#' ('5' -> 'Mesa 5')", () => {
    const tables: TableDTO[] = [
      makeTable(1, "Mesa 1", "FREE"),
      makeTable(5, "Mesa 5", "FREE"),
      makeTable(6, "Mesa 6", "OCCUPIED"),
    ];
    assert.equal(findMatchingFreeTable("5", tables)?.id, 5);
    assert.equal(findMatchingFreeTable("#5", tables)?.id, 5);
    assert.equal(findMatchingFreeTable("  mesa   5 ", tables)?.id, 5);
  });

  it("normaliza tildes y mayúsculas en coincidencia exacta", () => {
    const tables: TableDTO[] = [makeTable(10, "Salón 1", "FREE")];
    assert.equal(findMatchingFreeTable("salon 1", tables)?.id, 10);
  });

  it("retorna null cuando la mesa coincidente está ocupada", () => {
    const tables: TableDTO[] = [
      makeTable(1, "Mesa 1", "FREE"),
      makeTable(5, "Mesa 5", "OCCUPIED"),
    ];
    assert.equal(findMatchingFreeTable("5", tables), null);
    assert.equal(findMatchingFreeTable("Mesa 5", tables), null);
  });

  it("retorna null cuando la coincidencia libre es ambigua", () => {
    const tables: TableDTO[] = [
      makeTable(1, "Mesa 5", "FREE"),
      makeTable(2, "Mesa 5", "FREE"),
    ];
    assert.equal(findMatchingFreeTable("5", tables), null);
    assert.equal(findMatchingFreeTable("Mesa 5", tables), null);
  });
});

describe("resolveOrderQrItems", () => {
  const menu: MenuDTO = {
    id: 10,
    name: "Menú Principal",
    menuItems: [
      makeMenuItem(101, "Bandeja Paisa", "35000"),
      makeMenuItem(102, "Jugo de Mora", "8500"),
    ],
  };

  it("resuelve precios reales del POS local, cuenta no disponibles y detecta menuMismatch", () => {
    const payload: CustomerOrderQrPayload = {
      t: "mo",
      v: 1,
      c: "a1b2c3d4",
      m: 99,
      r: "ref_123456789012",
      i: [
        [101, 2, "Sin chicharrón"],
        [999, 1],
        [102, 3],
      ],
    };

    const resolved = resolveOrderQrItems(payload, menu);
    assert.equal(resolved.matched.length, 2);
    assert.equal(resolved.matched[0].menuItem.price, "35000");
    assert.equal(resolved.matched[0].quantity, 2);
    assert.equal(resolved.matched[0].notes, "Sin chicharrón");
    assert.equal(resolved.matched[1].menuItem.price, "8500");
    assert.equal(resolved.matched[1].quantity, 3);
    assert.equal(resolved.unavailableCount, 1);
    assert.equal(resolved.menuMismatch, true);
  });

  it("reporta menuMismatch=false cuando el menuId coincide", () => {
    const payload: CustomerOrderQrPayload = {
      t: "mo",
      v: 1,
      c: "a1b2c3d4",
      m: 10,
      r: "ref_123456789012",
      i: [[101, 1]],
    };
    const resolved = resolveOrderQrItems(payload, menu);
    assert.equal(resolved.menuMismatch, false);
    assert.equal(resolved.unavailableCount, 0);
  });
});
