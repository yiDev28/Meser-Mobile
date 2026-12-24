import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { resolveMobileCapabilities, type OrderDTO } from "../lib/types";
import { ApiError, resolveClientLogoUrl } from "../lib/api";
import {
  getCachedOrders,
  getPendingOrders,
  removePendingOrder,
  saveCachedTables,
  saveOrders,
  updatePendingOrderError,
  updatePendingOrderTable,
  type PendingOrder,
} from "../lib/cache";
import { notifyOrderReady, requestNotificationPermissions, startOrderListener } from "../lib/notify";
import { APP_VERSION, checkForMobileUpdate, type MobileUpdateInfo } from "../lib/updates";
import {
  canUseNativeApkUpdater,
  downloadUpdateApk,
  installDownloadedApk,
  isUpdateApkReady,
  onApkDownloadProgress,
} from "../plugins/apkUpdater";
import { BottomNav, ServerStatus, Sheet, ThemeSwitcher, TopBar, type PrimaryAction } from "./kit";
import { App as CapApp } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { Button } from "./ui";
import {
  ArrowBackIcon,
  CloseIcon,
  DownloadIcon,
  ListIcon,
  LogoutIcon,
  MoonIcon,
  PersonIcon,
  RefreshIcon,
  SunIcon,
} from "./icons";
import HomePage from "../pages/HomePage";
import NewOrderPage from "../pages/NewOrderPage";
import OrderDetailPage from "../pages/OrderDetailPage";

interface NotificationTapPlugin {
  consume(): Promise<void>;
  addListener(
    eventName: "notificationTapped",
    listenerFunc: (data: Record<string, unknown>) => void
  ): Promise<PluginListenerHandle>;
}

const NotificationTap = registerPlugin<NotificationTapPlugin>("NotificationTap");

export interface HeaderInfo {
  title: ReactNode;
  subtitle?: ReactNode;
}

