import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { Button, Input, Spinner } from "../components/ui";
import { ThemeIconButton } from "../components/kit";
import { LockIcon } from "../components/icons";
import { ApiError } from "../lib/api";

export default function ChangePinPage() {
  const { session, doChangePin, logout } = useAuth();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pin)) {
      setError("El PIN debe tener entre 4 y 8 dígitos.");
      return;
    }
    if (pin !== confirm) {
      setError("Los PIN no coinciden.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await doChangePin(pin);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo actualizar el PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="h-dvh flex flex-col overflow-y-auto animate-fade bg-canvas">
      <div className="m-brand-gradient safe-top shrink-0 px-6 pb-10 pt-5 flex flex-col justify-between min-h-[13.5rem]">
        <div className="app-width flex flex-col flex-1 justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 shrink-0 rounded-2xl bg-white/15 text-white flex items-center justify-center">
                <LockIcon className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h1 className="text-white text-2xl font-black leading-tight tracking-[-0.02em]">
                  Configura tu PIN
                </h1>
                <p className="text-white/85 text-xs mt-0.5 truncate">
                  {session?.name || session?.username}
                </p>
              </div>
            </div>
            <ThemeIconButton onDark />
          </div>
          <p className="text-white/85 text-sm mt-5 leading-relaxed">
            Elige un PIN personal de 4 a 8 dígitos para iniciar sesión rápido en tu turno.
          </p>
        </div>
      </div>

      <div
        className="bg-canvas rounded-t-2xl -mt-5 flex-1 px-4 pt-5 pb-6 flex flex-col"
        style={{ paddingBottom: "min(max(var(--safe-bottom), 24px), 40px)" }}
      >
        <div className="app-width space-y-4">
          <form onSubmit={handleSubmit} className="m-card p-5 space-y-4">
            <Input
              label="Nuevo PIN (4 a 8 dígitos)"
              type="password"
              inputMode="numeric"
              placeholder="••••"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
            <Input
              label="Confirmar PIN"
              type="password"
              inputMode="numeric"
              placeholder="••••"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ""))}
            />
            {error && (
              <div className="bg-[#b91c1c] text-white text-xs font-semibold px-3.5 py-2.5 rounded-[10px]">
                {error}
              </div>
            )}
            <Button full size="lg" variant="primary" type="submit" disabled={busy}>
              {busy ? <Spinner onDark /> : "Guardar PIN"}
            </Button>
          </form>

          <div className="border-t border-divider pt-3">
            <button
              type="button"
              onClick={logout}
              className="w-full min-h-[44px] text-center text-sm font-semibold text-ink-secondary hover:text-brand transition-colors duration-150"
            >
              Cancelar y cerrar sesión
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
