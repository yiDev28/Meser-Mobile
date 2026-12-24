import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  resolveMobileCapabilities,
  type MenuItemDTO,
  type OrderDTO,
} from "../lib/types";
import { ApiError } from "../lib/api";
import { getCachedCatalog } from "../lib/cache";
import { imageCandidates } from "../lib/images";
import {
  Button,
  Input,
  ProductThumb,
  Spinner,
  formatMoney,
  formatTime,
  orderTypeColor,
} from "../components/ui";
import { Sheet, StatusChip } from "../components/kit";
import {
  AddIcon,
  CheckCircleIcon,
  MinusIcon,
  NotesIcon,
  OrderTypeIcon,
  SearchIcon,
} from "../components/icons";

export default function OrderDetailPage({
  orderId,
  active = true,
  setHeader,
  registerBack,
  refreshOrders,
  refreshSignal,
}: {
  orderId: string;
  active?: boolean;
  setHeader: (h: { title: ReactNode; subtitle?: ReactNode }) => void;
  registerBack: (fn: (() => void) | null) => void;
  refreshOrders: () => Promise<void>;
  refreshSignal?: { orderId: string; nonce: number } | null;
}) {
  const { api, connection, session, navigate, notify, handleAuthError } = useAuth();
  const capabilities = resolveMobileCapabilities(connection);
  const { resolvedTheme } = useTheme();
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [menuItems, setMenuItems] = useState<MenuItemDTO[]>([]);
  const [addSearch, setAddSearch] = useState("");
  const [addCart, setAddCart] = useState<Map<number, number>>(new Map());
  const [addingItems, setAddingItems] = useState(false);

  const openAddItemsSheet = useCallback(async () => {
    setAddSearch("");
    setAddCart(new Map());
    setAddSheetOpen(true);
    try {
      const cached = await getCachedCatalog();
      if (cached.menu?.menuItems?.length) {
        setMenuItems(cached.menu.menuItems);
      }
      if (api) {
        const fresh = await api.getMenu();
        setMenuItems(fresh.menuItems ?? []);
      }
    } catch {
      // Usar caché local si no hay red
    }
  }, [api]);

  const filteredAddItems = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (!q) return menuItems;
    return menuItems.filter((mi) =>
      (mi.product?.name ?? "").toLowerCase().includes(q)
    );
  }, [menuItems, addSearch]);

  const totalAddCount = useMemo(() => {
    let sum = 0;
    addCart.forEach((qty) => {
      sum += qty;
    });
    return sum;
  }, [addCart]);

  const updateAddQty = (menuItemId: number, delta: number) => {
    setAddCart((prev) => {
      const next = new Map(prev);
      const current = next.get(menuItemId) ?? 0;
      const updated = current + delta;
      if (updated <= 0) next.delete(menuItemId);
      else next.set(menuItemId, updated);
      return next;
    });
  };

  const handleSubmitAddItems = async () => {
    if (!api || !session || addingItems || totalAddCount === 0) return;
    setAddingItems(true);
    try {
      const items = Array.from(addCart.entries()).map(([menuItemId, quantity]) => ({
        menuItemId,
        quantity,
      }));
      const updated = await api.addItemsToOrder(orderId, items, session.userId);
      setOrder(updated);
      setAddSheetOpen(false);
      await refreshOrders();
      notify({
        type: "success",
        message: capabilities.kitchenKdsEnabled
          ? "Productos agregados a la orden"
          : "Ronda agregada a la cuenta",
      });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        handleAuthError(e);
        return;
      }
      notify({
        type: "error",
        message: e instanceof ApiError ? e.message : "No se pudieron agregar productos.",
      });
    } finally {
      setAddingItems(false);
    }
  };

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!api) return;
      try {
        const o = await api.getOrder(orderId);
        setOrder(o);
        if (!silent) setError("");
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          handleAuthError(e);
          return;
        } else if (!silent) {
          setError(e instanceof ApiError ? e.message : "No se pudo cargar la orden.");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [api, orderId, handleAuthError]
  );

  useEffect(() => {
    if (!active) return;
    void loadOrder();
  }, [active, loadOrder]);

  // Red de seguridad: si el evento SSE no llegó (app desconectada, etc.),
  // el detalle se refresca solo cada 10s mientras esté visible.
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void loadOrder(true), 10000);
    return () => window.clearInterval(timer);
  }, [active, loadOrder]);

  // Refresco inmediato cuando el servidor avisa que esta orden cambió.
  useEffect(() => {
    if (!active || !refreshSignal || refreshSignal.orderId !== orderId) return;
    void loadOrder(true);
  }, [active, refreshSignal, orderId, loadOrder]);

  useEffect(() => {
    if (!active) return;
    setHeader({
      title: order ? `Orden #${order.localNumber}` : "Detalle de orden",
      subtitle: order?.type?.name || "Cargando…",
    });
    registerBack(() => navigate({ name: "orders" }));
  }, [active, order, setHeader, registerBack, navigate]);

  async function handleAdvance() {
    if (!api || advancing) return;
    setAdvancing(true);
    try {
      const updated = await api.advanceOrderStatus(orderId);
      setOrder(updated);
      setShowConfirm(false);
      setError("");
      await refreshOrders();
      notify({ type: "success", message: `Orden #${updated.localNumber} entregada` });
      navigate({ name: "orders" });
    } catch (e) {
      setShowConfirm(false);
      if (e instanceof ApiError && e.status === 401) {
        handleAuthError(e);
        return;
      }
      if (e instanceof ApiError && e.status === 403) {
        if (!e.errorCode && /permiso/i.test(e.message)) {
          notify({ type: "error", message: e.message });
          return;
        }
        handleAuthError(e);
        return;
      }
      if (e instanceof ApiError && e.status === 0) {
        setOffline(true);
        notify({ type: "error", message: "Sin conexión: no se pudo marcar como entregada" });
        return;
      }
      notify({
        type: "error",
        message: e instanceof ApiError ? e.message : "No se pudo cambiar el estado de la orden.",
      });
    } finally {
      setAdvancing(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Spinner className="w-8 h-8" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-canvas">
        <p className="text-err font-semibold text-center mb-4">{error || "Orden no encontrada"}</p>
        <Button variant="secondary" onClick={() => navigate({ name: "orders" })}>
          Volver
        </Button>
      </div>
    );
  }

  const guest = order.guestCustomer;
  const customerName = guest?.name || order.metadataOrder?.[0]?.nameCustomer;
  const itemTotal = order.items.reduce(
    (s, it) => s + Number(it.menuItem?.price ?? 0) * Number(it.quantity ?? 0),
    0
  );
  const totalQty = order.items.reduce((s, it) => s + Number(it.quantity ?? 0), 0);
  const typeColor = orderTypeColor(
    order.type?.paramType,
    resolvedTheme === "dark",
    order.type?.colorLabel
  );

  return (
    <div className="min-h-screen flex flex-col animate-fade pb-32 bg-canvas topbar-offset">
      <main className="app-width flex-1 px-4 py-4 space-y-4">
        <div className="m-card-elevated border border-divider p-4">
          <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider">
            <span
              className="inline-flex items-center gap-1.5 min-w-0 truncate"
              style={{ color: typeColor }}
            >
              <OrderTypeIcon
                type={order.type?.paramType ?? ""}
                className="w-4 h-4 shrink-0"
              />
              <span className="truncate">{order.type?.name || "Pedido"}</span>
            </span>
            <span className="text-ink-muted font-semibold tabular-nums shrink-0">
              {formatTime(order.createdAt)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 mt-2">
            <p className="text-2xl font-black text-ink tabular-nums leading-none">
              Orden #{order.localNumber}
            </p>
            <StatusChip status={order.orderStatus} />
          </div>

          <div className="mt-3.5 pt-3 border-t border-dashed border-divider space-y-2">
            {order.table && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-ink-secondary">Mesa</span>
                <span className="font-bold text-ink">
                  {order.table.name.toLowerCase().startsWith("mesa")
                    ? order.table.name
                    : `Mesa ${order.table.name}`}
                </span>
              </div>
            )}
            {customerName && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-ink-secondary">Cliente</span>
                <span className="font-bold text-ink text-right">{customerName}</span>
              </div>
            )}
            {guest?.address && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-ink-secondary shrink-0">Dirección</span>
                <span className="text-sm text-ink text-right">{guest.address}</span>
              </div>
            )}
            {guest?.phone && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-ink-secondary">Teléfono</span>
                <span className="text-sm font-semibold text-ink tabular-nums">{guest.phone}</span>
              </div>
            )}
          </div>
        </div>

        <div className="m-card p-4">
          <h2 className="font-extrabold text-ink mb-3">Productos</h2>
          <div className="divide-y divide-divider">
            {order.items.map((item) => (
              <div key={item.id} className="py-3 flex items-center gap-3">
                <ProductThumb
                  src={imageCandidates(api?.base ?? "", item.menuItem?.product ?? {})}
                  alt={item.menuItem?.product?.name ?? ""}
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-ink leading-snug">
                    {item.menuItem?.product?.name}
                  </p>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    {item.itemStatus && <StatusChip status={item.itemStatus} />}
                    {item.menuItem?.price && (
                      <span className="text-xs text-ink-muted tabular-nums">
                        {formatMoney(item.menuItem.price)} c/u
                      </span>
                    )}
                  </div>
                  {item.notes && (
                    <p className="text-xs text-ink-secondary mt-1.5 flex items-center gap-1">
                      <NotesIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.notes}</span>
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-0.5 shrink-0">
                  {item.menuItem?.price && (
                    <span className="font-extrabold text-ink tabular-nums">
                      {formatMoney(Number(item.menuItem.price) * Number(item.quantity ?? 0))}
                    </span>
                  )}
                  <span className="text-xs font-bold text-ink-muted tabular-nums">
                    x{item.quantity}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {order.metadataOrder?.[0]?.notesOrder && (
            <p className="text-xs text-ink-secondary mt-3 bg-surface-subtle rounded-[10px] px-3 py-2.5 flex items-start gap-1.5">
              <NotesIcon className="w-4 h-4 shrink-0 mt-0.5 text-ink-muted" />
              <span>Nota de la orden: {order.metadataOrder[0].notesOrder}</span>
            </p>
          )}

          <div className="mt-4 pt-3 border-t border-divider flex items-center justify-between">
            <span className="text-sm text-ink-secondary">Productos de la orden</span>
            <span className="font-bold text-ink tabular-nums">{totalQty}</span>
          </div>
          <div className="mt-3 pt-3 border-t border-divider flex items-center justify-between">
            <span className="font-extrabold text-ink">Total</span>
            <span className="text-xl font-black text-brand tabular-nums">
              {formatMoney(itemTotal)}
            </span>
          </div>
        </div>

        {order.orderStatus?.paramStatus !== "INVOICED" &&
          order.orderStatus?.paramStatus !== "CANCELED" && (
            <div className="m-card p-4">
              <Button
                full
                size="lg"
                variant="primary"
                onClick={() => void openAddItemsSheet()}
              >
                <AddIcon className="w-5 h-5" />
                {capabilities.kitchenKdsEnabled
                  ? "Agregar productos"
                  : "Agregar ronda / productos"}
              </Button>
            </div>
          )}

        {capabilities.kitchenKdsEnabled &&
          order.orderStatus?.paramStatus === "READY" && (
          <div className="m-card p-4">
            <p className="font-extrabold text-ink">Orden lista para entregar</p>
            <p className="text-xs text-ink-secondary mt-0.5 mb-3.5">
              Confirma la entrega en mesa para avanzar el estado del pedido.
            </p>
            <Button
              full
              size="lg"
              variant="primary"
              disabled={advancing}
              onClick={() => setShowConfirm(true)}
            >
              {advancing ? (
                <Spinner onDark />
              ) : (
                <>
                  <CheckCircleIcon className="w-5 h-5" />
                  Marcar como entregado
                </>
              )}
            </Button>
            {offline && (
              <p className="text-xs font-semibold text-warn mt-2.5">
                Necesitas conexión con el servidor para marcar la orden como entregada.
              </p>
            )}
          </div>
        )}
      </main>

      {addSheetOpen && (
        <Sheet open keyboardAware onClose={() => setAddSheetOpen(false)}>
          <div className="space-y-3">
            <p className="text-lg font-extrabold text-ink">
              {capabilities.kitchenKdsEnabled
                ? "Agregar productos"
                : "Agregar ronda"}
            </p>
            <div className="relative">
              <SearchIcon className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
                placeholder="Buscar producto..."
                className="pl-9"
              />
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-divider -mx-1 px-1">
              {filteredAddItems.length === 0 ? (
                <p className="text-xs text-ink-muted py-8 text-center">
                  No se encontraron productos.
                </p>
              ) : (
                filteredAddItems.map((mi) => {
                  const qty = addCart.get(mi.id) ?? 0;
                  return (
                    <div
                      key={mi.id}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink leading-snug">
                          {mi.product?.name}
                        </p>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {formatMoney(mi.price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {qty > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateAddQty(mi.id, -1)}
                              className="w-8 h-8 rounded-[8px] bg-surface-subtle text-ink flex items-center justify-center"
                            >
                              <MinusIcon className="w-4 h-4" />
                            </button>
                            <span className="w-6 text-center text-sm font-black tabular-nums text-ink">
                              {qty}
                            </span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => updateAddQty(mi.id, 1)}
                          className="w-8 h-8 rounded-[8px] m-brand-gradient text-white flex items-center justify-center"
                        >
                          <AddIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="flex gap-2.5 pt-2">
              <Button
                full
                variant="secondary"
                onClick={() => setAddSheetOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                full
                variant="primary"
                disabled={addingItems || totalAddCount === 0}
                onClick={() => void handleSubmitAddItems()}
              >
                {addingItems ? (
                  <Spinner onDark />
                ) : (
                  `Agregar (${totalAddCount})`
                )}
              </Button>
            </div>
          </div>
        </Sheet>
      )}

      {showConfirm && (
        <Sheet open onClose={() => setShowConfirm(false)}>
          <p className="text-lg font-extrabold text-ink mb-2">¿Marcar como entregada?</p>
          <p className="text-sm text-ink-secondary mb-6">
            La orden <span className="font-bold text-ink tabular-nums">#{order?.localNumber}</span> pasará al siguiente estado.
          </p>
          <div className="flex gap-3">
            <Button full variant="secondary" onClick={() => setShowConfirm(false)}>
              Cancelar
            </Button>
            <Button
              full
              variant="primary"
              disabled={advancing}
              onClick={() => void handleAdvance()}
            >
              {advancing ? <Spinner onDark /> : "Sí, entregar"}
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
