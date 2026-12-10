import type { CartItem, MenuDTO, MenuItemDTO, TableDTO } from "./types";

export const ORDER_QR_MAX_BYTES = 4096;
export const ORDER_QR_MAX_ITEMS = 50;
export const ORDER_QR_MAX_QTY = 99;
export const ORDER_QR_MAX_ITEM_NOTE = 50;
export const ORDER_QR_MAX_ORDER_NOTE = 80;
export const ORDER_QR_MAX_TABLE_HINT = 20;
export const ORDER_QR_MAX_CUSTOMER_NAME = 60;

const SENT_QR_REFS_STORAGE_KEY = "meser_sent_qr_refs_v1";
const SENT_QR_REFS_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const SENT_QR_REFS_MAX_ENTRIES = 200;

export interface CustomerOrderQrPayload {
  t: "mo";
  v: 1;
  c: string;
  m: number;
  r: string;
  i: Array<[number, number] | [number, number, string]>;
  n?: string;
  ot?: "ONSITE" | "CARRY";
  tb?: string;
  cn?: string;
}

export type ParseCustomerOrderQrResult =
  | { ok: true; payload: CustomerOrderQrPayload }
  | { ok: false; error: string };

export interface ResolvedOrderQrItems {
  matched: CartItem[];
  unavailableCount: number;
  menuMismatch: boolean;
}

export interface SentQrRefEntry {
  orderNumber: number | null;
  at: number;
}

/**
 * Hash determinista FNV-1a 32-bit en 8 caracteres hexadecimales.
 * Idéntico bit por bit a `computeBusinessHash` en `meser-api`.
 */
export function computeBusinessHash(clientId: string): string {
  const input = (clientId ?? "").trim().toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function sanitizeNote(raw: string, maxLen: number): string {
  // Remueve caracteres de control ASCII (0x00-0x1F y 0x7F)
  let cleaned = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    }
  }
  return cleaned.trim().slice(0, maxLen);
}

function byteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export function parseCustomerOrderQr(
  raw: string,
  expectedClientId?: string
): ParseCustomerOrderQrResult {
  if (typeof raw !== "string") {
    return { ok: false, error: "Código QR vacío o inválido." };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "No se leyó ningún código QR." };
  }
  if (byteLength(trimmed) > ORDER_QR_MAX_BYTES) {
    return { ok: false, error: "El código QR excede el tamaño permitido." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "Este código QR no corresponde a un pedido de Meser." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Este código QR no corresponde a un pedido de Meser." };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.t !== "mo" || obj.v !== 1) {
    return { ok: false, error: "Este código QR no corresponde a un pedido de Meser." };
  }

  if (typeof obj.c !== "string" || !/^[0-9a-f]{8}$/i.test(obj.c)) {
    return { ok: false, error: "El código QR del pedido es inválido." };
  }

  if (typeof obj.m !== "number" || !Number.isSafeInteger(obj.m) || obj.m <= 0) {
    return { ok: false, error: "El código QR del pedido es inválido." };
  }

  if (typeof obj.r !== "string" || !/^[A-Za-z0-9_-]{12,32}$/.test(obj.r)) {
    return { ok: false, error: "El código QR del pedido es inválido." };
  }

  if (expectedClientId && expectedClientId.trim() !== "") {
    const expectedHash = computeBusinessHash(expectedClientId);
    if (obj.c.toLowerCase() !== expectedHash) {
      return { ok: false, error: "Este QR pertenece a otro establecimiento." };
    }
  }

  if (!Array.isArray(obj.i) || obj.i.length < 1 || obj.i.length > ORDER_QR_MAX_ITEMS) {
    return { ok: false, error: "El pedido del QR no contiene productos válidos." };
  }

  const cleanItems: Array<[number, number] | [number, number, string]> = [];
  for (const entry of obj.i) {
    if (!Array.isArray(entry) || (entry.length !== 2 && entry.length !== 3)) {
      return { ok: false, error: "El formato de productos del QR es inválido." };
    }
    const [id, qty, rawNote] = entry as [unknown, unknown, unknown];
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
      return { ok: false, error: "El formato de productos del QR es inválido." };
    }
    if (
      typeof qty !== "number" ||
      !Number.isSafeInteger(qty) ||
      qty < 1 ||
      qty > ORDER_QR_MAX_QTY
    ) {
      return { ok: false, error: "Cantidad inválida en el código QR del pedido." };
    }
    if (rawNote !== undefined && typeof rawNote !== "string") {
      return { ok: false, error: "Nota inválida en el código QR del pedido." };
    }
    const cleanNote = typeof rawNote === "string" ? sanitizeNote(rawNote, ORDER_QR_MAX_ITEM_NOTE) : "";
    if (cleanNote) {
      cleanItems.push([id, qty, cleanNote]);
    } else {
      cleanItems.push([id, qty]);
    }
  }

  let cleanOrderNote: string | undefined;
  if (obj.n !== undefined) {
    if (typeof obj.n !== "string") {
      return { ok: false, error: "Nota general inválida en el código QR del pedido." };
    }
    const sanitized = sanitizeNote(obj.n, ORDER_QR_MAX_ORDER_NOTE);
    if (sanitized) cleanOrderNote = sanitized;
  }

  let orderType: "ONSITE" | "CARRY" = "ONSITE";
  if (obj.ot !== undefined) {
    if (obj.ot !== "ONSITE" && obj.ot !== "CARRY") {
      return { ok: false, error: "Tipo de pedido inválido en el código QR del pedido." };
    }
    orderType = obj.ot;
  }

  let cleanTable: string | undefined;
  if (obj.tb !== undefined) {
    if (typeof obj.tb !== "string") {
      return { ok: false, error: "Mesa sugerida inválida en el código QR del pedido." };
    }
    if (orderType === "ONSITE") {
      const sanitized = sanitizeNote(obj.tb, ORDER_QR_MAX_TABLE_HINT);
      if (sanitized) cleanTable = sanitized;
    }
  }

  let cleanCustomerName: string | undefined;
  if (obj.cn !== undefined) {
    if (typeof obj.cn !== "string") {
      return { ok: false, error: "Nombre de cliente inválido en el código QR del pedido." };
    }
    if (orderType === "CARRY") {
      const sanitized = sanitizeNote(obj.cn, ORDER_QR_MAX_CUSTOMER_NAME);
      if (sanitized) cleanCustomerName = sanitized;
    }
  }

  const payload: CustomerOrderQrPayload = {
    t: "mo",
    v: 1,
    c: obj.c.toLowerCase(),
    m: obj.m,
    r: obj.r,
    i: cleanItems,
    ot: orderType,
    ...(cleanOrderNote ? { n: cleanOrderNote } : {}),
    ...(cleanTable ? { tb: cleanTable } : {}),
    ...(cleanCustomerName ? { cn: cleanCustomerName } : {}),
  };

  return { ok: true, payload };
}

