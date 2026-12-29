import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { forwardRef, useRef, useState } from "react";
import { CloseIcon, RestaurantIcon } from "./icons";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "neutral" | "secondary" | "ghost" | "outline" | "danger";
  size?: "md" | "lg";
  full?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  full = false,
  className = "",
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary: "m-btn-primary",
    neutral: "m-btn-neutral",
    secondary: "m-btn-secondary",
    ghost: "m-btn-ghost",
    outline: "m-btn-outline",
    danger: "m-btn-danger",
  };
  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    md: "min-h-[44px] px-4 py-2.5 text-sm",
    lg: "min-h-[48px] h-12 px-5 py-3 text-base",
  };
  return (
    <button
      className={`m-btn ${variants[variant]} ${sizes[size]} ${full ? "w-full" : ""} ${className}`}
      {...props}
    />
  );
}

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "ref"> {
  label?: string;
  error?: string;
  icon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>((props, ref) => {
  const { label, error, icon, className = "", ...rest } = props;
  return (
    <label className="block w-full">
      {label && (
        <span className="block text-xs font-bold text-ink-secondary mb-1.5">{label}</span>
      )}
      <div className="relative">
        {icon && (
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none">
            {icon}
          </span>
        )}
        <input
          ref={ref}
          className={`w-full min-h-[44px] rounded-[10px] border-[1.5px] border-divider bg-surface-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:outline-none focus:ring-0 focus:border-brand focus:bg-surface ${icon ? "pl-11" : ""} ${className}`}
          {...rest}
        />
      </div>
      {error && <span className="block text-xs font-semibold text-err mt-1">{error}</span>}
    </label>
  );
});

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  compact?: boolean;
}

export function TextArea({ label, compact = false, className = "", ...props }: TextAreaProps) {
  return (
    <label className="block w-full">
      {label && (
        <span className="block text-xs font-bold text-ink-secondary mb-1.5">{label}</span>
      )}
      <textarea
        className={`w-full rounded-[10px] border-[1.5px] border-divider bg-surface-subtle text-ink placeholder:text-ink-muted transition-colors duration-150 focus:outline-none focus:ring-0 focus:border-brand focus:bg-surface ${
          compact ? "px-3 py-2 text-sm" : "px-3.5 py-2.5 text-sm"
        } ${className}`}
        {...props}
      />
    </label>
  );
}

export function Spinner({
  className = "",
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  return (
    <span
      className={`inline-block w-5 h-5 border-2 rounded-full animate-spin ${
        onDark
          ? "border-white/30 border-t-white"
          : "border-ink-muted/30 border-t-brand"
      } ${className}`}
    />
  );
}

export function contrastInk(hexColor: string): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hexColor || "").trim());
  if (!m) return "#ffffff";
  let hex = m[1];
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  const n = parseInt(hex, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? "#21120d" : "#ffffff";
}

const ORDER_TYPE_PALETTE: Record<string, { light: string; dark: string }> = {
  ONSITE: { light: "#d95d0b", dark: "#fb923c" },
  CARRY: { light: "#059669", dark: "#34d399" },
  DELIVERY: { light: "#1d4ed8", dark: "#60a5fa" },
  COUNTER: { light: "#7c3aed", dark: "#a78bfa" },
};

/**
 * Fuente única de color para los tipos de pedido en toda la app.
 * Garantiza coherencia exacta entre filtros, comandas, Paso 0, header y detalle,
 * sin confundirse con los colores semánticos de estado (ok/warn/err).
 */
export function orderTypeColor(
  paramType: string | undefined,
  isDark: boolean,
  fallbackHex?: string
): string {
  const entry = paramType ? ORDER_TYPE_PALETTE[paramType.toUpperCase()] : undefined;
  if (entry) return isDark ? entry.dark : entry.light;
  return readableAccent(fallbackHex, isDark);
}

/**
 * Ajusta cualquier color proveniente de BD para garantizar contraste alto y vivo
 * tanto sobre superficie blanca (Modo Claro) como sobre Espresso oscuro (Modo Oscuro).
 */
