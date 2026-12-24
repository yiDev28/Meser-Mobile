import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiClient, ApiError, buildBaseUrl } from "../lib/api";
import { discoverServer } from "../lib/discovery";
import {
  clearSession,
  getConnection,
  getSession,
  saveConnection,
  saveSession,
  type StoredConnection,
} from "../lib/storage";
import type { SessionUser } from "../lib/types";

export type Screen =
  | { name: "connect" }
  | { name: "home" }
  | { name: "orders" }
  | { name: "new-order" }
  | { name: "order-detail"; orderId: string }
  | { name: "login" }
  | { name: "change-pin" };

interface AuthContextValue {
  connection: StoredConnection | null;
  session: SessionUser | null;
  api: ApiClient | null;
  screen: Screen;
  navigate: (screen: Screen) => void;
  ready: boolean;
  rediscovering: boolean;
  rediscoverServer: (force?: boolean) => Promise<StoredConnection | null>;
  connect: (conn: StoredConnection) => Promise<void>;
  disconnect: () => void;
  doLogin: (
    username: string,
    pin: string,
    mode: "pin" | "password"
  ) => Promise<SessionUser>;
  doChangePin: (newPin: string) => Promise<void>;
  logout: () => void;
  handleAuthError: (err: unknown) => void;
  refreshSession: (session: SessionUser) => void;
  notice: AppNotice | null;
  notify: (notice: AppNotice) => void;
  clearNotice: () => void;
}