export function stripColombianDialCode(raw: string): string {
  if (!raw) return "";
  let cleaned = raw.replace(/[\s\-()]+/g, "");
  if (cleaned.startsWith("+57")) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith("0057")) {
    cleaned = cleaned.slice(4);
  }
  let digits = cleaned.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("573")) {
    digits = digits.slice(2);
  }
  return digits;
}

function normalizeTableLabel(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

function stripTablePrefix(normalized: string): string {
  return normalized.replace(/^(?:mesa\s+|#\s*)+/, "").trim();
}

export function findMatchingFreeTable(
  suggestedTable: string | null | undefined,
  tables: TableDTO[]
): TableDTO | null {
  if (!suggestedTable) return null;
  const target = normalizeTableLabel(suggestedTable);
  if (!target) return null;

  const freeTables = tables.filter((t) => t.statusTab === "FREE");
  if (freeTables.length === 0) return null;

  const exactMatches = freeTables.filter((t) => normalizeTableLabel(t.name) === target);
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1) return null;

  const strippedTarget = stripTablePrefix(target);
  if (!strippedTarget) return null;

  const prefixMatches = freeTables.filter(
    (t) => stripTablePrefix(normalizeTableLabel(t.name)) === strippedTarget
  );
  return prefixMatches.length === 1 ? prefixMatches[0] : null;
}

export function combineNotes(existing: string, incoming: string): string {
  const a = existing.trim();
  const b = incoming.trim();
  if (!a) return b;
  if (!b) return a;
  if (a.toLowerCase() === b.toLowerCase()) return a;
  return `${a} · ${b}`;
}

export function resolveOrderQrItems(
  payload: CustomerOrderQrPayload,
  menu: MenuDTO | null
): ResolvedOrderQrItems {
  const menuItems = menu?.menuItems ?? [];
  const byId = new Map<number, MenuItemDTO>();
  for (const item of menuItems) {
    byId.set(item.id, item);
  }

  const matchedById = new Map<number, CartItem>();
  let unavailableCount = 0;

  for (const entry of payload.i) {
    const id = entry[0];
    const qty = entry[1];
    const note = entry[2] ?? "";
    const posItem = byId.get(id);
    if (!posItem) {
      unavailableCount += 1;
      continue;
    }
    const existing = matchedById.get(id);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + qty, ORDER_QR_MAX_QTY);
      existing.notes = combineNotes(existing.notes, note);
    } else {
      matchedById.set(id, {
        menuItem: posItem,
        quantity: qty,
        notes: note,
      });
    }
  }

  return {
    matched: Array.from(matchedById.values()),
    unavailableCount,
    menuMismatch: Boolean(menu && menu.id !== payload.m),
  };
}

function readSentQrRefsMap(now = Date.now()): Record<string, SentQrRefEntry> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(SENT_QR_REFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, SentQrRefEntry> = {};
    for (const [ref, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== "object") continue;
      const entry = val as Record<string, unknown>;
      const at = typeof entry.at === "number" ? entry.at : 0;
      if (at <= 0 || now - at > SENT_QR_REFS_TTL_MS) continue;
      const orderNumber =
        typeof entry.orderNumber === "number" && Number.isFinite(entry.orderNumber)
          ? entry.orderNumber
          : null;
      result[ref] = { orderNumber, at };
    }
    return result;
  } catch {
    return {};
  }
}

export function findRecentlySentQrRef(ref: string): SentQrRefEntry | null {
  if (!ref) return null;
  const map = readSentQrRefsMap();
  return map[ref] ?? null;
}

export function recordSentQrRefs(refs: string[], orderNumber: number | null): void {
  if (!refs.length || typeof localStorage === "undefined") return;
  try {
    const now = Date.now();
    const map = readSentQrRefsMap(now);
    for (const ref of refs) {
      if (!ref) continue;
      map[ref] = { orderNumber, at: now };
    }
    const entries = Object.entries(map);
    if (entries.length > SENT_QR_REFS_MAX_ENTRIES) {
      entries.sort((a, b) => b[1].at - a[1].at);
      entries.length = SENT_QR_REFS_MAX_ENTRIES;
    }
    const pruned: Record<string, SentQrRefEntry> = {};
    for (const [k, v] of entries) {
      pruned[k] = v;
    }
    localStorage.setItem(SENT_QR_REFS_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignorar errores de cuota o storage bloqueado
  }
}