export function readableAccent(hexColor: string | undefined, isDark: boolean): string {
  const fallback = isDark ? "#fb7318" : "#d9480f";
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hexColor || "").trim());
  if (!m) return fallback;
  let hex = m[1];
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  const n = parseInt(hex, 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;

  // Convertir a HSL para ajustar luminosidad manteniendo el matiz vivo y saturado
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  let l = (max + min) / 2;
  let s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  // Subir saturación si viene muy apagado/pastel
  if (s > 0.08 && s < 0.72) s = Math.min(0.85, s + 0.22);

  if (isDark) {
    // En Modo Oscuro (#1D130E): asegurar brillo vivo (L entre 58% y 70%)
    l = Math.max(0.6, Math.min(0.72, l < 0.55 ? 0.64 : l));
  } else {
    // En Modo Claro (#FFFFFF): asegurar contraste fuerte (L entre 34% y 42%; amarillos/verdes aún más firmes)
    const maxL = h >= 40 && h <= 175 ? 0.36 : 0.43;
    l = Math.min(maxL, Math.max(0.3, l));
  }

  // HSL -> RGB
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m0 = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  r = Math.round((r1 + m0) * 255);
  g = Math.round((g1 + m0) * 255);
  b = Math.round((b1 + m0) * 255);
  return `rgb(${r}, ${g}, ${b})`;
}

export function Chip({
  color,
  children,
  size = "md",
  variant = "dot",
  onDark = false,
}: {
  color: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  variant?: "dot" | "solid";
  onDark?: boolean;
}) {
  const sizes = {
    sm: "px-2 py-0.5 text-[11px]",
    md: "px-2.5 py-1 text-xs",
    lg: "px-3 py-1 text-xs",
  } as const;

  if (variant === "solid") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[8px] font-bold uppercase tracking-wide whitespace-nowrap ${sizes[size]}`}
        style={{ backgroundColor: color, color: contrastInk(color) }}
      >
        {children}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] font-semibold whitespace-nowrap ${
        onDark ? "bg-white/18 text-white" : "bg-surface-subtle text-ink"
      } ${sizes[size]}`}
    >
      <span
        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
          onDark ? "ring-1 ring-white/75" : ""
        }`}
        style={{ backgroundColor: color || "var(--meser-brand-accent)" }}
      />
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="w-14 h-14 rounded-2xl bg-surface-subtle flex items-center justify-center text-ink-muted mb-3">
        {icon}
      </div>
      <p className="font-bold text-ink">{title}</p>
      {subtitle && <div className="text-sm text-ink-secondary mt-1 max-w-xs">{subtitle}</div>}
      {action}
    </div>
  );
}

export function Toast({
  message,
  type = "info",
  onDismiss,
}: {
  message: string;
  type?: "success" | "error" | "info";
  onDismiss?: () => void;
}) {
  const styles: Record<string, string> = {
    success: "bg-[#047857] text-white",
    error: "bg-[#b91c1c] text-white",
    info: "bg-neutral-btn text-neutral-btn-ink",
  };
  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md tab:max-w-2xl z-[70] animate-slide-up"
      style={{ top: "calc(var(--safe-top, 0px) + 16px)" }}
    >
      <div
        className={`rounded-[12px] px-4 py-3 text-sm font-semibold flex items-center justify-between gap-3 ${styles[type]}`}
        style={{ boxShadow: "var(--meser-shadow-elevated)" }}
      >
        <span className="leading-snug">{message}</span>
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="shrink-0 w-8 h-8 -mr-1.5 rounded-lg flex items-center justify-center opacity-85 hover:opacity-100"
            aria-label="Cerrar"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ProductImage({
  srcs,
  alt,
  className = "",
}: {
  srcs: string[];
  alt?: string;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const first = srcs[0];
  const lastFirst = useRef(first);
  if (lastFirst.current !== first) {
    lastFirst.current = first;
    setIndex(0);
  }
  const current = srcs[index];
  if (!current) return null;
  return (
    <img
      src={current}
      alt={alt ?? ""}
      loading="lazy"
      className={className}
      onError={() => setIndex((i) => i + 1)}
    />
  );
}

export function ProductThumb({
  src,
  alt,
  className = "w-12 h-12 rounded-[10px] object-cover",
}: {
  src?: string | string[] | null;
  alt?: string;
  className?: string;
}) {
  const list = Array.isArray(src) ? src.filter((s) => !!s) : src ? [src] : [];
  const [index, setIndex] = useState(0);
  const first = list[0];
  const lastFirst = useRef(first);
  if (lastFirst.current !== first) {
    lastFirst.current = first;
    setIndex(0);
  }
  const current = list[index];
  if (!current) {
    return (
      <span className="w-12 h-12 rounded-[10px] bg-surface-subtle flex items-center justify-center text-ink-muted shrink-0">
        <RestaurantIcon className="w-5 h-5" />
      </span>
    );
  }
  return (
    <img
      src={current}
      alt={alt ?? ""}
      loading="lazy"
      className={`${className} bg-surface-subtle shrink-0`}
      onError={() => setIndex((i) => i + 1)}
    />
  );
}

export function formatMoney(value: number | string): string {
  const num = typeof value === "string" ? Number(value) : value;
  if (Number.isNaN(num)) return "$0";
  return `$${num.toLocaleString("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Bogota",
    });
  } catch {
    return iso;
  }
}
