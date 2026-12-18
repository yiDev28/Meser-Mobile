import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { LocalNotifications } from "@capacitor/local-notifications";
import { getDeviceName, getOrCreateDeviceId } from "./storage";

export type RealtimeEventType =
  | "order-status"
  | "order-created"
  | "order-updated"
  | "tables-updated"
  | "catalog-updated";

export interface OrderReadyEvent {
  type?: RealtimeEventType;
  orderId?: string;
  status?: string;
  scope?: "order" | "item";
  localNumber?: number;
  typeName?: string;
  typeColor?: string;
  tableChanged?: boolean;
}

export interface SseRejectionInfo {
  status: number;
  message: string;
  errorCode?: string;
}

export async function requestNotificationPermissions(): Promise<void> {
  try {
    await LocalNotifications.requestPermissions();
  } catch {
    // ignore
  }
}

async function probeSseRejection(url: string): Promise<SseRejectionInfo | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "text/event-stream" },
      signal: ctrl.signal,
    });
    if (res.status === 401 || res.status === 403) {
      let msg = res.status === 403 ? "Acceso denegado por Caja Principal." : "Sesión expirada.";
      let errorCode: string | undefined;
      try {
        const body = (await res.json()) as {
          msg?: string;
          error?: string;
          errorCode?: string;
        };
        if (typeof body.msg === "string" && body.msg.trim()) msg = body.msg;
        else if (typeof body.error === "string" && body.error.trim()) msg = body.error;
        if (typeof body.errorCode === "string" && body.errorCode.trim()) errorCode = body.errorCode;
      } catch {
        // ignore JSON parse errors
      }
      return { status: res.status, message: msg, errorCode };
    }
    // Si responde 200 u otro estado distinto a 401/403, abortar inmediatamente para no mantener otro stream
    ctrl.abort();
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function startOrderListener(
  host: string,
  port: number,
  token: string,
  onEvent: (event: OrderReadyEvent) => void,
  onError?: () => void,
  onRejected?: (info: SseRejectionInfo) => void,
  onOpen?: () => void
): () => void {
  let closed = false;
  let es: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let probing = false;
  let lastProbeAt = 0;
  let consecutiveErrors = 0;

  const cleanupEs = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (es) {
      es.onopen = null;
      es.onmessage = null;
      es.onerror = null;
      es.close();
      es = null;
    }
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    const delayMs = Math.min(3000 * 2 ** Math.min(Math.max(consecutiveErrors - 1, 0), 4), 30000);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delayMs);
  };

  const connect = async () => {
    if (closed) return;
    const deviceId = await getOrCreateDeviceId();
    if (closed) return;
    const deviceName = getDeviceName();
    const url =
      `http://${host}:${port}/api/orders/events` +
      `?token=${encodeURIComponent(token)}` +
      `&deviceId=${encodeURIComponent(deviceId)}` +
      `&deviceType=MOBILE` +
      `&deviceName=${encodeURIComponent(deviceName)}`;

    const source = new EventSource(url);
    es = source;

    source.onopen = () => {
      consecutiveErrors = 0;
      onOpen?.();
    };

    source.onmessage = (e: MessageEvent) => {
      consecutiveErrors = 0;
      try {
        const data = JSON.parse(e.data) as OrderReadyEvent & {
          errorCode?: string;
          msg?: string;
        };
        if (
          data?.errorCode === "DEVICE_KICKED" ||
          data?.errorCode === "DEVICE_LIMIT_REACHED"
        ) {
          closed = true;
          cleanupEs();
          onRejected?.({
            status: 403,
            message: data.msg || "Dispositivo desconectado por Caja Principal.",
            errorCode: data.errorCode,
          });
          return;
        }
        if (data?.orderId || data?.type || data?.tableChanged) {
          onEvent(data);
        }
      } catch {
        // ignore
      }
    };

    source.onerror = () => {
      if (closed) return;
      consecutiveErrors += 1;
      const isClosedByBrowser = source.readyState === EventSource.CLOSED;

      if (isClosedByBrowser || consecutiveErrors >= 2) {
        cleanupEs();
      }

      const now = Date.now();
      if (probing || now - lastProbeAt < 3000) {
        if (!es && !closed) {
          scheduleReconnect();
        }
        return;
      }

      probing = true;
      lastProbeAt = now;
      void probeSseRejection(url)
        .then((rejection) => {
          if (closed) return;
          if (rejection) {
            closed = true;
            cleanupEs();
            onRejected?.(rejection);
            return;
          }
          onError?.();
          if (!es && !closed) {
            scheduleReconnect();
          }
        })
        .finally(() => {
          probing = false;
        });
    };
  };

  void connect();

  return () => {
    closed = true;
    cleanupEs();
  };
}

const MAX_NOTIFICATION_ID = 2147483647;
let notificationSeq = 0;

function nextNotificationId(): number {
  notificationSeq = (notificationSeq + 1) % 1000;
  return (Date.now() % (MAX_NOTIFICATION_ID - 1000)) + notificationSeq + 1;
}

export async function notifyOrderReady(event: OrderReadyEvent, badge = 1): Promise<void> {
  const label = event.localNumber ? `Orden #${event.localNumber}` : "Un pedido";
  const type = event.typeName ? ` · ${event.typeName}` : "";

  // Vibración más larga: doble golpe háptico
  try {
    await Haptics.impact({ style: ImpactStyle.Heavy });
    await new Promise((r) => setTimeout(r, 120));
    await Haptics.impact({ style: ImpactStyle.Heavy });
  } catch {
    // ignore
  }

  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          channelId: "orders",
          sound: "meser_bell.mp3",
          title: "Pedido listo para entregar",
          body: `${label}${type} está listo para servir`,
          id: nextNotificationId(),
          badge,
          extra: { orderId: event.orderId, localNumber: event.localNumber ?? null },
        },
      ],
    });
  } catch (err) {
    console.error("No se pudo publicar la notificación de pedido listo:", err);
  }
}
