import { useEffect, useRef, useState, type ComponentType, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  getMobileOrderStatusLabel,
  resolveMobileCapabilities,
  type OrderDTO,
  type TableDTO,
} from "../lib/types";
import type { PendingOrder } from "../lib/cache";
import { TABLE_OCCUPIED_CODE } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useTheme, type ThemeMode } from "../context/ThemeContext";
import {
  AddIcon,
  ChairIcon,
  ChevronRightIcon,
  ClockIcon,
  CloudOffIcon,
  DeleteIcon,
  MapPinIcon,
  MonitorIcon,
  MoonIcon,
  OrderStatusIcon,
  OrderTypeIcon,
  RefreshIcon,
  SunIcon,
  TableIcon,
  WarningIcon,
} from "./icons";
import { Button, formatMoney, formatTime, orderTypeColor } from "./ui";

export function TopBar({
  title,
  subtitle,
  left,
  right,
  large,
  variant = "brand",
  logoUrl,
  logoAlt,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  large?: boolean;
  variant?: "default" | "brand";
  logoUrl?: string | null;
  logoAlt?: string;
}) {
  const brand = variant === "brand";
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const showClientLogo = Boolean(logoUrl && failedLogoUrl !== logoUrl);

  return (
    <header
      className={`sticky top-0 z-10 safe-top-compact ${
        brand
          ? "m-shell-brand"
          : "bg-surface text-ink border-b border-divider"
      }`}
    >
      <div
        className={`app-width px-4 flex items-center justify-between gap-2.5 ${
          large ? "pt-2.5 pb-3 items-end" : "pt-2.5 pb-2.5"
        }`}
      >
        {left && <div className="shrink-0">{left}</div>}
        <div className={`min-w-0 ${left || right ? "flex-1" : ""}`}>
          <div className="flex items-start gap-2.5 min-w-0">
            {brand &&
              (showClientLogo ? (
                <div className="w-8 h-8 mt-0.5 rounded-[9px] bg-white p-0.5 flex items-center justify-center shrink-0 shadow-xs ring-1 ring-black/10">
                  <img
                    src={logoUrl!}
                    alt={logoAlt || "Logo del establecimiento"}
                    onError={() => setFailedLogoUrl(logoUrl ?? null)}
                    className="w-full h-full object-contain rounded-[7px]"
                  />
                </div>
              ) : (
                <img
                  src="/logo-marca.png"
                  alt="Meser"
                  className="w-7 h-7 mt-0.5 rounded-[8px] bg-white shrink-0 shadow-xs"
                />
              ))}
            <h1
              className={`leading-snug tracking-[-0.02em] break-words ${
                large ? "text-2xl font-black" : "text-[17px] font-extrabold"
              } ${brand ? "text-shell-ink" : "text-ink"}`}
            >
              {title}
            </h1>
          </div>
          {subtitle &&
            (typeof subtitle === "string" ? (
              <p
                className={`text-xs mt-0.5 tabular-nums ${
                  brand ? "text-shell-muted" : "text-ink-muted"
                }`}
              >
                {subtitle}
              </p>
            ) : (
              <div className="mt-1 flex items-center flex-wrap gap-1.5 min-w-0">{subtitle}</div>
            ))}
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
    </header>
  );
}

