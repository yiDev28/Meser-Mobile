import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { App } from "@capacitor/app";
import { BarcodeScanner, BarcodeFormat } from "@capacitor-mlkit/barcode-scanning";
import { ApiClient, ApiError } from "../lib/api";
import type { QrPayload } from "../lib/types";
import { discoverServer, type DiscoveredServer, type DiscoverProgress } from "../lib/discovery";
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CloseIcon,
  LinkIcon,
  QrCodeScannerIcon,
  SearchIcon,
} from "../components/icons";
import { useAuth } from "../context/AuthContext";
import { Button, Input, Spinner, Toast } from "../components/ui";
import { ThemeIconButton } from "../components/kit";

export default function ConnectPage() {
  const { connect } = useAuth();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("3457");
  const [nit, setNit] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [progress, setProgress] = useState<DiscoverProgress | null>(null);
  const [found, setFound] = useState<DiscoveredServer | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const closeScanRef = useRef<() => Promise<void>>(async () => undefined);
  const discoverCtrlRef = useRef<AbortController | null>(null);

  async function stopAndClose(): Promise<void> {
    await closeScanRef.current();
  }

  useEffect(() => {
    return () => {
      document.body.classList.remove("barcode-scanner-active");
      void BarcodeScanner.stopScan().catch(() => undefined);
      discoverCtrlRef.current?.abort();
    };
  }, []);

  function tryConnect(hostV: string, portV: string): ApiClient {
    if (!hostV.trim()) throw new ApiError("Ingresa la IP del computador con el sistema.");
    const parsedPort = Number(portV);
    if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
      throw new ApiError("El puerto no es válido.");
    }
    return new ApiClient(`http://${hostV.trim()}:${parsedPort}/api`);
  }

  async function handleValidateAndConnect(): Promise<void> {
    if (!nit.trim()) {
      setError("Ingresa el NIT del cliente.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const api = tryConnect(host, port);
      const info = await api.getInfo();
      if (info.duplicateBlocked) {
        throw new ApiError(
          "Este equipo está bloqueado por conflicto de Caja Principal duplicada. Revisa MeserDesktop."
        );
      }
      if (info.terminalMode && info.terminalMode.trim().toUpperCase() !== "SERVER") {
        throw new ApiError(
          `Esta IP corresponde a una caja auxiliar (${info.terminalName || "Cliente"}). Conéctate a la Caja Principal.`
        );
      }
      if (!info.clientId) {
        throw new ApiError(
          `Conectado a ${info.hosts.join(", ")} pero el sistema aún no registra un cliente en esta PC.`
        );
      }
      const validated = await api.validateNIT(nit.trim());
      await connect({
        host: host.trim(),
        port: Number(port),
        clientId: validated.idCliente,
        clientName: validated.name,
        clientLogo: info.clientLogo ?? validated.imagePath ?? null,
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo validar el NIT.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscover(): Promise<void> {
    setError("");
    setFound(null);
    setDiscovering(true);
    setProgress({ scanned: 0, total: 0 });
    const ctrl = new AbortController();
    discoverCtrlRef.current = ctrl;
    try {
      const server = await discoverServer((p) => setProgress(p), ctrl.signal);
      if (server) {
        setFound(server);
        setHost(server.host);
        setPort(String(server.port));
      } else if (!ctrl.signal.aborted) {
        setError(
          "Ningún servidor Meser encontrado. Revisa que el desktop esté encendido, en la misma red y el puerto 3457 abierto."
        );
      }
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setError(e instanceof ApiError ? e.message : "No se pudo buscar en la red.");
      }
    } finally {
      setDiscovering(false);
      setProgress(null);
      discoverCtrlRef.current = null;
    }
  }

  async function handleConnectFound(s: DiscoveredServer): Promise<void> {
    setBusy(true);
    setError("");
    try {
      await connect({
        host: s.host,
        port: s.port,
        clientId: s.clientId,
        clientName: s.clientName,
        clientLogo: s.clientLogo ?? null,
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo conectar.");
    } finally {
      setBusy(false);
    }
  }

  async function handleScan(): Promise<void> {
    setError("");
    setScanning(true);
    try {
      const supported = await BarcodeScanner.isSupported();
      if (!supported.supported) {
        setError("El escáner no está disponible en este dispositivo.");
        setScanning(false);
        return;
      }
      const perms = await BarcodeScanner.checkPermissions();
      if (perms.camera !== "granted") {
        const req = await BarcodeScanner.requestPermissions();
        if (req.camera !== "granted") {
          setError("Se necesita el permiso de cámara para escanear el QR.");
          setScanning(false);
          return;
        }
      }
      document.body.classList.add("barcode-scanner-active");
      const listener = await BarcodeScanner.addListener("barcodesScanned", (event) => {
        const raw = event.barcodes[0]?.rawValue;
        void (async () => {
          await stopAndClose();
          if (!raw) {
            setError("No se leyó ningún código QR.");
            return;
          }
          try {
            const payload = JSON.parse(raw) as QrPayload;
            if (payload.v !== 1 || !payload.host) throw new Error("bad-qr");
            setHost(payload.host);
            setPort(String(payload.port));
            await connect({
              host: payload.host,
              port: payload.port,
              clientId: payload.clientId ?? "",
              clientName: payload.clientName ?? "",
            });
          } catch {
            setError("El QR no es de conexión de Meser.");
          }
        })();
      });
      const backHandler = await App.addListener("backButton", () => {
        void stopAndClose();
      });
      closeScanRef.current = async () => {
        await backHandler.remove().catch(() => undefined);
        await listener.remove().catch(() => undefined);
        await BarcodeScanner.stopScan().catch(() => undefined);
        document.body.classList.remove("barcode-scanner-active");
        setScanning(false);
      };
      await BarcodeScanner.startScan({ formats: [BarcodeFormat.QrCode] });
    } catch (e) {
      document.body.classList.remove("barcode-scanner-active");
      setScanning(false);
      setError(e instanceof ApiError ? e.message : "No se pudo iniciar el escáner.");
    }
  }

  return (
    <div className="h-dvh flex flex-col overflow-hidden animate-fade bg-canvas">
      <div className="m-brand-gradient safe-top shrink-0 px-6 pb-10 pt-5">
        <div className="app-width">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/logo-marca.png"
                alt="Meser"
                className="w-12 h-12 shrink-0 rounded-2xl bg-white shadow-xs"
              />
              <div className="min-w-0">
                <h1 className="text-white text-2xl font-black leading-tight tracking-[-0.02em]">
                  Conecta con Meser
                </h1>
                <p className="text-white/85 text-xs mt-0.5">Red local del establecimiento</p>
              </div>
            </div>
            <ThemeIconButton onDark />
          </div>
          <p className="text-white/85 text-sm mt-4 leading-relaxed">
            Elige una opción para conectar este dispositivo al sistema POS de tu restaurante.
          </p>
        </div>
      </div>

      <div className="bg-canvas rounded-t-2xl -mt-5 flex-1 min-h-0 overflow-y-auto px-4 pt-5 pb-[min(max(var(--safe-bottom),32px),44px)]">
        <div className="app-width space-y-3">
          <section className="m-card p-4 space-y-3 animate-slide-up">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-[10px] bg-surface-subtle text-ink flex items-center justify-center shrink-0">
                <SearchIcon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-ink">Buscar en la red</h2>
                <p className="text-xs text-ink-secondary">
                  Detecta automáticamente el POS en el puerto <span className="tabular-nums font-semibold">3457</span>.
                </p>
              </div>
            </div>

            {!found && (
              <Button
                full
                size="lg"
                variant="primary"
                onClick={() => void handleDiscover()}
                disabled={busy || scanning || discovering}
              >
                {discovering ? <Spinner onDark /> : <SearchIcon className="w-5 h-5" />}
                Buscar servidor en la red
              </Button>
            )}

            {discovering && (
              <div className="space-y-2 pt-1">
                <div className="flex justify-between text-xs text-ink-secondary">
                  <span>Buscando…</span>
                  <span className="tabular-nums font-semibold">
                    {progress ? `${progress.scanned}/${progress.total} revisados` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => discoverCtrlRef.current?.abort()}
                  className="text-xs font-bold text-brand underline underline-offset-4 self-start"
                >
                  Cancelar búsqueda
                </button>
              </div>
            )}

            {found && (
              <div className="rounded-[12px] bg-surface-subtle p-3.5 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-ok animate-pulse shrink-0" />
                  <span className="text-sm font-bold text-ink break-words">
                    {found.clientName || "Servidor Meser"}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary tabular-nums">
                  {found.host}:{found.port}
                </p>
                <Button
                  full
                  size="lg"
                  variant="primary"
                  onClick={() => void handleConnectFound(found)}
                  disabled={busy}
                >
                  {busy ? <Spinner onDark /> : <LinkIcon className="w-5 h-5" />}
                  Conectar
                </Button>
              </div>
            )}
          </section>

          <section className="m-card p-4 space-y-3 animate-slide-up">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-[10px] bg-surface-subtle text-ink flex items-center justify-center shrink-0">
                <QrCodeScannerIcon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-ink">Escanear código QR</h2>
                <p className="text-xs text-ink-secondary">
                  En el computador abre Configuración → &quot;Conectar dispositivo&quot;.
                </p>
              </div>
            </div>
            <Button full variant="neutral" onClick={handleScan} disabled={busy || scanning}>
              {scanning ? <Spinner onDark /> : <QrCodeScannerIcon className="w-5 h-5" />}
              Escanear QR
            </Button>
          </section>

          <section className="m-card p-4 space-y-3 animate-slide-up">
            <button
              type="button"
              onClick={() => setManualOpen((v) => !v)}
              className="w-full flex items-center justify-between min-h-[40px]"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-[10px] bg-surface-subtle text-ink flex items-center justify-center shrink-0">
                  <LinkIcon className="w-5 h-5" />
                </span>
                <span className="text-sm font-extrabold text-ink">Ingreso manual</span>
              </div>
              <span
                className={`text-ink-muted transition-transform duration-150 ${
                  manualOpen ? "rotate-180" : ""
                }`}
              >
                <ChevronDownIcon className="w-5 h-5" />
              </span>
            </button>
            {manualOpen && (
              <div className="space-y-3.5 pt-2 border-t border-divider">
                <Input
                  label="Dirección IP del computador"
                  placeholder="192.168.1.10"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  autoCapitalize="none"
                />
                <Input
                  label="Puerto"
                  placeholder="3457"
                  value={port}
                  onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                />
                <Input
                  label="NIT del establecimiento"
                  placeholder="900123456"
                  value={nit}
                  onChange={(e) => setNit(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                />
                <Button
                  full
                  size="lg"
                  variant="primary"
                  onClick={handleValidateAndConnect}
                  disabled={busy || scanning}
                >
                  {busy ? <Spinner onDark /> : <CheckCircleIcon className="w-5 h-5" />}
                  Validar y conectar
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>

      {error && <Toast type="error" message={error} onDismiss={() => setError("")} />}

      {scanning &&
        createPortal(
          <div className="fixed inset-0 z-50" id="scan-frame">
            <button
              onClick={() => void stopAndClose()}
              style={{ top: "calc(var(--safe-top) + 2rem)" }}
              className="absolute right-5 z-20 w-11 h-11 rounded-[12px] bg-black/65 text-white flex items-center justify-center active:scale-95"
              aria-label="Cancelar escaneo"
            >
              <CloseIcon className="w-6 h-6" />
            </button>
            <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
              <div
                className="relative w-[19rem] h-[19rem] rounded-2xl"
                style={{ boxShadow: "0 0 0 9999px rgba(0,0,0,0.6)" }}
              >
                <span className="absolute top-0 left-0 w-10 h-10 border-t-4 border-l-4 border-ok rounded-tl-2xl" />
                <span className="absolute top-0 right-0 w-10 h-10 border-t-4 border-r-4 border-ok rounded-tr-2xl" />
                <span className="absolute bottom-0 left-0 w-10 h-10 border-b-4 border-l-4 border-ok rounded-bl-2xl" />
                <span className="absolute bottom-0 right-0 w-10 h-10 border-b-4 border-r-4 border-ok rounded-br-2xl" />
                <span className="absolute left-4 right-4 top-1/2 h-0.5 bg-ok opacity-85 animate-scan-line" />
              </div>
            </div>
            <p className="absolute left-0 right-0 bottom-16 text-center text-white font-semibold px-8">
              Apunta al QR en el computador (Configuración → Conectar dispositivo)
            </p>
          </div>,
          document.body
        )}
    </div>
  );
}
