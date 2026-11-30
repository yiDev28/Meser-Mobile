import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import type { OrderDTO } from "../lib/types";
import { ApiError } from "../lib/api";
import { imageCandidates } from "../lib/images";
import { Button, ProductThumb, Spinner, formatMoney, formatTime, orderTypeColor } from "../components/ui";
import { Sheet, StatusChip } from "../components/kit";
import { CheckCircleIcon, NotesIcon, OrderTypeIcon } from "../components/icons";

export default function OrderDetailPage({
  orderId,
  setHeader,
  registerBack,
  refreshOrders,
  refreshSignal,
}: {
  orderId: string;
  setHeader: (h: { title: ReactNode; subtitle?: ReactNode }) => void;
  registerBack: (fn: (() => void) | null) => void;
  refreshOrders: () => Promise<void>;
  refreshSignal?: { orderId: string; nonce: number } | null;
}) {
  const { api, navigate, notify } = useAuth();
  const { resolvedTheme } = useTheme();
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [offline, setOffline] = useState(false);

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!api) return;
      try {
        const o = await api.getOrder(orderId);
        setOrder(o);
        if (!silent) setError("");
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          navigate({ name: "login" });
        } else if (!silent) {
          setError(e instanceof ApiError ? e.message : "No se pudo cargar la orden.");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [api, orderId, navigate]
  );

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  // Red de seguridad: si el evento SSE no llegó (app desconectada, etc.),
  // el detalle se refresca solo cada 10s mientras esté abierto.
  useEffect(() => {
    const timer = window.setInterval(() => void loadOrder(true), 10000);
    return () => window.clearInterval(timer);
  }, [loadOrder]);

  // Refresco inmediato cuando el servidor avisa que esta orden cambió.
  useEffect(() => {
    if (!refreshSignal || refreshSignal.orderId !== orderId) return;
    void loadOrder(true);
  }, [refreshSignal, orderId, loadOrder]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!api) return;
      try {
        const o = await api.getOrder(orderId);
        if (mounted) {
          setOrder(o);
          setError("");
        }
      } catch (e) {
        if (mounted) {
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            navigate({ name: "login" });
          } else {
            setError(e instanceof ApiError ? e.message : "No se pudo cargar la orden.");
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [api, orderId, navigate]);

  useEffect(() => {
    setHeader({
      title: order ? `Orden #${order.localNumber}` : "Detalle de orden",
      subtitle: order?.type?.name || "Cargando…",
    });
    registerBack(() => navigate({ name: "orders" }));
  }, [order, setHeader, registerBack, navigate]);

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
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        navigate({ name: "login" });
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

        {order.orderStatus?.paramStatus === "READY" && (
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
