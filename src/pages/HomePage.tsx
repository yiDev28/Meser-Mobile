import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  resolveMobileCapabilities,
  type OrderDTO,
  type OrderTypeDTO,
  type TableDTO,
} from "../lib/types";
import type { PendingOrder } from "../lib/cache";
import { getCachedCatalog, saveCachedTables } from "../lib/cache";
import { Button, EmptyState, Spinner, orderTypeColor } from "../components/ui";
import { OrderCard, PendingOrderCard, TableSuggestionSheet } from "../components/kit";
import { OrderTypeIcon, ShoppingCartIcon } from "../components/icons";

export default function HomePage({
  orders,
  pending,
  loading,
  error,
  onRetryPending,
  onRemovePending,
  onChangePendingTable,
  catalogSignal,
  active = true,
  resetFilterNonce = 0,
}: {
  orders: OrderDTO[];
  pending: PendingOrder[];
  loading: boolean;
  error: string;
  onRetryPending: () => void;
  onRemovePending: (localId: string) => void;
  onChangePendingTable?: (localId: string, tableId: number, tableLabel: string) => Promise<void> | void;
  catalogSignal?: { kind: "tables" | "full"; nonce: number } | null;
  active?: boolean;
  resetFilterNonce?: number;
}) {
  const { navigate, api, connection } = useAuth();
  const capabilities = useMemo(() => resolveMobileCapabilities(connection), [connection]);
  const { resolvedTheme } = useTheme();
  const [types, setTypes] = useState<OrderTypeDTO[]>([]);
  const [typeFilter, setTypeFilter] = useState<number | null>(null);
  const [pendingToReassign, setPendingToReassign] = useState<PendingOrder | null>(null);
  const [tables, setTables] = useState<TableDTO[]>([]);
  const [reassignBusy, setReassignBusy] = useState(false);

  // Al volver a la pantalla principal o tocar "Órdenes", siempre mostrar todas sin filtro retenido
  useEffect(() => {
    if (active) setTypeFilter(null);
  }, [active, resetFilterNonce]);

  async function openChangeTableForPending(order: PendingOrder) {
    setPendingToReassign(order);
    const cached = await getCachedCatalog();
    if (cached.tables?.length) setTables(cached.tables);
    if (api) {
      try {
        const fresh = await api.getTables();
        setTables(fresh);
        void saveCachedTables(fresh).catch(() => undefined);
      } catch {
        // use cached
      }
    }
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await getCachedCatalog();
      if (alive && cached.types?.length) setTypes(cached.types);
      if (api) {
        try {
          const fresh = await api.getOrderTypes();
          if (alive && fresh.length) setTypes(fresh);
        } catch {
          /* keep cached */
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [api, catalogSignal?.nonce]);

  const visibleTypes = useMemo(() => {
    const bType = String(connection?.businessType ?? "").toUpperCase();
    const isBarLike = bType === "BAR" || bType === "GASTROBAR";
    const allowedTypes = types.filter((t) => {
      if (t.paramType === "DELIVERY") return capabilities.deliveryEnabled;
      if (t.paramType === "CARRY") return capabilities.carryEnabled;
      if (t.paramType === "ONSITE") return capabilities.tablesEnabled;
      if (t.paramType === "COUNTER") return capabilities.counterOrderTypeEnabled;
      return true;
    });
    const seen = new Map<string, { id: number | null; name: string; paramType: string; colorLabel?: string }>();
    for (const t of allowedTypes) {
      const displayName =
        t.paramType === "COUNTER" && isBarLike ? "Mostrador / Barra" : t.name;
      seen.set(t.paramType, {
        id: t.id,
        name: displayName,
        paramType: t.paramType,
        colorLabel: t.colorLabel,
      });
    }
    for (const o of orders) {
      if (!o.type || seen.has(o.type.paramType)) continue;
      const displayName =
        o.type.paramType === "COUNTER" && isBarLike ? "Mostrador / Barra" : o.type.name;
      seen.set(o.type.paramType, {
        id: o.type.id,
        name: displayName,
        paramType: o.type.paramType,
        colorLabel: o.type.colorLabel,
      });
    }
    return [...seen.values()];
  }, [types, orders, capabilities, connection?.businessType]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      const key = o.type?.paramType ?? "";
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [orders]);

  const filteredOrders = useMemo(
    () => (typeFilter === null ? orders : orders.filter((o) => o.type?.id === typeFilter)),
    [orders, typeFilter]
  );

  return (
    <div className="min-h-screen flex flex-col animate-fade pb-28 bg-canvas topbar-offset">
      <main className="app-width flex-1 px-4 pt-3 space-y-3.5">
        {error && orders.length === 0 && pending.length === 0 && (
          <div className="bg-[#b91c1c] text-white text-sm font-semibold px-4 py-3 rounded-[10px]">
            {error}
          </div>
        )}

        {pending.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-extrabold text-warn uppercase tracking-wide flex items-center gap-2">
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-[6px] bg-[#b45309] text-white text-[11px] font-bold tabular-nums">
                {pending.length}
              </span>
              Pendientes por sincronizar
            </h2>
            {pending.map((p) => (
              <PendingOrderCard
                key={p.localId}
                order={p}
                onRetry={onRetryPending}
                onRemove={() => onRemovePending(p.localId)}
                onChangeTable={
                  onChangePendingTable ? () => void openChangeTableForPending(p) : undefined
                }
              />
            ))}
          </section>
        )}

        {pendingToReassign && (
          <TableSuggestionSheet
            open
            occupiedTableName={
              pendingToReassign.snapshot?.label ||
              tables.find((t) => t.id === pendingToReassign.payload.tableId)?.name ||
              ""
            }
            preferredLocationId={
              tables.find((t) => t.id === pendingToReassign.payload.tableId)?.locationId ?? null
            }
            preferredLocationName={
              tables.find((t) => t.id === pendingToReassign.payload.tableId)?.locationName ?? null
            }
            tables={tables}
            busy={reassignBusy}
            actionLabel="Elige otra mesa libre para sincronizar este pedido de inmediato"
            onClose={() => {
              if (!reassignBusy) setPendingToReassign(null);
            }}
            onSelectTable={async (t) => {
              if (!onChangePendingTable || reassignBusy) return;
              setReassignBusy(true);
              try {
                const clean = t.name.replace(/^Mesa\s*/i, "").trim();
                const label = clean ? `Mesa ${clean}` : t.name;
                await onChangePendingTable(pendingToReassign.localId, t.id, label);
                setPendingToReassign(null);
              } finally {
                setReassignBusy(false);
              }
            }}
          />
        )}

        {visibleTypes.length > 1 && (
          <section
            className={`grid gap-2 pt-0.5 ${
              visibleTypes.length === 2 || visibleTypes.length >= 4
                ? "grid-cols-2"
                : "grid-cols-3"
            }`}
          >
            {visibleTypes.map((vt) => {
              const count = counts.get(vt.paramType) ?? 0;
              const typeColor = orderTypeColor(
                vt.paramType,
                resolvedTheme === "dark",
                vt.colorLabel
              );
              const selected = typeFilter === vt.id;
              return (
                <button
                  key={vt.paramType}
                  type="button"
                  onClick={() => setTypeFilter((prev) => (prev === vt.id ? null : vt.id))}
                  aria-pressed={selected}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-[12px] py-2.5 px-2 transition-all duration-150 active:scale-[0.98] ${
                    selected
                      ? "m-brand-gradient shadow-xs"
                      : "bg-surface border border-divider text-ink"
                  }`}
                >
                  <span
                    className="relative inline-flex items-center justify-center"
                    style={selected ? undefined : { color: typeColor }}
                  >
                    <OrderTypeIcon type={vt.paramType} className="w-5 h-5" />
                    {count > 0 && (
                      <span
                        className={`absolute -top-1.5 -right-3.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold tabular-nums flex items-center justify-center ${
                          selected
                            ? "bg-white text-brand"
                            : "bg-surface-subtle text-ink"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-xs font-bold text-center leading-tight w-full truncate ${
                      selected ? "text-white" : "text-ink"
                    }`}
                  >
                    {vt.name}
                  </span>
                </button>
              );
            })}
          </section>
        )}

        {loading && filteredOrders.length === 0 && pending.length === 0 ? (
          <div className="flex justify-center py-12">
            <Spinner className="w-8 h-8" />
          </div>
        ) : filteredOrders.length === 0 ? (
          <EmptyState
            icon={<ShoppingCartIcon className="w-7 h-7" />}
            title={typeFilter === null ? "Sin pedidos en curso" : "Sin pedidos de este tipo"}
            subtitle={
              typeFilter === null
                ? "Toca el botón Nuevo para tomar un pedido"
                : "No hay pedidos activos con este filtro."
            }
            action={
              typeFilter !== null ? (
                <Button
                  variant="secondary"
                  className="mt-4"
                  onClick={() => setTypeFilter(null)}
                >
                  Quitar filtro
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-5 pt-3 tab:grid-cols-2 wide:grid-cols-3">
            {filteredOrders.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                onClick={() => navigate({ name: "order-detail", orderId: o.id })}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