export default function AppShell() {
  const {
    screen,
    navigate,
    session,
    connection,
    api,
    logout,
    handleAuthError,
    notify,
    rediscovering,
    rediscoverServer,
  } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [pending, setPending] = useState<PendingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [online, setOnline] = useState<"online" | "offline" | "connecting">("online");
  const [menuOpen, setMenuOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<MobileUpdateInfo | null>(null);
  const [updateStage, setUpdateStage] = useState<"idle" | "downloading" | "ready" | "error">("idle");
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateMessage, setUpdateMessage] = useState("");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [upToDateHint, setUpToDateHint] = useState(false);
  const lastUpdateCheckRef = useRef(0);
  const downloadingVersionRef = useRef<string | null>(null);
  const [primary, setPrimary] = useState<PrimaryAction | null>(null);
  const [detailSignal, setDetailSignal] = useState<{ orderId: string; nonce: number } | null>(null);
  const [catalogSignal, setCatalogSignal] = useState<{ kind: "tables" | "full"; nonce: number } | null>(null);
  const [resetFilterNonce, setResetFilterNonce] = useState(0);
  const [header, setHeader] = useState<HeaderInfo>({ title: "Meser" });
  const headerOwner = useRef<string | null>(null);
  const backRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<number | null>(null);
  const flushingRef = useRef(false);
  const ordersRef = useRef<OrderDTO[]>(orders);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const isOrders = screen.name === "home" || screen.name === "orders";
  const isNew = screen.name === "new-order";
  const isDetail = screen.name === "order-detail";
  const currentDetailId = screen.name === "order-detail" ? screen.orderId : null;

  const refreshPending = useCallback(async () => {
    setPending(await getPendingOrders());
  }, []);

  const load = useCallback(async () => {
    if (!api) return;
    void refreshPending();

    // 1) Mostrar las órdenes cacheadas de inmediato (no esperar al servidor)
    const cached = await getCachedOrders();
    if (cached) {
      setOrders(cached.orders);
      setLastSync(new Date(cached.updatedAt));
      setLoading(false);
    }

    // 2) Refrescar desde el servidor en segundo plano
    try {
      const caps = resolveMobileCapabilities(connection);
      const data = caps.kitchenKdsEnabled
        ? await api.getCurrentOrders()
        : await api.getActiveOrders();
      setOrders(data);
      void saveOrders(data);
      setError("");
      setOnline("online");
      setLastSync(new Date());
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        handleAuthError(e);
        return;
      }
      if (!cached) {
        setError(e instanceof ApiError ? e.message : "No se pudo cargar el panel.");
      }
      setOnline("offline");
    } finally {
      setLoading(false);
    }
  }, [api, connection, handleAuthError, refreshPending]);

  const flushPending = useCallback(
    async (force = false) => {
      if (!api || flushingRef.current) return;
      flushingRef.current = true;
      try {
        const list = await getPendingOrders();
        if (list.length === 0) return;
        let changed = false;
        for (const rec of list) {
          const backoffMs = Math.min(2 ** rec.attempts * 5000, 60000);
          if (!force && rec.attempts > 0 && Date.now() - rec.createdAt < backoffMs) continue;
          try {
            await api.createOrder(rec.payload);
            await removePendingOrder(rec.localId);
            changed = true;
          } catch (e) {
            if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
              handleAuthError(e);
              break;
            }
            if (e instanceof ApiError && e.status === 0) {
              await updatePendingOrderError(rec.localId, "Sin conexión", 0);
              changed = true;
              break;
            }
            await updatePendingOrderError(
              rec.localId,
              e instanceof ApiError ? e.message : "Error al sincronizar",
              e instanceof ApiError ? e.code : undefined
            );
            changed = true;
          }
        }
        if (changed) {
          setPending(await getPendingOrders());
          void load();
        }
      } finally {
        flushingRef.current = false;
      }
    },
    [api, handleAuthError, load]
  );

  const tick = useCallback(async () => {
    await load();
    await flushPending();
  }, [load, flushPending]);

  useEffect(() => {
    void load();
    void flushPending(true);
    timerRef.current = window.setInterval(() => void tick(), 15000);
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [load, flushPending, tick]);

  const startBackgroundDownload = useCallback(async (info: MobileUpdateInfo) => {
    if (!canUseNativeApkUpdater()) return;
    if (downloadingVersionRef.current === info.version) return;

    const alreadyReady = await isUpdateApkReady(info.version, info.sha256);
    if (alreadyReady) {
      setUpdateStage("ready");
      setUpdateProgress(100);
      setUpdateMessage("");
      return;
    }

    downloadingVersionRef.current = info.version;
    setUpdateStage("downloading");
    setUpdateProgress(0);
    setUpdateMessage("");
    try {
      const status = await downloadUpdateApk(info.downloadUrl, info.version, info.sha256);
      if (status === "ready") {
        setUpdateStage("ready");
        setUpdateProgress(100);
      }
    } catch {
      setUpdateStage("error");
      setUpdateMessage("No se pudo descargar. Revisa tu conexión a internet.");
    } finally {
      downloadingVersionRef.current = null;
    }
  }, []);

  const runUpdateCheck = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastUpdateCheckRef.current < 5 * 60 * 1000) return;
    lastUpdateCheckRef.current = now;
    if (force) {
      setCheckingUpdate(true);
      setUpToDateHint(false);
    }
    try {
      const info = await checkForMobileUpdate();
      setAvailableUpdate(info);
      if (info) {
        void startBackgroundDownload(info);
      } else if (force) {
        setUpToDateHint(true);
      }
    } finally {
      if (force) setCheckingUpdate(false);
    }
  }, [startBackgroundDownload]);

  const handleInstallUpdate = useCallback(async () => {
    if (!availableUpdate) return;
    if (!canUseNativeApkUpdater()) {
      window.open(availableUpdate.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setUpdateMessage("");
    try {
      const status = await installDownloadedApk(availableUpdate.version);
      if (status === "permission_required") {
        setUpdateMessage("Activa 'Permitir desde esta fuente' y vuelve a tocar Instalar.");
      }
    } catch {
      setUpdateStage("error");
      setUpdateMessage("No se pudo abrir el instalador. Intenta descargar nuevamente.");
    }
  }, [availableUpdate]);

  useEffect(() => {
    const progressHandle = onApkDownloadProgress((pct) => {
      setUpdateProgress(pct);
    });
    void runUpdateCheck(true);
    const sub = CapApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) {
        void runUpdateCheck(false);
        void load();
        void flushPending(true);
      }
    });
    return () => {
      void sub.then((handle) => handle.remove());
      if (progressHandle) void progressHandle.then((handle) => handle.remove());
    };
  }, [runUpdateCheck, load, flushPending]);

  useEffect(() => {
    if (menuOpen) void runUpdateCheck(false);
    else setUpToDateHint(false);
  }, [menuOpen, runUpdateCheck]);

  useEffect(() => {
    const openOrder = (data: Record<string, unknown> | undefined) => {
      if (!data) return;
      const notification = data.notification as { extra?: { orderId?: string } } | undefined;
      const orderId =
        notification?.extra?.orderId ?? (data.extra as { orderId?: string } | undefined)?.orderId;
      if (!orderId) return;
      navigate({ name: "order-detail", orderId });
    };

    const running = LocalNotifications.addListener("localNotificationActionPerformed", (data) => {
      openOrder(data as unknown as Record<string, unknown>);
    });
    const coldStart = NotificationTap.addListener("notificationTapped", (data) => {
      openOrder(data as unknown as Record<string, unknown>);
    });

    return () => {
      void running.then((handle) => handle.remove());
      void coldStart.then((handle) => handle.remove());
    };
  }, [navigate]);

  useEffect(() => {
    if (!connection?.host || !connection.port || !session?.token) return;
    void requestNotificationPermissions();
    void LocalNotifications.createChannel({
      id: "orders",
      name: "Órdenes listas",
      description: "Notificaciones de pedidos listos para entregar",
      sound: "meser_bell.mp3",
      vibration: true,
      importance: 4,
    });
    const close = startOrderListener(
      connection.host,
      connection.port,
      session.token,
      (event) => {
        if (
          resolveMobileCapabilities(connection).kitchenKdsEnabled &&
          event.status === "READY" &&
          event.scope !== "item" &&
          event.orderId
        ) {
          const ready = ordersRef.current.filter((o) => o.orderStatus?.paramStatus === "READY");
          const badge = ready.some((o) => o.id === event.orderId) ? ready.length : ready.length + 1;
          void notifyOrderReady(event, badge);
        }
        if (event.orderId) {
          const orderId = event.orderId;
          setDetailSignal((prev) => ({ orderId, nonce: (prev?.nonce ?? 0) + 1 }));
          void load();
        }
        if (event.tableChanged || event.type === "tables-updated") {
          setCatalogSignal((prev) => ({ kind: "tables", nonce: (prev?.nonce ?? 0) + 1 }));
          if (api) {
            void api
              .getTables()
              .then((freshTables) => saveCachedTables(freshTables))
              .catch(() => undefined);
          }
        } else if (event.type === "catalog-updated") {
          setCatalogSignal((prev) => ({ kind: "full", nonce: (prev?.nonce ?? 0) + 1 }));
        }
      },
      () => {
        setOnline("offline");
        void rediscoverServer(false);
      },
      (rejection) => {
        if (rejection.status === 403 && rejection.message) {
          notify({ type: "error", message: rejection.message });
        }
        logout();
      },
      () => {
        setOnline("online");
      }
    );
    return close;
  }, [connection?.host, connection?.port, session?.token, load, api, rediscoverServer, logout, notify]);

  const removePending = useCallback(
    async (localId: string) => {
      await removePendingOrder(localId);
      await refreshPending();
    },
    [refreshPending]
  );

  const changePendingTable = useCallback(
    async (localId: string, tableId: number, tableLabel: string) => {
      await updatePendingOrderTable(localId, tableId, tableLabel);
      await refreshPending();
      await flushPending(true);
    },
    [refreshPending, flushPending]
  );

  const [lazy, setLazy] = useState<{ newOrder: boolean; detailId: string | null }>({
    newOrder: false,
    detailId: null,
  });

  useEffect(() => {
    setLazy((p) => {
      if ((isNew && p.newOrder) || (isDetail && currentDetailId === p.detailId)) return p;
      return {
        newOrder: p.newOrder || isNew,
        detailId: p.detailId ?? currentDetailId,
      };
    });
  }, [isNew, isDetail, currentDetailId]);

  const detailId = currentDetailId ?? lazy.detailId;

  // El header de órdenes sí se refresca con lastSync, pero los headers de
  // "nuevo pedido" y "detalle" los escriben las propias páginas: no se deben
  // sobrescribir aquí o el subtítulo (tipo de pedido) se borra en cada poll.
  useEffect(() => {
    if (!isOrders) return;
    const syncText = lastSync
      ? `Actualizado ${lastSync.toLocaleTimeString("es-CO", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "America/Bogota",
        })}`
      : undefined;
    setHeader({
      title: connection?.clientName || "Meser",
      subtitle: (
        <>
          <ServerStatus state={rediscovering ? "connecting" : online} onDark />
          {syncText && <span className="text-xs text-shell-muted tabular-nums">{syncText}</span>}
        </>
      ),
    });
  }, [isOrders, connection, lastSync, online, rediscovering]);

  // Valores por defecto mientras la página monta; las páginas los pisan después.
  useEffect(() => {
    if (isNew && headerOwner.current !== "new") {
      headerOwner.current = "new";
      setHeader({ title: "Nuevo pedido", subtitle: "Elige el tipo de pedido" });
    } else if (isDetail && headerOwner.current !== "detail") {
      headerOwner.current = "detail";
      setHeader({ title: "Detalle de orden" });
    } else if (isOrders) {
      headerOwner.current = "orders";
    }
  }, [isOrders, isNew, isDetail, setHeader]);

  const registerBack = useCallback((fn: (() => void) | null) => {
    backRef.current = fn;
  }, []);

  const showBack = isNew || isDetail;
  const BackIcon = isNew ? CloseIcon : ArrowBackIcon;
  const onClickBack = useCallback(() => {
    if (backRef.current) backRef.current();
    else navigate({ name: "orders" });
  }, [navigate]);

  const toggleLightDark = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const right = (
    <div className="flex items-center gap-1">
      {!isOrders && <ServerStatus state={rediscovering ? "connecting" : online} onDark />}
      {isOrders && (
        <>
          <button
            type="button"
            onClick={toggleLightDark}
            className="w-9 h-9 rounded-[10px] flex items-center justify-center text-shell-ink hover:bg-shell-hover transition-colors duration-150"
            aria-label={resolvedTheme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          >
            {resolvedTheme === "dark" ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="w-9 h-9 rounded-[10px] flex items-center justify-center text-shell-ink hover:bg-shell-hover transition-colors duration-150"
            aria-label="Actualizar"
          >
            <RefreshIcon className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </>
      )}
    </div>
  );

  const topBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = topBarRef.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty("--topbar-h", `${el.offsetHeight}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clientLogoUrl = api
    ? resolveClientLogoUrl(api.base, connection?.clientLogo, connection?.clientId)
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-transparent">
      <div ref={topBarRef} className="fixed top-0 inset-x-0 z-40">
        <TopBar
          variant="brand"
          title={header.title}
          subtitle={header.subtitle}
          logoUrl={clientLogoUrl}
          logoAlt={connection?.clientName || "Meser"}
          left={
            showBack ? (
              <button
                type="button"
                onClick={onClickBack}
                className="w-10 h-10 rounded-[10px] flex items-center justify-center text-shell-ink hover:bg-shell-hover transition-colors duration-150"
                aria-label={isNew ? "Cancelar" : "Volver"}
              >
                <BackIcon className="w-6 h-6" />
              </button>
            ) : undefined
          }
          right={right}
          key={screen.name}
        />
      </div>

      <main className="flex-1 min-h-0 overflow-auto">
        <div className={isOrders ? "" : "hidden"}>
          <HomePage
            orders={orders}
            loading={loading}
            error={error}
            pending={pending}
            onRetryPending={() => void flushPending(true)}
            onRemovePending={removePending}
            onChangePendingTable={changePendingTable}
            catalogSignal={catalogSignal}
            active={isOrders}
            resetFilterNonce={resetFilterNonce}
          />
        </div>

        {lazy.newOrder && (
          <div className={isNew ? "" : "hidden"}>
            <NewOrderPage
              setHeader={setHeader}
              registerBack={registerBack}
              registerPrimary={setPrimary}
              refreshOrders={load}
              active={isNew}
              catalogSignal={catalogSignal}
            />
          </div>
        )}

        {detailId && (
          <div className={isDetail ? "" : "hidden"}>
            <OrderDetailPage
              orderId={detailId}
              active={isDetail}
              setHeader={setHeader}
              registerBack={registerBack}
              refreshOrders={load}
              refreshSignal={detailSignal}
            />
          </div>
        )}
      </main>

      <BottomNav
        tabs={[
          { id: "orders", label: "Órdenes", icon: ListIcon, badge: pending.length },
          { id: "profile", label: "Perfil", icon: PersonIcon, badge: availableUpdate ? 1 : 0 },
        ]}
        active={isOrders ? "orders" : undefined}
        onSelect={(id) => {
          if (id === "orders") {
            setResetFilterNonce((n) => n + 1);
            navigate({ name: "orders" });
          } else if (id === "profile") setMenuOpen(true);
        }}
        center={
          isNew && primary
            ? {
                label: primary.label,
                active: true,
                icon: primary.icon,
                disabled: primary.disabled,
                onClick: primary.action,
                secondary: primary.secondary,
              }
            : (isOrders || isDetail) && primary
              ? { label: "Continuar orden", dot: true, onClick: () => navigate({ name: "new-order" }) }
              : { label: "Nuevo", active: isNew, onClick: () => navigate({ name: "new-order" }) }
        }
      />

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)}>
        <div className="flex items-center gap-3.5">
          <div className="w-13 h-13 shrink-0 rounded-[14px] m-brand-gradient flex items-center justify-center text-xl font-black">
            {(session?.name || session?.username || "M").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold text-ink truncate">{session?.name || session?.username}</p>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="text-xs text-ink-muted truncate">@{session?.username}</span>
              <ServerStatus state={rediscovering ? "connecting" : online} />
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-divider">
          <p className="text-xs font-bold text-ink-secondary mb-2">Apariencia</p>
          <ThemeSwitcher />
        </div>

        {availableUpdate && (
          <div className="mt-4 p-3.5 rounded-[12px] bg-surface-subtle border border-divider">
            <p className="text-sm font-extrabold text-ink">
              {updateStage === "ready"
                ? `Actualización v${availableUpdate.version} lista`
                : `Nueva versión v${availableUpdate.version} disponible`}
            </p>
            <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
              {updateStage === "downloading"
                ? `Descargando en segundo plano… ${updateProgress}%`
                : updateMessage
                  ? updateMessage
                  : updateStage === "ready"
                    ? "Descargada y verificada. Toca para actualizar sin perder tu configuración."
                    : availableUpdate.size
                      ? `Tamaño aproximado: ${(availableUpdate.size / (1024 * 1024)).toFixed(1)} MB`
                      : "Descarga el instalador actualizado sin perder tu configuración."}
            </p>

            {updateStage === "downloading" ? (
              <div className="mt-3 h-2 w-full rounded-full bg-divider overflow-hidden">
                <div
                  className="h-full m-brand-gradient transition-all duration-200"
                  style={{ width: `${Math.max(6, updateProgress)}%` }}
                />
              </div>
            ) : updateStage === "error" && canUseNativeApkUpdater() ? (
              <button
                type="button"
                onClick={() => void startBackgroundDownload(availableUpdate)}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] m-brand-gradient text-sm font-bold"
              >
                <DownloadIcon className="w-4 h-4" />
                Reintentar descarga
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleInstallUpdate()}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] m-brand-gradient text-sm font-bold"
              >
                <DownloadIcon className="w-4 h-4" />
                {updateStage === "ready" ? `Instalar v${availableUpdate.version}` : "Descargar actualización"}
              </button>
            )}
          </div>
        )}

        <div className="mt-5">
          <Button full variant="danger" onClick={logout}>
            <LogoutIcon className="w-5 h-5" />
            Cerrar sesión
          </Button>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-ink-muted tabular-nums">
          <img src="/logo-marca.png" alt="Meser" className="w-4 h-4 rounded shrink-0" />
          <span>Meser Mobile v{APP_VERSION}</span>
          {!availableUpdate && (
            <>
              <span aria-hidden="true">&middot;</span>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void runUpdateCheck(true)}
                className="font-semibold text-ink-secondary hover:text-ink underline underline-offset-2 disabled:opacity-50"
              >
                {checkingUpdate
                  ? "Buscando..."
                  : upToDateHint
                    ? "Al día"
                    : "Buscar actualización"}
              </button>
            </>
          )}
        </div>
      </Sheet>
    </div>
  );
}
