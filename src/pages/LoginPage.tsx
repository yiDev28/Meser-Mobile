import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { Button, Input, Spinner, Toast } from "../components/ui";
import { ServerStatus, Sheet, ThemeIconButton } from "../components/kit";
import { ApiError, resolveClientLogoUrl } from "../lib/api";
import { getLastUser, saveLastUser } from "../lib/storage";
import { LockIcon, LoginIcon, PersonIcon } from "../components/icons";

export default function LoginPage() {
  const { connection, session, api, doLogin, navigate, disconnect, clearNotice, ready, rediscovering } = useAuth();
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [mode, setMode] = useState<"pin" | "password">("pin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showServerConfirm, setShowServerConfirm] = useState(false);
  const [serverState, setServerState] = useState<"online" | "offline" | "connecting">("connecting");
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const clientLogoUrl = api
    ? resolveClientLogoUrl(api.base, connection?.clientLogo, connection?.clientId)
    : null;
  const showClientLogo = Boolean(clientLogoUrl && failedLogoUrl !== clientLogoUrl);

  useEffect(() => {
    void getLastUser().then((u) => {
      if (u) setUsername(u);
    });
  }, []);

  useEffect(() => {
    if (!api) {
      setServerState("offline");
      return;
    }
    let alive = true;
    setServerState("connecting");
    void api
      .getInfo()
      .then(() => {
        if (alive) setServerState("online");
      })
      .catch(() => {
        if (alive) setServerState("offline");
      });
    return () => {
      alive = false;
    };
  }, [api]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) {
      setError("Ingresa tu usuario.");
      return;
    }
    if (!secret) {
      setError(mode === "pin" ? "Ingresa tu PIN." : "Ingresa tu contraseña.");
      return;
    }
    setBusy(true);
    setError("");
    clearNotice();
    try {
      const user = await doLogin(username.trim(), secret, mode);
      void saveLastUser(username.trim());
      if (user.changePin) navigate({ name: "change-pin" });
      else navigate({ name: "home" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="h-dvh flex flex-col overflow-y-auto animate-fade bg-canvas">
      <div className="m-brand-gradient safe-top shrink-0 px-6 pb-10 pt-5 flex flex-col justify-between min-h-[13.5rem]">
        <div className="app-width flex flex-col flex-1 justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {showClientLogo ? (
                <div className="w-12 h-12 shrink-0 rounded-2xl bg-white p-1 flex items-center justify-center shadow-xs">
                  <img
                    src={clientLogoUrl!}
                    alt={connection?.clientName || "Logo del establecimiento"}
                    onError={() => setFailedLogoUrl(clientLogoUrl)}
                    className="w-full h-full object-contain rounded-xl"
                  />
                </div>
              ) : (
                <img
                  src="/logo-marca.png"
                  alt="Meser"
                  className="w-12 h-12 shrink-0 rounded-2xl bg-white shadow-xs"
                />
              )}
              <div className="min-w-0 flex-1">
                <h1 className="text-white text-2xl font-black leading-tight tracking-[-0.02em] break-words">
                  {connection?.clientName || "Meser"}
                </h1>
                <div className="mt-1.5">
                  <ServerStatus state={rediscovering ? "connecting" : serverState} onDark />
                </div>
              </div>
            </div>
            <ThemeIconButton onDark />
          </div>
          <p className="text-white/85 text-sm mt-5 leading-relaxed">
            Inicia sesión para gestionar tus mesas y comandas en vivo.
          </p>
        </div>
      </div>

      <div
        className="bg-canvas rounded-t-2xl -mt-5 flex-1 min-h-0 overflow-y-auto px-4 pt-5 pb-6 flex flex-col"
        style={{ paddingBottom: "min(max(var(--safe-bottom), 20px), 40px)" }}
      >
        <div className="app-width flex-1 flex flex-col">
          <form onSubmit={handleSubmit} className="m-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-ink-secondary">Ingreso con</span>
              <div className="grid grid-cols-2 gap-1 bg-surface-subtle rounded-[10px] p-1">
                <button
                  type="button"
                  onClick={() => setMode("pin")}
                  className={`px-3.5 min-h-[36px] rounded-[8px] text-xs font-bold transition-colors duration-150 ${
                    mode === "pin"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  PIN
                </button>
                <button
                  type="button"
                  onClick={() => setMode("password")}
                  className={`px-3.5 min-h-[36px] rounded-[8px] text-xs font-bold transition-colors duration-150 ${
                    mode === "password"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  Contraseña
                </button>
              </div>
            </div>

            <Input
              label="Usuario"
              icon={<PersonIcon className="w-5 h-5" />}
              placeholder="mesero"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
            />

            <Input
              label={mode === "pin" ? "PIN" : "Contraseña"}
              icon={<LockIcon className="w-5 h-5" />}
              type="password"
              inputMode={mode === "pin" ? "numeric" : undefined}
              placeholder={mode === "pin" ? "••••" : "••••••••"}
              value={secret}
              onChange={(e) =>
                setSecret(mode === "pin" ? e.target.value.replace(/\D/g, "") : e.target.value)
              }
            />

            <Button full size="lg" variant="primary" type="submit" disabled={busy || !ready || !api}>
              {busy ? (
                <Spinner onDark />
              ) : (
                <>
                  <LoginIcon className="w-5 h-5" />
                  Entrar
                </>
              )}
            </Button>
          </form>

          {session && !session.changePin && (
            <p className="text-center text-xs text-ink-muted mt-4">
              Sesión activa como {session.name || session.username}
            </p>
          )}

          <div className="mt-auto pt-6 space-y-3">
            <div className="border-t border-divider pt-4">
              <button
                type="button"
                onClick={() => setShowServerConfirm(true)}
                className="w-full min-h-[44px] text-center text-sm font-semibold text-ink-secondary hover:text-brand transition-colors duration-150"
              >
                Cambiar de servidor
              </button>
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
              <img src="/logo-marca.png" alt="Meser" className="w-3.5 h-3.5 rounded-sm shrink-0" />
              <span>Impulsado por Meser</span>
            </div>
          </div>
        </div>
      </div>

      {error && <Toast type="error" message={error} onDismiss={() => setError("")} />}

      {showServerConfirm && (
        <Sheet open={showServerConfirm} onClose={() => setShowServerConfirm(false)}>
          <p className="text-lg font-extrabold text-ink mb-2">¿Cambiar de servidor?</p>
          <p className="text-sm text-ink-secondary mb-6">
            Se cerrará la sesión actual y volverás a la pantalla de conexión.
          </p>
          <div className="flex gap-3">
            <Button full variant="secondary" onClick={() => setShowServerConfirm(false)}>
              No, quedarme
            </Button>
            <Button
              full
              variant="danger"
              onClick={() => {
                setShowServerConfirm(false);
                disconnect();
              }}
            >
              Sí, cambiar
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
