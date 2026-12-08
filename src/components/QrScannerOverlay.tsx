import { createPortal } from "react-dom";
import { CloseIcon } from "./icons";

export function QrScannerOverlay({
  open,
  hint = "Apunta al QR del pedido del comensal",
  onCancel,
}: {
  open: boolean;
  hint?: string;
  onCancel: () => void;
}) {
  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50" id="scan-frame">
      <button
        type="button"
        onClick={onCancel}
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

      <div
        className="absolute left-0 right-0 z-20 flex flex-col items-center gap-4 px-8"
        style={{ bottom: "calc(var(--safe-bottom) + 2.5rem)" }}
      >
        <p className="text-center text-white font-semibold">{hint}</p>
        <button
          type="button"
          onClick={onCancel}
          className="px-5 min-h-[42px] rounded-[12px] bg-black/65 text-white text-sm font-bold border border-white/20 active:scale-95"
        >
          Cancelar
        </button>
      </div>
    </div>,
    document.body
  );
}
