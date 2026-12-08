import { App } from "@capacitor/app";
import { BarcodeFormat, BarcodeScanner } from "@capacitor-mlkit/barcode-scanning";

export interface QrScanSession {
  stop: () => Promise<void>;
}

export interface StartQrScanOptions {
  onScan: (rawValue: string) => void | Promise<void>;
  onError: (message: string) => void;
  onClosed?: () => void;
}

/**
 * Inicia una sesión de escaneo QR reutilizando el flujo probado de MLKit Barcode Scanning.
 * Garantiza debounce estricto (`handled`) para procesar únicamente la primera lectura y cerrar
 * inmediatamente la cámara antes de ejecutar `onScan`.
 */
export async function startQrScan(options: StartQrScanOptions): Promise<QrScanSession | null> {
  const { onScan, onError, onClosed } = options;

  try {
    const supported = await BarcodeScanner.isSupported();
    if (!supported.supported) {
      onError("El escáner no está disponible en este dispositivo.");
      onClosed?.();
      return null;
    }

    const perms = await BarcodeScanner.checkPermissions();
    if (perms.camera !== "granted") {
      const req = await BarcodeScanner.requestPermissions();
      if (req.camera !== "granted") {
        onError("Se necesita el permiso de cámara para escanear el QR.");
        onClosed?.();
        return null;
      }
    }

    let closed = false;
    let handled = false;
    let listener: { remove: () => Promise<void> } | null = null;
    let backHandler: { remove: () => Promise<void> } | null = null;

    const stop = async (): Promise<void> => {
      if (closed) return;
      closed = true;
      await backHandler?.remove().catch(() => undefined);
      await listener?.remove().catch(() => undefined);
      await BarcodeScanner.stopScan().catch(() => undefined);
      document.body.classList.remove("barcode-scanner-active");
      onClosed?.();
    };

    document.body.classList.add("barcode-scanner-active");

    listener = await BarcodeScanner.addListener("barcodesScanned", (event) => {
      if (handled) return;
      handled = true;
      const raw = event.barcodes[0]?.rawValue ?? "";
      void (async () => {
        await stop();
        if (!raw) {
          onError("No se leyó ningún código QR.");
          return;
        }
        await onScan(raw);
      })();
    });

    backHandler = await App.addListener("backButton", () => {
      void stop();
    });

    await BarcodeScanner.startScan({ formats: [BarcodeFormat.QrCode] });
    return { stop };
  } catch (e) {
    document.body.classList.remove("barcode-scanner-active");
    onClosed?.();
    onError(e instanceof Error && e.message ? e.message : "No se pudo iniciar el escáner.");
    return null;
  }
}

export function forceCleanupQrScanner(): void {
  document.body.classList.remove("barcode-scanner-active");
  void BarcodeScanner.stopScan().catch(() => undefined);
}