export interface AppNotice {
  type: "success" | "error" | "info";
  message: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<StoredConnection | null>(null);
  const [session, setSession] = useState<SessionUser | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [ready, setReady] = useState(false);
  const [rediscovering, setRediscovering] = useState(false);
  const [notice, setNotice] = useState<AppNotice | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const connectionRef = useRef<StoredConnection | null>(null);
  const rediscoveryPromiseRef = useRef<Promise<StoredConnection | null> | null>(null);
  const lastFailedRediscoveryRef = useRef(0);

  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);

  const notify = useCallback((next: AppNotice) => {
    setNotice(next);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    const duration = next.type === "error" ? 6500 : 4000;
    noticeTimer.current = window.setTimeout(() => setNotice(null), duration);
  }, []);

  const clearNotice = useCallback(() => {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = null;
    setNotice(null);
  }, []);

  const rediscoverServer = useCallback(
    async (force = false): Promise<StoredConnection | null> => {
      const current = connectionRef.current;
      if (!current) return null;

      if (rediscoveryPromiseRef.current) {
        return rediscoveryPromiseRef.current;
      }

      if (!force && Date.now() - lastFailedRediscoveryRef.current < 8000) {
        return null;
      }

      const promise = (async (): Promise<StoredConnection | null> => {
        setRediscovering(true);
        try {
          const found = await discoverServer(undefined, undefined, {
            expectedClientId: current.clientId || undefined,
            port: current.port,
          });
          if (!found) {
            lastFailedRediscoveryRef.current = Date.now();
            return null;
          }

          lastFailedRediscoveryRef.current = 0;
          const updated: StoredConnection = {
            host: found.host,
            port: found.port,
            clientId: found.clientId || current.clientId,
            clientName: found.clientName || current.clientName,
            clientLogo: found.clientLogo ?? current.clientLogo ?? null,
            businessType: found.businessType ?? current.businessType,
            capabilities: found.capabilities ?? current.capabilities,
          };

          const hostChanged = updated.host !== current.host || updated.port !== current.port;
          if (
            hostChanged ||
            updated.clientId !== current.clientId ||
            updated.clientName !== current.clientName ||
            (updated.clientLogo ?? null) !== (current.clientLogo ?? null)
          ) {
            connectionRef.current = updated;
            await saveConnection(updated);
            setConnection(updated);
          }

          if (hostChanged) {
            notify({
              type: "info",
              message: "Reconectado a la caja",
            });
          }

          return updated;
        } catch {
          lastFailedRediscoveryRef.current = Date.now();
          return null;
        } finally {
          setRediscovering(false);
          rediscoveryPromiseRef.current = null;
        }
      })();

      rediscoveryPromiseRef.current = promise;
      return promise;
    },
    [notify]
  );

  const handleApiNetworkFailure = useCallback(
    async (failedBaseUrl: string): Promise<string | null> => {
      const current = connectionRef.current;
      if (!current) return null;
      const currentBase = buildBaseUrl(current.host, current.port);
      if (currentBase !== failedBaseUrl) {
        return currentBase;
      }
      const discovered = await rediscoverServer(false);
      if (!discovered) return null;
      return buildBaseUrl(discovered.host, discovered.port);
    },
    [rediscoverServer]
  );

  const api = useMemo<ApiClient | null>(() => {
    if (!connection) return null;
    return new ApiClient(buildBaseUrl(connection.host, connection.port));
  }, [connection?.host, connection?.port]);

  useEffect(() => {
    api?.setNetworkFailureHandler(handleApiNetworkFailure);
  }, [api, handleApiNetworkFailure]);

  useEffect(() => {
    (async () => {
      const conn = await getConnection();
      const sess = await getSession();
      if (conn) setConnection(conn);
      if (sess) setSession(sess);
      setReady(true);
      if (!conn) setScreen({ name: "connect" });
      else if (!sess) setScreen({ name: "login" });
      else setScreen({ name: "home" });
    })();
  }, []);

  useEffect(() => {
    api?.setToken(session?.token ?? null);
  }, [api, session]);

  const hasConnection = Boolean(connection);
  const connHost = connection?.host ?? "";
  const connPort = connection?.port ?? 0;

  useEffect(() => {
    if (!api || !hasConnection) return;
    let alive = true;
    void api
      .getInfo()
      .then((info) => {
        if (!alive) return;
        const current = connectionRef.current;
        if (!current) return;
        const nextName = info.clientName ?? current.clientName;
        const nextLogo = info.clientLogo !== undefined ? info.clientLogo : (current.clientLogo ?? null);
        const nextClientId = info.clientId || current.clientId;
        const nextBusinessType = info.businessType ?? current.businessType;
        const nextCaps = info.capabilities ?? current.capabilities;
        const capsChanged =
          JSON.stringify(nextCaps ?? null) !== JSON.stringify(current.capabilities ?? null);
        if (
          nextName !== current.clientName ||
          (nextLogo ?? null) !== (current.clientLogo ?? null) ||
          nextClientId !== current.clientId ||
          nextBusinessType !== current.businessType ||
          capsChanged
        ) {
          const updated: StoredConnection = {
            ...current,
            clientId: nextClientId,
            clientName: nextName,
            clientLogo: nextLogo,
            businessType: nextBusinessType,
            capabilities: nextCaps,
          };
          connectionRef.current = updated;
          void saveConnection(updated);
          setConnection(updated);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, hasConnection, connHost, connPort]);

  const navigate = useCallback((next: Screen) => {
    setScreen(next);
    window.scrollTo(0, 0);
  }, []);

  const connect = useCallback(
    async (conn: StoredConnection) => {
      await saveConnection(conn);
      setConnection(conn);
      setSession(null);
      await clearSession();
      setScreen({ name: "login" });
      notify({
        type: "success",
        message: `¡Bienvenido a ${conn.clientName || "Meser"}!`,
      });
    },
    [notify]
  );

  const disconnect = useCallback(() => {
    setConnection(null);
    setSession(null);
    setScreen({ name: "connect" });
    void clearSession();
  }, []);

  const doLogin = useCallback(
    async (
      username: string,
      pin: string,
      mode: "pin" | "password"
    ): Promise<SessionUser> => {
      if (!connection || !api) throw new Error("Sin conexión configurada");
      let idClient = connection.clientId;
      if (!idClient || connection.clientLogo === undefined) {
        const info = await api.getInfo();
        idClient = idClient || (info.clientId ?? "");
        const nextName = info.clientName ?? connection.clientName;
        const nextLogo = info.clientLogo !== undefined ? info.clientLogo : (connection.clientLogo ?? null);
        if (
          idClient !== connection.clientId ||
          nextName !== connection.clientName ||
          (nextLogo ?? null) !== (connection.clientLogo ?? null)
        ) {
          const updated: StoredConnection = {
            host: connection.host,
            port: connection.port,
            clientId: idClient,
            clientName: nextName,
            clientLogo: nextLogo,
          };
          await saveConnection(updated);
          setConnection(updated);
        }
      }
      const user = await api.login({
        idClient,
        userClient: username,
        passClient: pin,
        pin: mode === "pin" ? pin : undefined,
        mode,
      });
      api.setToken(user.token);
      await saveSession(user);
      setSession(user);
      return user;
    },
    [connection, api]
  );

  const doChangePin = useCallback(
    async (newPin: string) => {
      if (!api || !session) return;
      api.setToken(session.token);
      await api.changePin(session.userId, newPin);
      const updated: SessionUser = { ...session, changePin: false };
      await saveSession(updated);
      setSession(updated);
      setScreen({ name: "home" });
    },
    [api, session]
  );

  const logout = useCallback(() => {
    setSession(null);
    setScreen({ name: "login" });
    void clearSession();
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 403 && err.message) {
        notify({ type: "error", message: err.message });
      }
      logout();
    },
    [logout, notify]
  );

  const refreshSession = useCallback((next: SessionUser) => {
    setSession(next);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      connection,
      session,
      api,
      screen,
      navigate,
      ready,
      rediscovering,
      rediscoverServer,
      connect,
      disconnect,
      doLogin,
      doChangePin,
      logout,
      handleAuthError,
      refreshSession,
      notice,
      notify,
      clearNotice,
    }),
    [
      connection,
      session,
      api,
      screen,
      navigate,
      ready,
      rediscovering,
      rediscoverServer,
      connect,
      disconnect,
      doLogin,
      doChangePin,
      logout,
      handleAuthError,
      refreshSession,
      notice,
      notify,
      clearNotice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}