export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const options: { id: ThemeMode; label: string; Icon: ComponentType<{ className?: string }> }[] = [
    { id: "light", label: "Claro", Icon: SunIcon },
    { id: "dark", label: "Oscuro", Icon: MoonIcon },
    { id: "system", label: "Sistema", Icon: MonitorIcon },
  ];

  return (
    <div
      className={`grid grid-cols-3 gap-1 p-1 rounded-[10px] bg-surface-subtle ${className}`}
      role="radiogroup"
      aria-label="Apariencia"
    >
      {options.map(({ id, label, Icon }) => {
        const active = theme === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(id)}
            className={`min-h-[40px] rounded-[8px] px-2.5 py-2 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors duration-150 ${
              active
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ThemeIconButton({ onDark = true }: { onDark?: boolean }) {
  const { theme, cycleTheme } = useTheme();
  const Icon = theme === "light" ? SunIcon : theme === "dark" ? MoonIcon : MonitorIcon;
  const label =
    theme === "light"
      ? "Tema: Claro (toca para cambiar)"
      : theme === "dark"
        ? "Tema: Oscuro (toca para cambiar)"
        : "Tema: Sistema (toca para cambiar)";
  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={label}
      title={label}
      className={`w-10 h-10 rounded-[10px] flex items-center justify-center transition-colors duration-150 ${
        onDark
          ? "bg-white/15 text-white hover:bg-white/25"
          : "bg-surface-subtle text-ink hover:bg-surface-hover"
      }`}
    >
      <Icon className="w-5 h-5" />
    </button>
  );
}

export interface PrimaryAction {
  label: string;
  icon?: ComponentType<{ className?: string }>;
  dot?: boolean;
  disabled?: boolean;
  action: () => void;
  secondary?: {
    label: string;
    icon?: ComponentType<{ className?: string }>;
    onClick: () => void;
    disabled?: boolean;
  };
}

export interface BottomNavTab {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

export function ServerStatus({
  state,
  onDark = false,
}: {
  state: "online" | "offline" | "connecting";
  onDark?: boolean;
}) {
  if (state === "offline") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 h-7 text-[11px] font-bold uppercase tracking-wide whitespace-nowrap bg-[#b91c1c] text-white">
        <span className="w-2 h-2 rounded-full bg-white" />
        Sin conexión
      </span>
    );
  }

  const label = state === "online" ? "En línea" : "Conectando";
  const dot = state === "online" ? "bg-ok" : "bg-warn animate-pulse";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2 h-6 text-[11px] font-semibold whitespace-nowrap ${
        onDark ? "bg-white/15 text-white" : "bg-surface-subtle text-ink"
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

export function BottomNav({
  tabs,
  active,
  onSelect,
  center,
}: {
  tabs: BottomNavTab[];
  active?: string;
  onSelect: (id: string) => void;
  center?: {
    label: string;
    onClick: () => void;
    active?: boolean;
    icon?: ComponentType<{ className?: string }>;
    dot?: boolean;
    disabled?: boolean;
    secondary?: {
      label: string;
      icon?: ComponentType<{ className?: string }>;
      onClick: () => void;
      disabled?: boolean;
    };
  };
}) {
  const mid = Math.ceil(tabs.length / 2);
  const left = tabs.slice(0, mid);
  const right = tabs.slice(mid);

  const renderTab = (t: BottomNavTab) => {
    const isActive = active === t.id;
    const Icon = t.icon;
    return (
      <button
        key={t.id}
        onClick={() => onSelect(t.id)}
        className="relative flex-1 flex flex-col items-center justify-center py-2.5 gap-1 min-h-[52px]"
        aria-label={t.label}
      >
        <span
          className={`relative flex flex-col items-center gap-1 transition-colors duration-150 ${
            isActive ? "text-brand" : "text-ink-muted"
          }`}
        >
          <span className="relative">
            <Icon className="w-6 h-6" />
            {!!t.badge && t.badge > 0 && (
              <span className="absolute -top-1.5 -right-2.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#b91c1c] text-white text-[10px] font-bold tabular-nums leading-none">
                {t.badge}
              </span>
            )}
          </span>
          <span className="text-[11px] font-bold leading-none">{t.label}</span>
        </span>
      </button>
    );
  };

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-divider shadow-[0_-4px_16px_rgba(33,18,13,0.06)]"
      style={{ paddingBottom: "min(max(var(--safe-bottom), 6px), 40px)" }}
    >
      <div className="app-width grid grid-cols-[1fr_auto_1fr] px-2">
        <div className="flex justify-around">{left.map(renderTab)}</div>
        <div className="flex flex-row items-end justify-center gap-3">
          {center?.secondary && (
            <div className="flex flex-col items-center px-1 -mt-5">
              <button
                onClick={center.secondary.onClick}
                disabled={center.secondary.disabled}
                className="w-13 h-13 rounded-[14px] bg-surface-subtle text-ink flex items-center justify-center active:scale-95 transition-transform duration-150 disabled:opacity-50"
                style={{ boxShadow: "var(--meser-shadow-elevated)" }}
                aria-label={center.secondary.label}
              >
                {center.secondary.icon ? (
                  <center.secondary.icon className="w-6 h-6" />
                ) : (
                  <AddIcon className="w-6 h-6" />
                )}
              </button>
              <span className="text-[11px] font-bold text-ink-secondary mt-1 leading-none">
                {center.secondary.label}
              </span>
            </div>
          )}
          {center && (
            <div className="flex flex-col items-center px-1 -mt-5">
              <button
                onClick={center.onClick}
                disabled={center.disabled}
                className={`relative w-14 h-14 rounded-[14px] m-brand-gradient flex items-center justify-center active:scale-95 transition-transform duration-150 disabled:opacity-50 ${
                  center.active ? "ring-3 ring-brand/30" : ""
                }`}
                style={{ boxShadow: "var(--meser-shadow-elevated)" }}
                aria-label={center.label}
              >
                {center.icon ? <center.icon className="w-6 h-6" /> : <AddIcon className="w-6 h-6" />}
                {center.dot && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-brand-gold border-2 border-surface" />
                )}
              </button>
              <span className="text-[11px] font-bold text-brand mt-1 leading-none">
                {center.label}
              </span>
            </div>
          )}
        </div>
        <div className="flex justify-around">{right.map(renderTab)}</div>
      </div>
    </nav>
  );
}

let cachedFullHeight = typeof window !== "undefined" ? window.innerHeight : 0;

function useKeyboardSafeHeight(enabled: boolean): { height: number | null; kbOpen: boolean } {
  const [state, setState] = useState<{ height: number | null; kbOpen: boolean }>({
    height: null,
    kbOpen: false,
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setState({ height: null, kbOpen: false });
      return;
    }

    const compute = () => {
      const innerH = window.innerHeight;
      const vv = window.visualViewport;
      const vvH = vv ? vv.height : innerH;
      const rawKb = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--keyboard-height") || "0"
      );
      const kb = Number.isFinite(rawKb) && rawKb > 0 ? rawKb : 0;

      // Guardar la altura real sin teclado (máximo observado cuando kb === 0)
      if (kb === 0) {
        cachedFullHeight = Math.max(cachedFullHeight, innerH, vvH);
      } else if (cachedFullHeight === 0) {
        cachedFullHeight = Math.max(innerH, vvH);
      }

      const webViewShrank = cachedFullHeight - vvH > 80;

      if (webViewShrank) {
        // El WebView ya se redujo al espacio exacto sobre el teclado: NO volver a restar kb
        setState({ height: Math.round(vvH), kbOpen: true });
        return;
      }

      if (kb > 0) {
        // El WebView no se encogió (adjustNothing estricto): restar kb sobre la altura real
        const safeKb = Math.min(kb, cachedFullHeight * 0.52);
        setState({ height: Math.max(300, Math.round(cachedFullHeight - safeKb)), kbOpen: true });
        return;
      }

      setState({ height: null, kbOpen: false });
    };

    compute();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", compute);
    vv?.addEventListener("scroll", compute);
    window.addEventListener("resize", compute);

    const observer = new MutationObserver(compute);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    return () => {
      vv?.removeEventListener("resize", compute);
      vv?.removeEventListener("scroll", compute);
      window.removeEventListener("resize", compute);
      observer.disconnect();
    };
  }, [enabled]);

  return state;
}

const SHEET_DISMISS_DISTANCE = 80;
const SHEET_DISMISS_VELOCITY = 0.55;
const SHEET_DISMISS_MIN_FLICK_DISTANCE = 28;
const SHEET_DRAG_THRESHOLD = 8;

function hasScrolledAncestor(target: EventTarget | null, root: HTMLElement): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== root) {
    if (el.scrollTop > 0) return true;
    el = el.parentElement;
  }
  return root.scrollTop > 0;
}

export function Sheet({
  open,
  onClose,
  keyboardAware = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  keyboardAware?: boolean;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <SheetPortal onClose={onClose} keyboardAware={keyboardAware}>
      {children}
    </SheetPortal>
  );
}

function SheetPortal({
  onClose,
  keyboardAware,
  children,
}: {
  onClose: () => void;
  keyboardAware: boolean;
  children: ReactNode;
}) {
  const { height: visibleH, kbOpen } = useKeyboardSafeHeight(keyboardAware);
  const sheetRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(360);

  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const dragYRef = useRef(0);
  const gestureRef = useRef<{
    active: boolean;
    fromHandle: boolean;
    decision: "pending" | "drag" | "scroll";
    startX: number;
    startY: number;
    lastY: number;
    lastTime: number;
    prevY: number;
    prevTime: number;
    pointerId: number | null;
  }>({
    active: false,
    fromHandle: false,
    decision: "pending",
    startX: 0,
    startY: 0,
    lastY: 0,
    lastTime: 0,
    prevY: 0,
    prevTime: 0,
    pointerId: null,
  });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const finishDragRef = useRef<() => void>(() => {});

  useEffect(() => {
    finishDragRef.current = () => {
      const g = gestureRef.current;
      if (!g.active) return;
      const wasDragging = g.decision === "drag";
      const finalDragY = dragYRef.current;
      const dt = g.lastTime - g.prevTime;
      const velocity = dt > 0 ? (g.lastY - g.prevY) / dt : 0;

      g.active = false;
      g.decision = "pending";
      g.pointerId = null;

      if (!wasDragging) return;

      if (
        finalDragY >= SHEET_DISMISS_DISTANCE ||
        (finalDragY >= SHEET_DISMISS_MIN_FLICK_DISTANCE && velocity > SHEET_DISMISS_VELOCITY)
      ) {
        if (closingRef.current) return;
        closingRef.current = true;
        setDragging(false);
        setClosing(true);
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
        }
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null;
          closingRef.current = false;
          dragYRef.current = 0;
          setDragY(0);
          setClosing(false);
          onCloseRef.current();
        }, 180);
      } else {
        dragYRef.current = 0;
        setDragging(false);
        setDragY(0);
      }
    };
  }, []);

  useEffect(() => {
    const sheetEl = sheetRef.current;
    if (!sheetEl) return;

    const onTouchStart = (e: TouchEvent) => {
      if (closingRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const handleEl = handleRef.current;
      const fromHandle = Boolean(
        handleEl && e.target instanceof Node && handleEl.contains(e.target)
      );
      if (!fromHandle && hasScrolledAncestor(e.target, sheetEl)) return;

      const now = performance.now();
      gestureRef.current = {
        active: true,
        fromHandle,
        decision: fromHandle ? "drag" : "pending",
        startX: touch.clientX,
        startY: touch.clientY,
        lastY: touch.clientY,
        lastTime: now,
        prevY: touch.clientY,
        prevTime: now,
        pointerId: null,
      };
      if (fromHandle) {
        setSheetHeight(Math.max(sheetEl.offsetHeight, 240));
        setDragging(true);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g.active || closingRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;

      if (g.decision === "scroll") return;

      if (g.decision === "pending") {
        if (
          sheetEl.scrollTop > 0 ||
          dy < -6 ||
          (Math.abs(dx) > SHEET_DRAG_THRESHOLD && Math.abs(dx) >= Math.abs(dy))
        ) {
          g.decision = "scroll";
          return;
        }
        if (dy > SHEET_DRAG_THRESHOLD && dy > Math.abs(dx) && sheetEl.scrollTop <= 0) {
          g.decision = "drag";
          setSheetHeight(Math.max(sheetEl.offsetHeight, 240));
          setDragging(true);
        } else {
          return;
        }
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      const nextY = Math.max(0, dy);
      const now = performance.now();
      if (now - g.lastTime >= 16) {
        g.prevY = g.lastY;
        g.prevTime = g.lastTime;
      }
      g.lastY = touch.clientY;
      g.lastTime = now;
      dragYRef.current = nextY;
      setDragY(nextY);
    };

    const onTouchEnd = () => {
      finishDragRef.current();
    };

    sheetEl.addEventListener("touchstart", onTouchStart, { passive: true });
    sheetEl.addEventListener("touchmove", onTouchMove, { passive: false });
    sheetEl.addEventListener("touchend", onTouchEnd, { passive: true });
    sheetEl.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      sheetEl.removeEventListener("touchstart", onTouchStart);
      sheetEl.removeEventListener("touchmove", onTouchMove);
      sheetEl.removeEventListener("touchend", onTouchEnd);
      sheetEl.removeEventListener("touchcancel", onTouchEnd);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      closingRef.current = false;
      dragYRef.current = 0;
      gestureRef.current.active = false;
      gestureRef.current.decision = "pending";
      gestureRef.current.pointerId = null;
    };
  }, []);

  const handleMousePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || closingRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    gestureRef.current = {
      active: true,
      fromHandle: true,
      decision: "drag",
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      prevY: e.clientY,
      prevTime: now,
      pointerId: e.pointerId,
    };
    setSheetHeight(Math.max(sheetRef.current?.offsetHeight ?? 360, 240));
    setDragging(true);
  };

  const handleMousePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId || closingRef.current) return;
    const nextY = Math.max(0, e.clientY - g.startY);
    const now = performance.now();
    if (now - g.lastTime >= 16) {
      g.prevY = g.lastY;
      g.prevTime = g.lastTime;
    }
    g.lastY = e.clientY;
    g.lastTime = now;
    dragYRef.current = nextY;
    setDragY(nextY);
  };

  const handleMousePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (gestureRef.current.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    finishDragRef.current();
  };

  const backdropOpacity = closing
    ? 0
    : dragY > 0
      ? Math.max(0, 1 - dragY / sheetHeight)
      : undefined;

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div
        className="absolute inset-0 bg-black/50 animate-fade"
        style={{
          opacity: backdropOpacity,
          transition: dragging ? "none" : "opacity 200ms ease-out",
        }}
        onClick={() => {
          if (!closingRef.current) onClose();
        }}
      />
      <div
        className="absolute inset-x-0 top-0 flex flex-col justify-end pointer-events-none"
        style={{
          height: visibleH ? `${visibleH}px` : "100%",
          transition: "height 160ms cubic-bezier(0.32, 0.72, 0, 1)",
        }}
      >
        <div
          ref={sheetRef}
          className="pointer-events-auto w-full m-glass-sheet rounded-t-2xl px-5 animate-sheet-up max-h-[88%] overflow-y-auto"
          style={{
            paddingBottom: kbOpen
              ? "14px"
              : "min(max(var(--safe-bottom), 20px), 40px)",
            transform: closing
              ? "translateY(100%)"
              : dragY > 0
                ? `translateY(${dragY}px)`
                : "translateY(0)",
            transition: dragging
              ? "none"
              : closing
                ? "transform 180ms cubic-bezier(0.32, 0.72, 0, 1)"
                : "transform 200ms cubic-bezier(0.32, 0.72, 0, 1)",
          }}
        >
          <div
            ref={handleRef}
            onPointerDown={handleMousePointerDown}
            onPointerMove={handleMousePointerMove}
            onPointerUp={handleMousePointerUp}
            onPointerCancel={handleMousePointerUp}
            className="pt-3 pb-3 -mx-5 px-5 mb-1 cursor-grab active:cursor-grabbing touch-none select-none"
            style={{ touchAction: "none" }}
          >
            <div className="w-12 h-1.5 rounded-full bg-ink-muted/35 mx-auto" aria-hidden="true" />
          </div>
          <div className="app-width pb-1">{children}</div>
        </div>
      </div>
    </div>,
    document.body
  );
}

type StatusStyle = {
  kind: "solid" | "dot";
  classes: string;
  dotColor?: string;
};

const STATE_STYLE: Record<string, StatusStyle> = {
  PENDING: {
    kind: "dot",
    classes: "bg-surface-subtle text-ink",
    dotColor: "bg-warn",
  },
  PREPARATION: {
    kind: "solid",
    classes: "bg-[#c2410c] text-white",
  },
  READY: {
    kind: "solid",
    classes: "bg-[#047857] text-white",
  },
  DELIVERED: {
    kind: "dot",
    classes: "bg-surface-subtle text-ink",
    dotColor: "bg-ok",
  },
  CANCELED: {
    kind: "solid",
    classes: "bg-[#b91c1c] text-white",
  },
  INVOICED: {
    kind: "dot",
    classes: "bg-surface-subtle text-ink-secondary",
    dotColor: "bg-ink-muted",
  },
};

export function StatusChip({
  status,
  kitchenKdsEnabled = true,
}: {
  status?: { paramStatus?: string; name?: string } | null;
  kitchenKdsEnabled?: boolean;
}) {
  if (!status) return null;
  const st = STATE_STYLE[status.paramStatus ?? ""] ?? STATE_STYLE.INVOICED;
  const label = getMobileOrderStatusLabel(
    status.paramStatus,
    status.name ?? "",
    kitchenKdsEnabled
  );

  if (st.kind === "solid") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide whitespace-nowrap ${st.classes}`}
      >
        <OrderStatusIcon status={status.paramStatus ?? ""} className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${st.classes}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${st.dotColor ?? "bg-ink-muted"}`} />
      {label}
    </span>
  );
}

export function Stepper({ step, total }: { step: number; total: number }) {
  const dots: ReactNode[] = [];
  for (let i = 0; i < total; i++) {
    dots.push(
      <span
        key={i}
        className={`h-1.5 rounded-full transition-all duration-150 ${
          i <= step ? "bg-brand w-6" : "bg-surface-subtle w-3"
        }`}
      />
    );
  }
  return <div className="flex items-center gap-1.5">{dots}</div>;
}

function computeOrderTotal(order: OrderDTO): number {
  const direct = Number(order.total ?? 0);
  if (!Number.isNaN(direct) && direct > 0) return direct;
  if (!Array.isArray(order.items) || order.items.length === 0) return 0;
  return order.items.reduce(
    (sum, it) => sum + Number(it.menuItem?.price ?? 0) * Number(it.quantity ?? 0),
    0
  );
}

const STATUS_TEXT_COLOR: Record<string, string> = {
  PENDING: "text-warn",
  PREPARATION: "text-warn",
  READY: "text-ok",
  DELIVERED: "text-ok",
  CANCELED: "text-err",
  INVOICED: "text-ink-muted",
};

export function OrderCard({ order, onClick }: { order: OrderDTO; onClick: () => void }) {
  const { connection } = useAuth();
  const capabilities = resolveMobileCapabilities(connection);
  const { resolvedTheme } = useTheme();
  const typeColor = orderTypeColor(
    order.type?.paramType,
    resolvedTheme === "dark",
    order.type?.colorLabel
  );
  const tableLabel = order.table?.name
    ? order.table.name.toLowerCase().startsWith("mesa")
      ? order.table.name
      : `Mesa ${order.table.name}`
    : null;
  const customerName = order.metadataOrder?.[0]?.nameCustomer || order.guestCustomer?.name;
  const primaryHeading = tableLabel || customerName || `Orden #${order.localNumber}`;
  const orderTotal = computeOrderTotal(order);
  const itemCount = Array.isArray(order.items)
    ? order.items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0)
    : 0;
  const statusParam = order.orderStatus?.paramStatus ?? "";
  const statusColorClass = STATUS_TEXT_COLOR[statusParam] ?? "text-ink-secondary";
  const isDark = resolvedTheme === "dark";
  const paramType = (order.type?.paramType ?? "").toUpperCase();

  const headerGradient = isDark
    ? `linear-gradient(135deg, color-mix(in srgb, ${typeColor} 24%, transparent) 0%, color-mix(in srgb, ${typeColor} 6%, transparent) 100%)`
    : `linear-gradient(135deg, color-mix(in srgb, ${typeColor} 15%, transparent) 0%, color-mix(in srgb, ${typeColor} 3%, transparent) 100%)`;

  const sealStyle =
    paramType === "ONSITE"
      ? {
          backgroundImage: "linear-gradient(145deg, #FB7318 0%, #D95D0B 100%)",
          boxShadow:
            "0 8px 16px -4px rgba(217, 93, 11, 0.50), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
        }
      : paramType === "CARRY"
        ? {
            backgroundImage: "linear-gradient(145deg, #10B981 0%, #059669 100%)",
            boxShadow:
              "0 8px 16px -4px rgba(5, 150, 105, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
          }
        : paramType === "DELIVERY"
          ? {
              backgroundImage: "linear-gradient(145deg, #3B82F6 0%, #1D4ED8 100%)",
              boxShadow:
                "0 8px 16px -4px rgba(29, 78, 216, 0.50), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
            }
          : {
              backgroundImage: `linear-gradient(145deg, color-mix(in srgb, ${typeColor} 85%, #ffffff) 0%, ${typeColor} 100%)`,
              boxShadow: `0 8px 16px -4px color-mix(in srgb, ${typeColor} 50%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.35)`,
            };

  return (
    <button
      onClick={onClick}
      className="relative w-full text-left m-card border border-divider flex flex-col transition-transform duration-150 active:scale-[0.99]"
    >
      <div
        className="absolute -top-3 right-3 z-10 w-12 h-12 rounded-[13px] flex items-center justify-center text-white border border-white/25 pointer-events-none"
        style={sealStyle}
        aria-hidden="true"
      >
        <OrderTypeIcon type={order.type?.paramType ?? ""} className="w-6 h-6 shrink-0" />
      </div>

      <div
        className="px-3.5 py-2 pr-17 rounded-t-[13px] flex flex-col gap-0.5 border-b border-divider/60"
        style={{ backgroundImage: headerGradient }}
      >
        <span
          className="text-[11px] font-extrabold uppercase tracking-wider truncate tabular-nums"
          style={{ color: typeColor }}
        >
          {order.type?.name || "Pedido"} · #{order.localNumber}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-ink-secondary font-semibold tabular-nums">
          <ClockIcon className="w-3 h-3 shrink-0" />
          {formatTime(order.createdAt)}
        </span>
      </div>

      <div className="p-3.5 pt-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[18px] font-black text-ink tracking-tight leading-snug truncate">
              {primaryHeading}
            </span>
            {tableLabel && customerName && (
              <p className="text-xs text-ink-secondary mt-0.5 truncate">{customerName}</p>
            )}
          </div>
          {orderTotal > 0 && (
            <span className="text-[18px] font-black text-ink tabular-nums shrink-0">
              {formatMoney(orderTotal)}
            </span>
          )}
        </div>

        <div className="mt-2.5 pt-2 border-t border-dashed border-divider flex items-center justify-between gap-2 text-xs">
          {order.orderStatus ? (
            <span className={`inline-flex items-center gap-1.5 font-bold ${statusColorClass}`}>
              <OrderStatusIcon status={statusParam} className="w-3.5 h-3.5 shrink-0" />
              <span>
                {getMobileOrderStatusLabel(
                  statusParam,
                  order.orderStatus.name,
                  capabilities.kitchenKdsEnabled
                )}
              </span>
            </span>
          ) : (
            <span className="text-ink-muted font-medium">Sin estado</span>
          )}
          <span className="inline-flex items-center gap-0.5 text-ink-muted font-semibold tabular-nums shrink-0">
            {itemCount > 0 ? `${itemCount} ${itemCount === 1 ? "ítem" : "ítems"}` : "Ver"}
            <ChevronRightIcon className="w-3.5 h-3.5 shrink-0" />
          </span>
        </div>
      </div>
    </button>
  );
}

export function PendingOrderCard({
  order,
  onRetry,
  onRemove,
  onChangeTable,
}: {
  order: PendingOrder;
  onRetry: () => void;
  onRemove: () => void;
  onChangeTable?: () => void;
}) {
  const s = order.snapshot;
  const isTableConflict =
    order.errorCode === TABLE_OCCUPIED_CODE ||
    Boolean(order.error && /ocupada/i.test(order.error));

  return (
    <div className="w-full m-card border border-divider p-3.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider">
        <span
          className={`inline-flex items-center gap-1.5 ${
            isTableConflict ? "text-err" : "text-warn"
          }`}
        >
          {isTableConflict ? (
            <>
              <WarningIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Mesa ocupada</span>
            </>
          ) : (
            <>
              <CloudOffIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Sin sincronizar</span>
            </>
          )}
        </span>
        <span className="inline-flex items-center gap-1 text-ink-muted font-semibold tabular-nums shrink-0">
          <ClockIcon className="w-3 h-3 shrink-0" />
          {formatTime(new Date(order.createdAt).toISOString())}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2 mt-2">
        <p className="text-base font-black text-ink truncate">
          {s?.label || s?.typeName || "Pedido pendiente"}
        </p>
        {s?.itemCount && s.itemCount > 0 ? (
          <span className="text-xs font-bold text-ink-secondary tabular-nums shrink-0">
            {s.itemCount} {s.itemCount === 1 ? "ítem" : "ítems"}
          </span>
        ) : null}
      </div>

      {s?.label && s?.typeName && (
        <p className="text-xs text-ink-secondary mt-0.5">{s.typeName}</p>
      )}

      {order.error && (
        <p className="text-xs font-medium text-err mt-2.5 bg-surface-subtle px-3 py-2 rounded-[10px]">
          {isTableConflict ? order.error : `Error al sincronizar: ${order.error}`}
        </p>
      )}

      <div className="flex gap-2 mt-3 pt-2.5 border-t border-dashed border-divider flex-wrap">
        {isTableConflict && onChangeTable ? (
          <Button variant="primary" className="flex-1" onClick={onChangeTable}>
            <TableIcon className="w-4 h-4" />
            Elegir otra mesa
          </Button>
        ) : (
          <Button variant="neutral" className="flex-1" onClick={onRetry}>
            <RefreshIcon className="w-4 h-4" />
            Enviar ahora
          </Button>
        )}
        <Button variant="secondary" onClick={onRemove}>
          <DeleteIcon className="w-4 h-4" />
          Eliminar
        </Button>
      </div>
    </div>
  );
}

export function TableSuggestionSheet({
  open,
  occupiedTableName,
  preferredLocationId,
  preferredLocationName,
  tables,
  busy = false,
  actionLabel = "Seleccionar y continuar",
  onSelectTable,
  onClose,
}: {
  open: boolean;
  occupiedTableName: string;
  preferredLocationId?: number | null;
  preferredLocationName?: string | null;
  tables: TableDTO[];
  busy?: boolean;
  actionLabel?: string;
  onSelectTable: (table: TableDTO) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  const freeTables = tables
    .filter((t) => t.statusTab !== "OCCUPIED")
    .sort((a, b) => {
      const aSameLoc =
        preferredLocationId != null
          ? a.locationId === preferredLocationId
          : Boolean(preferredLocationName && a.locationName === preferredLocationName);
      const bSameLoc =
        preferredLocationId != null
          ? b.locationId === preferredLocationId
          : Boolean(preferredLocationName && b.locationName === preferredLocationName);
      if (aSameLoc !== bSameLoc) return aSameLoc ? -1 : 1;
      const aFree = a.statusTab === "FREE";
      const bFree = b.statusTab === "FREE";
      if (aFree !== bFree) return aFree ? -1 : 1;
      return (a.name || "").localeCompare(b.name || "", "es", { numeric: true });
    });

  const cleanOccupied = occupiedTableName.replace(/^Mesa\s*/i, "").trim() || occupiedTableName;

  return (
    <Sheet open={open} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-[10px] bg-[#b91c1c] text-white flex items-center justify-center shrink-0">
            <WarningIcon className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-extrabold text-ink leading-snug">
              La Mesa {cleanOccupied} acaba de ser ocupada
            </p>
            <p className="text-xs text-ink-secondary mt-0.5">
              {actionLabel}. Tu pedido se mantendrá intacto.
            </p>
          </div>
        </div>

        {freeTables.length === 0 ? (
          <div className="py-6 text-center text-sm text-ink-secondary bg-surface-subtle rounded-[12px] px-4">
            No hay mesas libres disponibles en este momento.
          </div>
        ) : (
          <div className="max-h-[52vh] overflow-y-auto pr-1 -mx-1 px-1 space-y-2.5 pt-1">
            <p className="text-xs font-bold text-ink-secondary tabular-nums">
              Mesas disponibles ({freeTables.length})
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {freeTables.map((t) => {
                const label = t.name.replace(/^Mesa\s*/i, "").trim() || t.name;
                const location = t.locationName?.trim() || null;
                const isSameZone =
                  (preferredLocationId != null && t.locationId === preferredLocationId) ||
                  (preferredLocationName && location === preferredLocationName);
                const reserved = t.statusTab === "RESERVED";
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={busy}
                    onClick={() => onSelectTable(t)}
                    className={`relative flex items-center gap-2.5 bg-surface-subtle hover:bg-surface-hover rounded-[12px] px-3 py-3 text-left transition-all duration-150 active:scale-[0.98] ${
                      isSameZone ? "ring-2 ring-brand" : ""
                    }`}
                  >
                    <span
                      className={`w-10 h-10 shrink-0 rounded-[10px] flex items-center justify-center ${
                        isSameZone ? "bg-brand text-white" : "bg-surface text-ink"
                      }`}
                    >
                      <TableIcon className="w-5 h-5" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-extrabold text-sm text-ink leading-tight truncate">
                        Mesa {label}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-ink-secondary mt-0.5 tabular-nums">
                        <ChairIcon className="w-3.5 h-3.5 shrink-0" />
                        {t.seats}
                        {reserved && <span className="text-warn font-bold ml-1">· Reservada</span>}
                      </span>
                      {location && (
                        <span className="flex items-center gap-1 text-[11px] text-ink-muted mt-0.5 truncate">
                          <MapPinIcon className="w-3 h-3 shrink-0" />
                          {location}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2">
          <Button full variant="ghost" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
