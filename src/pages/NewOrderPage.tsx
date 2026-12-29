import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  addPendingOrder,
  getCachedCatalog,
  getPopularCounts,
  recordPopular,
  saveCachedTables,
  saveCatalog,
} from "../lib/cache";
import { cacheProductImages, hydrateImageCache, imageCandidates } from "../lib/images";
import { ApiError, TABLE_OCCUPIED_CODE } from "../lib/api";
import { rankAndFilterMenuItems } from "../lib/catalogSearch";
import { useCatalogViewPrefs } from "../hooks/useCatalogViewPrefs";
import { CatalogViewToolbar } from "../components/CatalogViewToolbar";
import {
  ORDER_QR_MAX_QTY,
  combineNotes,
  findMatchingFreeTable,
  findRecentlySentQrRef,
  parseCustomerOrderQr,
  recordSentQrRefs,
  resolveOrderQrItems,
  stripColombianDialCode,
  type CustomerOrderQrPayload,
} from "../lib/orderQr";
import {
  forceCleanupQrScanner,
  startQrScan,
  type QrScanSession,
} from "../lib/qrScanner";
import type {
  CartItem,
  CreateOrderDTO,
  MenuDTO,
  MenuItemDTO,
  OrderTypeDTO,
  ProductCategoryDTO,
  TableDTO,
} from "../lib/types";
import { ORDER_CONST, resolveMobileCapabilities } from "../lib/types";
import {
  Button,
  Chip,
  Input,
  ProductImage,
  ProductThumb,
  Spinner,
  TextArea,
  contrastInk,
  formatMoney,
  orderTypeColor,
} from "../components/ui";
import { Sheet, TableSuggestionSheet, type PrimaryAction } from "../components/kit";
import { QrScannerOverlay } from "../components/QrScannerOverlay";
import {
  AddIcon,
  ArrowBackIcon,
  ChairIcon,
  CheckCircleIcon,
  CloseIcon,
  DeleteIcon,
  HashIcon,
  InfoIcon,
  LocationIcon,
  LockIcon,
  MapPinIcon,
  MinusIcon,
  NextIcon,
  NotesIcon,
  OrderTypeIcon,
  PersonIcon,
  PhoneIcon,
  QrCodeScannerIcon,
  ReceiptIcon,
  RestaurantIcon,
  SearchIcon,
  SendIcon,
  ShoppingCartIcon,
  TableIcon,
  WarningIcon,
} from "../components/icons";

const STEPS = [
  { label: "Tipo", Icon: RestaurantIcon },
  { label: "Datos", Icon: PersonIcon },
  { label: "Productos", Icon: ShoppingCartIcon },
  { label: "Confirmar", Icon: ReceiptIcon },
  { label: "Enviar", Icon: SendIcon },
] as const;

interface DeliveryData {
  name: string;
  address: string;
  phone: string;
}

export default function NewOrderPage({
  setHeader,
  registerBack,
  registerPrimary,
  refreshOrders,
  active,
  catalogSignal,
}: {
  setHeader: (h: { title: ReactNode; subtitle?: ReactNode }) => void;
  registerBack: (fn: (() => void) | null) => void;
  registerPrimary: (a: PrimaryAction | null) => void;
  refreshOrders: () => Promise<void>;
  active: boolean;
  catalogSignal?: { kind: "tables" | "full"; nonce: number } | null;
}) {
  const { api, connection, session, navigate, notify, handleAuthError } = useAuth();
  const capabilities = useMemo(() => resolveMobileCapabilities(connection), [connection]);
  const { resolvedTheme } = useTheme();
  const {
    viewLayout,
    cardsColumns,
    columnOptions,
    setViewLayout,
    setCardsColumns,
  } = useCatalogViewPrefs();

  const [step, setStep] = useState(0);
  const [types, setTypes] = useState<OrderTypeDTO[]>([]);
  const [tables, setTables] = useState<TableDTO[]>([]);
  const [menu, setMenu] = useState<MenuDTO | null>(null);
  const [categories, setCategories] = useState<ProductCategoryDTO[]>([]);
  const [activeCategory, setActiveCategory] = useState<number | null>(null);
  const [changedType, setChangedType] = useState<OrderTypeDTO | null>(null);
  const [selectedTable, setSelectedTable] = useState<number | null>(null);
  const [delivery, setDelivery] = useState<DeliveryData>({ name: "", address: "", phone: "" });
  const [cart, setCart] = useState<CartItem[]>([]);
  const [notes, setNotes] = useState("");
  const [noteOpenId, setNoteOpenId] = useState<number | "order" | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [popular, setPopular] = useState<MenuItemDTO[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<CartItem | null>(null);
  const [sentText, setSentText] = useState<string | null>(null);
  const [createdOrderNumber, setCreatedOrderNumber] = useState<number | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [detailItem, setDetailItem] = useState<MenuItemDTO | null>(null);
  const [scanningQr, setScanningQr] = useState(false);
  const [scannedQrRefs, setScannedQrRefs] = useState<string[]>([]);
  const [qrWarning, setQrWarning] = useState<string | null>(null);
  const [duplicateQrPrompt, setDuplicateQrPrompt] = useState<{
    payload: CustomerOrderQrPayload;
    orderNumber: number | null;
  } | null>(null);
  const [allowDuplicateQr, setAllowDuplicateQr] = useState(false);
  const [draftCode, setDraftCode] = useState<string | null>(null);
  const [codeSheetOpen, setCodeSheetOpen] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [tableHint, setTableHint] = useState<string | null>(null);
  const [tableConflict, setTableConflict] = useState<{
    occupiedName: string;
    locationId?: number | null;
    locationName?: string | null;
    retrySubmit: boolean;
  } | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const finishTimerRef = useRef<number | null>(null);
  const scanSessionRef = useRef<QrScanSession | null>(null);
  const lastHeaderTypeRef = useRef<number | null>(null);
  const submittingRef = useRef(false);
  const lastCatalogNonceRef = useRef<number | null>(null);
  const stateRef = useRef({
    selectedTable,
    step,
    changedType,
    sentText,
  });
  stateRef.current = {
    selectedTable,
    step,
    changedType,
    sentText,
  };

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      scanSessionRef.current = null;
      forceCleanupQrScanner();
    };
  }, []);

  const stepsHeaderRef = useRef<HTMLElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stepsHeaderRef.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty("--steps-h", `${el.offsetHeight}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.setProperty("--steps-h", "0px");
    };
  }, []);

  useEffect(() => {
    const el = bannerRef.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty("--banner-h", `${el.offsetHeight}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.setProperty("--banner-h", "0px");
    };
  }, [offline]);

  const POPULAR_ID = -1;
  const categoryTouchedRef = useRef(false);

  const applyPopular = useCallback((items: MenuItemDTO[]) => {
    void getPopularCounts()
      .then((counts) => {
        const ranked = items
          .filter((it) => (counts[String(it.id)] ?? 0) > 0)
          .sort((a, b) => (counts[String(b.id)] ?? 0) - (counts[String(a.id)] ?? 0))
          .slice(0, 6);
        setPopular(ranked);
        if (ranked.length > 0 && !categoryTouchedRef.current) {
          setActiveCategory(POPULAR_ID);
        }
      })
      .catch(() => undefined);
  }, []);

  const applyCatalog = useCallback(
    (menuData: MenuDTO, types: OrderTypeDTO[], tables: TableDTO[], cats?: ProductCategoryDTO[]) => {
      setMenu(menuData);
      if (types.length) {
        const filteredTypes = types.filter((t) => {
          if (t.paramType === ORDER_CONST.DELIVERY) return capabilities.deliveryEnabled;
          if (t.paramType === ORDER_CONST.CARRY) return capabilities.carryEnabled;
          if (t.paramType === ORDER_CONST.ONSITE) return capabilities.tablesEnabled;
          if (t.paramType === ORDER_CONST.COUNTER) return capabilities.counterOrderTypeEnabled;
          return true;
        });
        const nextTypes = filteredTypes.length > 0 ? filteredTypes : types;
        setTypes(nextTypes);
        if (nextTypes.length === 1) {
          setChangedType((prev) => prev ?? nextTypes[0]);
          setStep((prev) => (prev === 0 ? 1 : prev));
        }
      }
      if (tables.length) setTables(tables);
      const derived = menuData.menuItems
        .map((i) => i.product.productCategory)
        .filter((c, idx, arr) => arr.findIndex((x) => x.id === c.id) === idx);
      const list = [...(cats && cats.length ? cats : derived)].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "es")
      );
      setCategories(list);
      setActiveCategory((prev) => prev ?? list[0]?.id ?? null);
      applyPopular(menuData.menuItems);
    },
    [applyPopular, capabilities]
  );

  const loadCatalog = useCallback(async () => {
    if (!api || !session) return;

    // 1) Mostrar el catálogo cacheado de inmediato (no esperar al servidor)
    const cached = await getCachedCatalog();
    if (cached.menu) {
      applyCatalog(cached.menu, cached.types ?? [], cached.tables ?? []);
      setLoading(false);
      void hydrateImageCache(
        api?.base ?? "",
        cached.menu.menuItems.map((i) => i.product)
      ).catch(() => undefined);
    }

    // 2) Refrescar desde el servidor en segundo plano
    try {
      const [menuData, typesData, tablesData, catsData] = await Promise.all([
        api.getMenu(),
        api.getOrderTypes(),
        api.getTables(),
        api.getCategories(),
      ]);
      applyCatalog(menuData, typesData, tablesData, catsData);
      setOffline(false);
      setError("");
      void cacheProductImages(
        api?.base ?? "",
        menuData.menuItems.map((i) => i.product)
      ).catch(() => undefined);
      void saveCatalog({ menu: menuData, types: typesData, tables: tablesData }).catch(() => undefined);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        handleAuthError(e);
        return;
      }
      setOffline(true);
      if (!cached.menu) {
        setError(
          e instanceof ApiError ? `Modo sin conexión: ${e.message}` : "No se pudo cargar el catálogo."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [api, session, applyCatalog, handleAuthError]);

  useEffect(() => {
    if (active) void loadCatalog();
  }, [active, loadCatalog]);

  useEffect(() => {
    if (!api || !session || !catalogSignal) return;
    if (lastCatalogNonceRef.current === catalogSignal.nonce) return;
    lastCatalogNonceRef.current = catalogSignal.nonce;

    if (catalogSignal.kind === "full") {
      void loadCatalog();
      return;
    }
    void (async () => {
      try {
        const freshTables = await api.getTables();
        setTables(freshTables);
        void saveCachedTables(freshTables).catch(() => undefined);

        // Si este mismo dispositivo está enviando la orden o acaba de enviarla,
        // no mostrar conflicto por la ocupación de nuestra propia mesa.
        if (submittingRef.current || stateRef.current.sentText !== null) return;

        const { selectedTable: curTable, changedType: curType, step: curStep } = stateRef.current;
        if (curTable !== null && curType?.paramType === ORDER_CONST.ONSITE) {
          const current = freshTables.find((t) => t.id === curTable);
          if (current && current.statusTab === "OCCUPIED") {
            setSelectedTable(null);
            setTableHint(null);
            if (curStep >= 2) {
              setTableConflict({
                occupiedName: current.name,
                locationId: current.locationId ?? null,
                locationName: current.locationName ?? null,
                retrySubmit: false,
              });
            } else {
              notify({
                type: "error",
                message: `La mesa ${current.name} acaba de ser ocupada.`,
              });
            }
          }
        }
      } catch {
        // ignore
      }
    })();
  }, [catalogSignal, api, session, loadCatalog, notify]);

  useEffect(() => {
    if (!api || !active) return;
    const timer = window.setInterval(() => void loadCatalog(), 60000);
    return () => window.clearInterval(timer);
  }, [api, active, loadCatalog]);

  useEffect(() => {
    if (
      step === 1 &&
      changedType &&
      (changedType.paramType === ORDER_CONST.DELIVERY ||
        changedType.paramType === ORDER_CONST.CARRY ||
        changedType.paramType === ORDER_CONST.COUNTER)
    ) {
      setTimeout(() => nameInputRef.current?.focus(), 100);
    }
  }, [step, changedType]);

  const cartTotal = useMemo(
    () => cart.reduce((sum, it) => sum + Number(it.menuItem.price) * it.quantity, 0),
    [cart]
  );

  const visibleItems = useMemo<MenuItemDTO[]>(() => {
    if (!menu) return [];
    const byName = (a: MenuItemDTO, b: MenuItemDTO) => a.product.name.localeCompare(b.product.name, "es");
    if (search.trim() !== "") return rankAndFilterMenuItems(menu.menuItems, search);
    if (activeCategory === POPULAR_ID) return popular;
    if (activeCategory === null) return [...menu.menuItems].sort(byName);
    return menu.menuItems
      .filter((it) => it.product.productCategory.id === activeCategory)
      .sort(byName);
  }, [menu, activeCategory, search, popular]);

  const categoryLabel = (cat: ProductCategoryDTO): string => cat.name;

  const findInCart = useCallback(
    (id: number): CartItem | undefined => cart.find((it) => it.menuItem.id === id),
    [cart]
  );

  function addItem(item: MenuItemDTO, quantity = 1, itemNotes = "") {
    setCart((prev) => {
      const idx = prev.findIndex((it) => it.menuItem.id === item.id);
      if (idx === -1) return [...prev, { menuItem: item, quantity, notes: itemNotes }];
      const copy = [...prev];
      const current = { ...copy[idx] };
      current.quantity += quantity;
      if (itemNotes && !current.notes) current.notes = itemNotes;
      copy[idx] = current;
      return copy;
    });
  }

  function setQty(id: number, qty: number) {
    setCart((prev) =>
      qty <= 0
        ? prev.filter((it) => it.menuItem.id !== id)
        : prev.map((it) => (it.menuItem.id === id ? { ...it, quantity: qty } : it))
    );
  }

  function setItemNotes(id: number, value: string) {
    setCart((prev) => prev.map((it) => (it.menuItem.id === id ? { ...it, notes: value } : it)));
  }

  function openItemNote(item: MenuItemDTO) {
    const existing = findInCart(item.id);
    setNoteDraft(existing?.notes ?? "");
    setNoteOpenId(item.id);
  }

  const stopQrScan = useCallback(async () => {
    const activeScan = scanSessionRef.current;
    scanSessionRef.current = null;
    if (activeScan) {
      await activeScan.stop();
    } else {
      forceCleanupQrScanner();
      setScanningQr(false);
    }
  }, []);

  function applySuggestedTable(rawSuggested: string | null | undefined): boolean {
    const suggested = (rawSuggested ?? "").trim();
    if (!suggested) {
      setSelectedTable(null);
      setTableHint(null);
      return false;
    }
    const match = findMatchingFreeTable(suggested, tables);
    if (match) {
      const tableLabel = /^mesa\s+/i.test(match.name.trim())
        ? match.name.trim()
        : `Mesa ${match.name.trim()}`;
      setSelectedTable(match.id);
      setTableHint(`${tableLabel} preseleccionada (indicada por el cliente)`);
      return true;
    }
    setSelectedTable(null);
    setTableHint(`El cliente indicó: ${suggested}. Elige una mesa disponible.`);
    return false;
  }

  function applyScannedOrderQr(payload: CustomerOrderQrPayload, fromDuplicateConfirm = false) {
    if (scannedQrRefs.includes(payload.r)) {
      notify({ type: "info", message: "Este QR ya fue escaneado en este pedido." });
      return;
    }

    if (!fromDuplicateConfirm) {
      const recent = findRecentlySentQrRef(payload.r);
      if (recent) {
        setDuplicateQrPrompt({ payload, orderNumber: recent.orderNumber });
        return;
      }
    }

    const { matched, unavailableCount } = resolveOrderQrItems(payload, menu);
    if (matched.length === 0) {
      const msg = "Ninguno de los productos de este QR está disponible en el menú actual.";
      setError(msg);
      notify({ type: "error", message: msg });
      return;
    }

    if (fromDuplicateConfirm) {
      setAllowDuplicateQr(true);
    }

    setCart((prev) => {
      const nextCart = [...prev];
      for (const incoming of matched) {
        const idx = nextCart.findIndex((it) => it.menuItem.id === incoming.menuItem.id);
        if (idx === -1) {
          nextCart.push({ ...incoming });
        } else {
          const current = nextCart[idx];
          nextCart[idx] = {
            ...current,
            quantity: current.quantity + incoming.quantity,
            notes: combineNotes(current.notes, incoming.notes),
          };
        }
      }
      return nextCart;
    });

    if (payload.n) {
      setNotes((prev) => combineNotes(prev, payload.n ?? ""));
    }

    setScannedQrRefs((prev) => (prev.includes(payload.r) ? prev : [...prev, payload.r]));
    setError("");

    if (unavailableCount > 0) {
      setQrWarning(
        `${unavailableCount} producto(s) del QR ya no están disponibles en el menú actual. Confirma reemplazo con el comensal.`
      );
    }

    const targetType = payload.ot ?? ORDER_CONST.ONSITE;
    if (step === 0 || !changedType) {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
        setSentText(null);
        setCreatedOrderNumber(null);
      }
      const matchedType = types.find((t) => t.paramType === targetType);
      if (matchedType) {
        setChangedType(matchedType);
        if (targetType === ORDER_CONST.CARRY) {
          const cleanName = (payload.cn ?? "").trim();
          setSelectedTable(null);
          setTableHint(null);
          setDelivery({ name: cleanName, address: "", phone: "" });
          setStep(cleanName ? 2 : 1);
        } else {
          setDelivery({ name: "", address: "", phone: "" });
          setStep(applySuggestedTable(payload.tb) ? 2 : 1);
        }
      } else {
        if (!changedType && types[0]) {
          setChangedType(types[0]);
        }
        setTableHint(null);
        setStep(2);
      }
    }

    const addedUnits = matched.reduce((sum, it) => sum + it.quantity, 0);
    notify({
      type: "success",
      message: `${addedUnits} producto(s) cargado(s) desde el QR.`,
    });
  }

  async function handleScanOrderQr(): Promise<void> {
    if (scanningQr || sending) return;
    setError("");
    setScanningQr(true);
    const scanSession = await startQrScan({
      onScan: (raw) => {
        const parsed = parseCustomerOrderQr(raw, connection?.clientId ?? undefined);
        if (!parsed.ok) {
          setError(parsed.error);
          notify({ type: "error", message: parsed.error });
          return;
        }
        applyScannedOrderQr(parsed.payload);
      },
      onError: (msg) => {
        setError(msg);
        notify({ type: "error", message: msg });
      },
      onClosed: () => {
        scanSessionRef.current = null;
        setScanningQr(false);
      },
    });
    scanSessionRef.current = scanSession;
  }

  async function handleLookupCode(): Promise<void> {
    if (codeLoading || sending) return;
    const normalized = codeInput.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) {
      setCodeError("Ingresa un código válido de 6 caracteres (sin O, 0, I, 1 ni L).");
      return;
    }
    if (draftCode === normalized) {
      setCodeError("Este código ya fue cargado en este pedido.");
      return;
    }
    if (!api) {
      setCodeError("Sin conexión al servidor local.");
      return;
    }

    setCodeLoading(true);
    setCodeError("");
    try {
      const draft = await api.lookupWebOrderDraft(normalized);

      if (draft.ref && scannedQrRefs.includes(draft.ref)) {
        setCodeError("Este pedido ya fue cargado por QR.");
        return;
      }

      const menuItems = menu?.menuItems ?? [];
      const byId = new Map<number, MenuItemDTO>();
      for (const item of menuItems) {
        byId.set(item.id, item);
      }

      const matchedById = new Map<number, CartItem>();
      let unavailableCount = 0;

      for (const entry of draft.items ?? []) {
        const posItem = byId.get(entry.menuItemId);
        const qty = Number.isFinite(entry.quantity) ? Math.trunc(entry.quantity) : 0;
        if (!posItem || qty < 1) {
          unavailableCount += 1;
          continue;
        }
        const safeQty = Math.min(qty, ORDER_QR_MAX_QTY);
        const entryNote = (entry.notes ?? "").trim();
        const existing = matchedById.get(posItem.id);
        if (existing) {
          existing.quantity = Math.min(existing.quantity + safeQty, ORDER_QR_MAX_QTY);
          existing.notes = combineNotes(existing.notes, entryNote);
        } else {
          matchedById.set(posItem.id, {
            menuItem: posItem,
            quantity: safeQty,
            notes: entryNote,
          });
        }
      }

      const matched = Array.from(matchedById.values());
      if (matched.length === 0) {
        setCodeError("Ninguno de los productos de este código está disponible en el menú actual.");
        return;
      }

      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
        setSentText(null);
        setCreatedOrderNumber(null);
      }

      const matchedType = types.find((t) => t.paramType === draft.orderType) ?? types[0] ?? null;
      if (matchedType) {
        setChangedType(matchedType);
      }
      setSelectedTable(null);

      const cleanName = (draft.customerName ?? "").trim();
      const cleanPhone = stripColombianDialCode(draft.customerPhone ?? "").slice(0, 12);
      const cleanAddress = (draft.customerAddress ?? "").trim();
      setDelivery({
        name: cleanName,
        phone: draft.orderType === ORDER_CONST.DELIVERY ? cleanPhone : "",
        address: draft.orderType === ORDER_CONST.DELIVERY ? cleanAddress : "",
      });

      setNotes((draft.notes ?? "").trim());
      setCart(matched);
      setDraftCode(draft.code);
      setScannedQrRefs(draft.ref ? [draft.ref] : []);
      setAllowDuplicateQr(false);

      if (unavailableCount > 0) {
        setQrWarning(
          `${unavailableCount} producto(s) del código ya no están disponibles en el menú actual. Confirma con el cliente.`
        );
      } else {
        setQrWarning(null);
      }

      setError("");
      setCodeError("");
      setCodeInput("");
      setCodeSheetOpen(false);

      const hasValidPhone = /^\d{7,}$/.test(cleanPhone);
      if (draft.orderType === ORDER_CONST.ONSITE) {
        setStep(applySuggestedTable(draft.suggestedTable) ? 2 : 1);
      } else if (draft.orderType === ORDER_CONST.DELIVERY) {
        setTableHint(null);
        setStep(cleanName && hasValidPhone && cleanAddress ? 2 : 1);
      } else if (draft.orderType === ORDER_CONST.CARRY) {
        setTableHint(null);
        setStep(cleanName ? 2 : 1);
      } else {
        setTableHint(null);
        setStep(1);
      }

      const loadedUnits = matched.reduce((sum, it) => sum + it.quantity, 0);
      notify({
        type: "success",
        message: `Código ${draft.code} cargado (${loadedUnits} producto(s)).`,
      });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setCodeSheetOpen(false);
        handleAuthError(e);
        return;
      }
      setCodeError(e instanceof ApiError ? e.message : "No se pudo consultar el código.");
    } finally {
      setCodeLoading(false);
    }
  }

  function changeType(t: OrderTypeDTO) {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
      setSentText(null);
      setCreatedOrderNumber(null);
    }
    setChangedType(t);
    setSelectedTable(null);
    setTableHint(null);
    setDelivery({ name: "", address: "", phone: "" });
    setError("");
    if (t.paramType === ORDER_CONST.ONSITE) {
      setStep(1);
    } else {
      setStep(1);
    }
  }

  function validateStep2(): boolean {
    const t = changedType;
    if (!t) return false;
    if (t.paramType === ORDER_CONST.ONSITE) {
      if (selectedTable === null) {
        setError("Selecciona una mesa para el pedido en el local.");
        return false;
      }
    } else if (t.paramType === ORDER_CONST.DELIVERY) {
      if (!delivery.name.trim()) {
        setError("Ingresa el nombre del cliente.");
        return false;
      }
      if (!delivery.address.trim()) {
        setError("Ingresa la dirección de entrega.");
        return false;
      }
      if (!/^\s*\d{7,}\s*$/.test(delivery.phone.replace(/[\s-]/g, ""))) {
        setError("Ingresa un teléfono válido (mínimo 7 dígitos).");
        return false;
      }
    } else if (
      t.paramType === ORDER_CONST.CARRY ||
      t.paramType === ORDER_CONST.COUNTER
    ) {
      if (!delivery.name.trim()) {
        setError("Ingresa el nombre o referencia del cliente.");
        return false;
      }
    }
    setError("");
    return true;
  }

  async function submit(overrideTableId?: number) {
    if (!api || !session || !changedType || cart.length === 0) return;
    const effectiveTableId = overrideTableId ?? selectedTable;
    if (changedType.paramType === ORDER_CONST.ONSITE && effectiveTableId === null) {
      const prevTable = tables.find((tb) => tb.id === selectedTable);
      setTableConflict({
        occupiedName: prevTable?.name || "seleccionada",
        locationId: prevTable?.locationId ?? null,
        locationName: prevTable?.locationName ?? null,
        retrySubmit: true,
      });
      return;
    }
    setSending(true);
    submittingRef.current = true;
    setError("");
    const t = changedType;
    const clientRef = crypto.randomUUID();
    const refsToRecord = [...scannedQrRefs];
    const payload: CreateOrderDTO = {
      customerId: 0,
      orderType: t.id,
      tableId: t.paramType === ORDER_CONST.ONSITE ? (effectiveTableId ?? undefined) : undefined,
      name: delivery.name.trim() || undefined,
      address: t.paramType === ORDER_CONST.DELIVERY ? delivery.address.trim() : undefined,
      phone: delivery.phone.trim() || undefined,
      notes: notes.trim() || undefined,
      userId: session.userId,
      clientRef,
      ...(refsToRecord.length > 0 ? { qrRefs: refsToRecord } : {}),
      ...(refsToRecord.length > 0 && allowDuplicateQr ? { allowDuplicateQr: true } : {}),
      draftCode: draftCode ?? undefined,
      items: cart.map((it) => ({
        menuItemId: it.menuItem.id,
        quantity: it.quantity,
        notes: it.notes.trim() || undefined,
      })),
    };
    const tableObj = tables.find((tb) => tb.id === effectiveTableId);
    const tableName = tableObj?.name;
    const snapshot = {
      typeName: t.name,
      typeColor: t.colorLabel || "#fb7318",
      label:
        t.paramType === ORDER_CONST.ONSITE
          ? tableName
            ? tableName.replace(/^Mesa\s*/i, "").trim()
              ? `Mesa ${tableName.replace(/^Mesa\s*/i, "").trim()}`
              : ""
            : ""
          : delivery.name.trim(),
      itemCount: cart.reduce((s, it) => s + it.quantity, 0),
    };

    const finish = (label: string, orderNumber?: number) => {
      submittingRef.current = false;
      setSending(false);
      setSentText(label);
      stateRef.current.sentText = label;
      stateRef.current.selectedTable = null;
      void recordPopular(cart.map((it) => ({ id: it.menuItem.id, qty: it.quantity }))).catch(
        () => undefined
      );
      if (orderNumber) setCreatedOrderNumber(orderNumber);
      resetAll();
      finishTimerRef.current = window.setTimeout(() => {
        finishTimerRef.current = null;
        setSentText(null);
        setCreatedOrderNumber(null);
        void refreshOrders();
        navigate({ name: "orders" });
      }, 7000);
    };

    try {
      // Chequeo rápido de conectividad antes de intentar crear la orden
      const reachable = await fetch(`${api.base}/info`, {
        method: "HEAD",
        signal: AbortSignal.timeout(3000),
      })
        .then(() => true)
        .catch(() => false);

      if (!reachable) {
        throw new ApiError("No se pudo conectar al servidor. Verifica la IP y la red.", 0);
      }

      const created = await api.createOrder(payload);
      if (refsToRecord.length > 0) {
        recordSentQrRefs(refsToRecord, created.localNumber ?? null);
      }
      finish("Pedido enviado", created.localNumber);
    } catch (e) {
      submittingRef.current = false;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setSending(false);
        handleAuthError(e);
        return;
      }
      if (
        e instanceof ApiError &&
        (e.code === TABLE_OCCUPIED_CODE || (e.status !== 0 && /ocupada/i.test(e.message)))
      ) {
        setSending(false);
        setSelectedTable(null);
        stateRef.current.selectedTable = null;
        try {
          const freshTables = await api.getTables();
          setTables(freshTables);
          void saveCachedTables(freshTables).catch(() => undefined);
        } catch {
          // ignore
        }
        setTableConflict({
          occupiedName: tableObj?.name || String(effectiveTableId ?? ""),
          locationId: tableObj?.locationId ?? null,
          locationName: tableObj?.locationName ?? null,
          retrySubmit: true,
        });
        return;
      }
      if (e instanceof ApiError && e.status === 0) {
        try {
          await addPendingOrder(payload, snapshot, clientRef);
        } catch {
          setError("No se pudo guardar la orden en este dispositivo.");
          setSending(false);
          return;
        }
        if (refsToRecord.length > 0) {
          recordSentQrRefs(refsToRecord, null);
        }
        finish("Guardado para sincronizar");
        return;
      }
      setError(e instanceof ApiError ? e.message : "No se pudo enviar el pedido.");
      setSending(false);
    }
  }

  function next() {
    setError("");
    setNoteOpenId(null);
    if (step === 0) {
      if (!changedType) {
        setError("Selecciona el tipo de pedido.");
        return;
      }
      setStep(1);
    } else if (step === 1) {
      if (!validateStep2()) return;
      if (changedType?.paramType === ORDER_CONST.ONSITE) {
        setStep(2);
      } else {
        setStep(2);
      }
    } else if (step === 2) {
      if (cart.length === 0) {
        setError("Agrega al menos un producto.");
        return;
      }
      setStep(3);
    } else if (step === 3) {
      setStep(4);
    } else if (step === 4) {
      void submit();
    }
  }

  function prev() {
    setError("");
    setNoteOpenId(null);
    if (step === 1) {
      setStep(0);
    } else if (step === 2) {
      setStep(1);
    } else if (step === 3) {
      setStep(2);
    } else if (step === 4) {
      setStep(3);
    }
  }

  function resetAll() {
    setStep(0);
    setChangedType(null);
    setSelectedTable(null);
    setTableHint(null);
    setTableConflict(null);
    setDelivery({ name: "", address: "", phone: "" });
    setCart([]);
    setNotes("");
    setNoteOpenId(null);
    setError("");
    setSearch("");
    setScannedQrRefs([]);
    setQrWarning(null);
    setDuplicateQrPrompt(null);
    setAllowDuplicateQr(false);
    setDraftCode(null);
    setCodeSheetOpen(false);
    setCodeInput("");
    setCodeError("");
    categoryTouchedRef.current = false;
    setActiveCategory(popular.length > 0 ? POPULAR_ID : (categories[0]?.id ?? null));
  }

  useEffect(() => {
    const typeId = changedType?.id ?? null;
    if (typeId !== lastHeaderTypeRef.current || step === 0) {
      lastHeaderTypeRef.current = typeId;
      setHeader({
        title: "Nuevo pedido",
        subtitle: changedType ? (
          <Chip
            color={orderTypeColor(
              changedType.paramType,
              resolvedTheme === "dark",
              changedType.colorLabel
            )}
            size="md"
            onDark
          >
            {changedType.name}
          </Chip>
        ) : (
          "Elige el tipo de pedido"
        ),
      });
    }
    registerBack(() => {
      setShowCancelConfirm(true);
    });
    const hasDraft = changedType !== null || cart.length > 0 || step > 0 || draftCode !== null;
    registerPrimary(
      hasDraft
        ? {
            label: step === 4 ? "Enviar" : "Siguiente",
            icon: step === 4 ? SendIcon : NextIcon,
            disabled: sending,
            action: () => {
              if (step === 4) void submit();
              else next();
            },
            secondary:
              step > 0
                ? {
                    label: "Atrás",
                    icon: ArrowBackIcon,
                    onClick: prev,
                    disabled: sending,
                  }
                : undefined,
          }
        : null
    );
  }, [step, changedType, cart, notes, scannedQrRefs, allowDuplicateQr, draftCode, sending, delivery, selectedTable, setHeader, registerBack, registerPrimary, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Spinner className="w-8 h-8" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col animate-fade bg-canvas">
      {offline && (
        <div
          ref={bannerRef}
          className="fixed left-0 right-0 z-40 bg-[#b45309] text-white text-xs font-semibold px-4 py-1.5 flex items-center gap-2"
          style={{ top: "calc(var(--safe-top-compact, 0px) + var(--topbar-h, 58px))" }}
        >
          <WarningIcon className="w-4 h-4 shrink-0" />
          Catálogo guardado del dispositivo (sin conexión al servidor)
        </div>
      )}

      <header
        ref={stepsHeaderRef}
        className="fixed left-0 right-0 z-30 bg-surface border-b border-divider"
        style={{
          top: "calc(var(--safe-top-compact, 0px) + var(--topbar-h, 58px) + var(--banner-h, 0px))",
        }}
      >
        <div className="app-width flex items-center px-4 pt-2 pb-2">
          {STEPS.map((s, i) => {
            const done = i < step;
            const activeStep = i === step;
            const isNext = i === step + 1;
            const C = s.Icon;
            const canAdvanceNow = (() => {
              if (step === 0) return !!changedType;
              if (step === 1) return true;
              if (step === 2) return cart.length > 0;
              if (step === 3) return true;
              return false;
            })();
            return (
              <Fragment key={s.label}>
                {i > 0 && (
                  <div
                    className={`flex-1 h-[2px] rounded-full mb-4 ${
                      i <= step ? "bg-brand" : "bg-divider"
                    }`}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (done) setStep(i);
                    else if (isNext && canAdvanceNow) next();
                  }}
                  disabled={!done && !activeStep && !isNext}
                  className={`flex flex-col items-center gap-1 shrink-0 transition-colors duration-150 ${
                    activeStep || done || (isNext && canAdvanceNow)
                      ? "text-brand"
                      : "text-ink-muted cursor-not-allowed"
                  }`}
                >
                  <span
                    className={`relative w-8 h-8 rounded-[10px] flex items-center justify-center transition-colors duration-150 ${
                      activeStep ? "bg-brand text-white" : ""
                    }`}
                  >
                    {done ? <CheckCircleIcon className="w-5 h-5" /> : <C className="w-5 h-5" />}
                    {isNext && canAdvanceNow && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-brand" />
                    )}
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      activeStep || (isNext && canAdvanceNow) ? "text-brand" : "text-ink-muted"
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
              </Fragment>
            );
          })}
        </div>
      </header>

      <main
        className="flex-1 min-h-0 overflow-auto pb-28"
        style={{
          paddingTop: `calc(var(--topbar-h, 58px) + var(--steps-h, 58px) + var(--banner-h, 0px) + ${
            offline ? 0 : 8
          }px)`,
        }}
      >
        <div className="app-width">
          {error && (
            <div className="bg-[#b91c1c] text-white text-sm font-semibold px-4 py-3 rounded-[10px] mx-4 mt-4">
              {error}
            </div>
          )}

          {qrWarning && (
            <div className="bg-[#b45309]/15 border border-[#d97706]/40 text-ink text-xs font-semibold px-3.5 py-2.5 rounded-[10px] mx-4 mt-3 flex items-start gap-2.5">
              <WarningIcon className="w-4 h-4 text-[#d97706] shrink-0 mt-0.5" />
              <p className="flex-1 leading-snug">{qrWarning}</p>
              <button
                type="button"
                onClick={() => setQrWarning(null)}
                aria-label="Cerrar aviso"
                className="w-6 h-6 rounded-[6px] text-ink-secondary hover:bg-surface-subtle flex items-center justify-center shrink-0 active:scale-95"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
          )}

          {tableHint && (step === 1 || step === 2) && (
            <div className="bg-info/12 border border-info/35 text-ink text-xs font-semibold px-3.5 py-2.5 rounded-[10px] mx-4 mt-3 flex items-start gap-2.5">
              <InfoIcon className="w-4 h-4 text-info shrink-0 mt-0.5" />
              <p className="flex-1 leading-snug">{tableHint}</p>
              <button
                type="button"
                onClick={() => setTableHint(null)}
                aria-label="Cerrar aviso de mesa"
                className="w-6 h-6 rounded-[6px] text-ink-secondary hover:bg-surface-subtle flex items-center justify-center shrink-0 active:scale-95"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 0 && (
            <section className="animate-fade space-y-3 px-4 pt-4">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleScanOrderQr()}
                  disabled={scanningQr || sending}
                  className="text-left m-card p-3.5 border border-brand/35 transition-all duration-150 active:scale-[0.98]"
                >
                  <div className="flex flex-col gap-2.5">
                    <span className="w-10 h-10 rounded-[10px] m-brand-gradient flex items-center justify-center shrink-0 shadow-xs">
                      <QrCodeScannerIcon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm text-ink leading-tight">
                        Escanear pedido QR
                      </p>
                      <p className="text-[11px] text-ink-secondary mt-0.5 leading-snug">
                        {capabilities.kitchenKdsEnabled
                          ? "Carta virtual del comensal"
                          : "Carta virtual del cliente"}
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCodeError("");
                    setCodeSheetOpen(true);
                  }}
                  disabled={scanningQr || sending}
                  className="text-left m-card p-3.5 border border-brand/25 transition-all duration-150 active:scale-[0.98]"
                >
                  <div className="flex flex-col gap-2.5">
                    <span className="w-10 h-10 rounded-[10px] bg-brand/12 text-brand flex items-center justify-center shrink-0">
                      <HashIcon className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm text-ink leading-tight">
                        Ingresar código
                      </p>
                      <p className="text-[11px] text-ink-secondary mt-0.5 leading-snug">
                        Pedido web o WhatsApp
                      </p>
                    </div>
                  </div>
                </button>
              </div>

              <h2 className="text-lg font-extrabold text-ink pt-1">Tipo de pedido</h2>
              {types.map((t) => {
                const selected = changedType?.id === t.id;
                const badgeBg = orderTypeColor(
                  t.paramType,
                  resolvedTheme === "dark",
                  t.colorLabel
                );
                const bType = String(connection?.businessType ?? "").toUpperCase();
                const isBarLike = bType === "BAR" || bType === "GASTROBAR";
                const displayName =
                  t.paramType === ORDER_CONST.COUNTER && isBarLike
                    ? "Mostrador / Barra"
                    : t.name;
                const displayDesc =
                  t.paramType === ORDER_CONST.ONSITE
                    ? isBarLike
                      ? "Consumo en mesa o zona del establecimiento."
                      : "Consumo en mesa dentro del establecimiento."
                    : t.paramType === ORDER_CONST.COUNTER
                      ? isBarLike
                        ? "Cuenta abierta en barra o mostrador sin mesa."
                        : "Cuenta abierta en mostrador sin mesa."
                      : t.description;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => changeType(t)}
                    className={`w-full text-left m-card p-4 transition-all duration-150 active:scale-[0.99] ${
                      selected ? "ring-2 ring-brand" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className="w-11 h-11 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: badgeBg, color: contrastInk(badgeBg) }}
                      >
                        <OrderTypeIcon type={t.paramType} className="w-5 h-5" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-extrabold text-ink">{displayName}</p>
                        {displayDesc && (
                          <p className="text-xs text-ink-secondary mt-0.5">{displayDesc}</p>
                        )}
                      </div>
                      {selected && <CheckCircleIcon className="w-6 h-6 text-brand shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </section>
          )}

          {step === 1 && changedType && (
            <section className="animate-fade space-y-4 px-4 pt-3">
              <h2 className="text-lg font-extrabold text-ink">Datos del pedido</h2>
              {changedType.paramType === ORDER_CONST.ONSITE && (
                <StepOnsite
                  tables={tables}
                  selected={selectedTable}
                  onSelect={(id) => {
                    setSelectedTable(id);
                    setTableHint(null);
                    setError("");
                    setStep(2);
                  }}
                />
              )}
              {(changedType.paramType === ORDER_CONST.DELIVERY ||
                changedType.paramType === ORDER_CONST.CARRY ||
                changedType.paramType === ORDER_CONST.COUNTER) && (
                <div className="m-card p-4 space-y-3.5">
                  <Input
                    label={
                      changedType.paramType === ORDER_CONST.COUNTER
                        ? "Nombre o referencia del cliente"
                        : "Nombre del cliente"
                    }
                    placeholder={
                      changedType.paramType === ORDER_CONST.COUNTER
                        ? "Ej. Carlos - Barra, Cliente #1..."
                        : undefined
                    }
                    icon={<PersonIcon className="w-5 h-5" />}
                    value={delivery.name}
                    onChange={(e) => setDelivery({ ...delivery, name: e.target.value })}
                    ref={nameInputRef}
                  />
                  {changedType.paramType === ORDER_CONST.DELIVERY && (
                    <>
                      <Input
                        label="Dirección de entrega"
                        icon={<LocationIcon className="w-5 h-5" />}
                        value={delivery.address}
                        onChange={(e) => setDelivery({ ...delivery, address: e.target.value })}
                      />
                      <Input
                        label="Teléfono"
                        icon={<PhoneIcon className="w-5 h-5" />}
                        value={delivery.phone}
                        inputMode="numeric"
                        placeholder="3112345678"
                        onChange={(e) =>
                          setDelivery({
                            ...delivery,
                            phone: stripColombianDialCode(e.target.value).slice(0, 12),
                          })
                        }
                      />
                    </>
                  )}
                </div>
              )}
            </section>
          )}

          {step === 2 && (
            <section className="animate-fade space-y-3.5 px-4 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-lg font-extrabold text-ink">Productos</h2>
                  {draftCode && (
                    <span className="inline-flex items-center rounded-[8px] bg-brand/12 border border-brand/25 px-2 py-0.5 text-[11px] font-extrabold font-mono tracking-wider text-brand shrink-0">
                      Código {draftCode}
                    </span>
                  )}
                </div>
                {cart.length > 0 && (
                  <span className="text-sm font-black text-brand tabular-nums shrink-0">
                    {formatMoney(cartTotal)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-muted pointer-events-none" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar producto..."
                    className="w-full min-h-[44px] rounded-[10px] border-[1.5px] border-divider bg-surface-subtle pl-11 pr-10 py-2.5 text-sm text-ink placeholder:text-ink-muted transition-colors duration-150 focus:outline-none focus:ring-0 focus:border-brand focus:bg-surface"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[8px] bg-surface text-ink-secondary flex items-center justify-center active:scale-95"
                    >
                      <CloseIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleScanOrderQr()}
                  disabled={scanningQr || sending}
                  aria-label="Escanear QR de pedido"
                  className="shrink-0 min-h-[44px] px-3 rounded-[10px] border-[1.5px] border-brand/40 bg-surface text-brand text-xs font-extrabold inline-flex items-center gap-1.5 active:scale-95 transition-transform duration-150"
                >
                  <QrCodeScannerIcon className="w-4 h-4 shrink-0" />
                  <span>Escanear QR</span>
                </button>
              </div>

              {categories.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
                  {popular.length > 0 && search.trim() === "" && (
                    <button
                      type="button"
                      onClick={() => {
                        categoryTouchedRef.current = true;
                        setActiveCategory(POPULAR_ID);
                        setSearch("");
                      }}
                      className={`shrink-0 px-3.5 min-h-[38px] rounded-[10px] text-xs font-bold transition-colors duration-150 ${
                        activeCategory === POPULAR_ID
                          ? "m-brand-gradient shadow-xs"
                          : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
                      }`}
                    >
                      Populares
                    </button>
                  )}
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        categoryTouchedRef.current = true;
                        setActiveCategory(cat.id);
                        setSearch("");
                      }}
                      className={`shrink-0 px-3.5 min-h-[38px] rounded-[10px] text-xs font-bold transition-colors duration-150 ${
                        activeCategory === cat.id
                          ? "m-brand-gradient shadow-xs"
                          : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
                      }`}
                    >
                      {categoryLabel(cat)}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <CatalogViewToolbar
                  layout={viewLayout}
                  columns={cardsColumns}
                  columnOptions={columnOptions}
                  onChangeLayout={setViewLayout}
                  onChangeColumns={setCardsColumns}
                />
                <span className="text-[11px] font-semibold text-ink-muted tabular-nums shrink-0">
                  {visibleItems.length} {visibleItems.length === 1 ? "producto" : "productos"}
                </span>
              </div>

              {visibleItems.length === 0 ? (
                <p className="text-sm text-ink-secondary py-10 text-center">
                  {search.trim()
                    ? `Sin resultados para "${search.trim()}".`
                    : "No hay productos en esta categoría."}
                </p>
              ) : viewLayout === "list" ? (
                <div className="grid gap-2.5 tab:grid-cols-2 wide:grid-cols-3">
                  {visibleItems.map((item) => {
                    const inCart = findInCart(item.id);
                    const img = imageCandidates(api?.base ?? "", item.product);
                    return (
                      <div key={item.id} className="m-card p-3">
                        <div className="flex gap-3">
                          <button
                            type="button"
                            onClick={() => setDetailItem(item)}
                            className="shrink-0 self-start"
                          >
                            <ProductThumb
                              src={img}
                              alt={item.product.name}
                              className="w-14 h-14 rounded-[10px] object-cover"
                            />
                          </button>

                          <div className="flex-1 min-w-0 flex flex-col gap-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-ink leading-snug text-sm">
                                  {item.product.name}
                                </p>
                                {item.product.description && (
                                  <p className="text-xs text-ink-muted leading-snug mt-0.5 line-clamp-2">
                                    {item.product.description}
                                  </p>
                                )}
                              </div>

                              {inCart ? (
                                <div className="flex items-center gap-1 bg-surface-subtle rounded-[10px] p-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setQty(item.id, inCart.quantity - 1)}
                                    aria-label="Restar unidad"
                                    className="w-9 h-9 rounded-[8px] bg-surface flex items-center justify-center text-ink active:scale-95"
                                  >
                                    <MinusIcon className="w-4 h-4" />
                                  </button>
                                  <span className="w-6 text-center text-sm font-extrabold text-ink tabular-nums">
                                    {inCart.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setQty(item.id, inCart.quantity + 1)}
                                    aria-label="Sumar unidad"
                                    className="w-9 h-9 rounded-[8px] m-brand-gradient flex items-center justify-center active:scale-95"
                                  >
                                    <AddIcon className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => addItem(item, 1, "")}
                                  className="shrink-0 w-10 h-10 rounded-[10px] m-brand-gradient flex items-center justify-center active:scale-95 transition-transform duration-150 shadow-xs"
                                  aria-label="Agregar"
                                >
                                  <AddIcon className="w-5 h-5" />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 shrink-0">
                                {item.product.description && (
                                  <button
                                    type="button"
                                    aria-label="Ver detalle del producto"
                                    onClick={() => setDetailItem(item)}
                                    className="w-8 h-8 rounded-[8px] bg-surface-subtle text-ink-secondary flex items-center justify-center active:scale-95"
                                  >
                                    <InfoIcon className="w-4 h-4" />
                                  </button>
                                )}
                                <span className="text-sm font-black text-ink tabular-nums">
                                  {formatMoney(item.price)}
                                </span>
                              </div>

                              {inCart && (
                                <button
                                  type="button"
                                  onClick={() => openItemNote(item)}
                                  className={`inline-flex items-center gap-1.5 rounded-[8px] min-h-[32px] px-2.5 py-1 text-xs font-bold transition-colors duration-150 shrink-0 active:scale-95 ${
                                    inCart.notes
                                      ? "m-brand-gradient"
                                      : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
                                  }`}
                                >
                                  <NotesIcon className="w-3.5 h-3.5 shrink-0" />
                                  {inCart.notes ? "Editar nota" : "Nota"}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={
                    cardsColumns === 4
                      ? "grid grid-cols-4 gap-2"
                      : cardsColumns === 3
                        ? "grid grid-cols-3 gap-2"
                        : "grid grid-cols-2 gap-2.5"
                  }
                >
                  {visibleItems.map((item) => {
                    const inCart = findInCart(item.id);
                    const img = imageCandidates(api?.base ?? "", item.product);
                    const isCompact = cardsColumns >= 3;
                    const hasNote = Boolean(inCart?.notes?.trim());
                    return (
                      <div
                        key={item.id}
                        onClick={() => setDetailItem(item)}
                        className={`m-card overflow-hidden flex flex-col cursor-pointer transition-all duration-150 ${
                          inCart ? "ring-2 ring-brand/55" : ""
                        }`}
                      >
                        <div className="relative w-full aspect-[4/3] bg-surface-subtle overflow-hidden">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailItem(item);
                            }}
                            aria-label={`Ver detalle de ${item.product.name}`}
                            className="absolute inset-0 w-full h-full flex items-center justify-center active:opacity-90 cursor-pointer"
                          >
                            <RestaurantIcon className="w-7 h-7 text-ink-muted/45" />
                            {img.length > 0 && (
                              <ProductImage
                                srcs={img}
                                alt={item.product.name}
                                className="absolute inset-0 w-full h-full object-cover"
                              />
                            )}
                          </button>

                          {inCart && (
                            <span className="absolute top-1.5 left-1.5 z-10 pointer-events-none px-1.5 py-0.5 rounded-[7px] m-brand-gradient text-[11px] font-black tabular-nums shadow-xs">
                              ×{inCart.quantity}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openItemNote(item);
                            }}
                            aria-label={hasNote ? `Editar nota de ${item.product.name}` : `Agregar nota a ${item.product.name}`}
                            className={`absolute top-1.5 right-1.5 z-10 inline-flex items-center justify-center rounded-[8px] font-bold transition-all duration-150 active:scale-95 ${
                              isCompact ? "w-7 h-7" : "h-7 px-2 gap-1 text-[11px]"
                            } ${
                              hasNote
                                ? "bg-[#d97706] text-white shadow-sm"
                                : "bg-surface/85 text-ink backdrop-blur-sm border border-divider/60 shadow-xs"
                            }`}
                          >
                            <NotesIcon className="w-3.5 h-3.5 shrink-0" />
                            {!isCompact && <span>Nota</span>}
                          </button>

                          <span
                            aria-hidden="true"
                            className={`absolute bottom-1.5 left-1.5 z-10 pointer-events-none inline-flex items-center justify-center gap-1 bg-black/65 text-white backdrop-blur-sm text-[11px] font-bold rounded-lg shadow-xs ${
                              isCompact ? "p-1" : "px-2 py-0.5"
                            }`}
                          >
                            <InfoIcon className="w-3.5 h-3.5 shrink-0" />
                            {!isCompact && <span>Info</span>}
                          </span>
                        </div>

                        <div
                          className={`flex-1 flex flex-col ${
                            isCompact ? "p-2 gap-1.5" : "p-2.5 gap-2"
                          }`}
                        >
                          <p
                            className={`font-bold text-ink leading-tight line-clamp-2 ${
                              isCompact ? "text-xs" : "text-[13px]"
                            }`}
                          >
                            {item.product.name}
                          </p>

                          <div className="mt-auto space-y-1.5">
                            <p
                              className={`font-black text-ink tabular-nums truncate ${
                                isCompact ? "text-xs" : "text-sm"
                              }`}
                            >
                              {formatMoney(item.price)}
                            </p>

                            {inCart ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center justify-between bg-surface-subtle rounded-[9px] p-0.5"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQty(item.id, inCart.quantity - 1);
                                  }}
                                  aria-label="Restar unidad"
                                  className={`${
                                    isCompact ? "h-7 w-7 rounded-[7px]" : "h-8 w-8 rounded-[8px]"
                                  } bg-surface flex items-center justify-center text-ink active:scale-95`}
                                >
                                  <MinusIcon className="w-3.5 h-3.5" />
                                </button>
                                <span
                                  className={`text-center font-extrabold text-ink tabular-nums ${
                                    isCompact ? "text-xs" : "text-sm"
                                  }`}
                                >
                                  {inCart.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setQty(item.id, inCart.quantity + 1);
                                  }}
                                  aria-label="Sumar unidad"
                                  className={`${
                                    isCompact ? "h-7 w-7 rounded-[7px]" : "h-8 w-8 rounded-[8px]"
                                  } m-brand-gradient flex items-center justify-center active:scale-95`}
                                >
                                  <AddIcon className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addItem(item, 1, "");
                                }}
                                aria-label={`Agregar ${item.product.name}`}
                                className={`w-full ${
                                  isCompact
                                    ? "h-7 rounded-[7px] text-[11px] gap-0.5"
                                    : "h-8 rounded-[9px] text-xs gap-1"
                                } m-brand-gradient font-extrabold inline-flex items-center justify-center active:scale-95 transition-transform duration-150 shadow-xs`}
                              >
                                <AddIcon className="w-3.5 h-3.5 shrink-0" />
                                <span>Agregar</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {step === 3 && (
            <section className="animate-fade space-y-4 px-4 pt-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-ink">Confirmar pedido</h2>
                {draftCode && (
                  <span className="inline-flex items-center rounded-[8px] bg-brand/12 border border-brand/25 px-2 py-0.5 text-[11px] font-extrabold font-mono tracking-wider text-brand shrink-0">
                    Código {draftCode}
                  </span>
                )}
              </div>

              <div className="m-card-elevated border border-divider p-4">
                <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider">
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{
                      color: orderTypeColor(
                        changedType?.paramType,
                        resolvedTheme === "dark",
                        changedType?.colorLabel
                      ),
                    }}
                  >
                    <OrderTypeIcon
                      type={changedType?.paramType ?? ""}
                      className="w-4 h-4 shrink-0"
                    />
                    <span>{changedType?.name || "Pedido"}</span>
                  </span>
                  <span className="text-ink-muted font-bold">Resumen</span>
                </div>
                <div className="mt-3 pt-3 border-t border-dashed border-divider space-y-2">
                    {changedType?.paramType === ORDER_CONST.ONSITE && selectedTable !== null && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-ink-secondary">Mesa</span>
                        <span className="font-bold text-ink">
                          {tables.find((t) => t.id === selectedTable)?.name}
                        </span>
                      </div>
                    )}
                    {delivery.name && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-ink-secondary">Cliente</span>
                        <span className="font-bold text-ink">{delivery.name}</span>
                      </div>
                    )}
                    {delivery.address && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-ink-secondary shrink-0">Dirección</span>
                        <span className="text-sm text-ink text-right">{delivery.address}</span>
                      </div>
                    )}
                    {delivery.phone && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-ink-secondary">Teléfono</span>
                        <span className="text-sm font-semibold text-ink tabular-nums">
                          {delivery.phone}
                        </span>
                      </div>
                    )}
                  </div>
              </div>

              <div className="m-card p-4">
                <h3 className="font-extrabold text-ink mb-1">Productos</h3>
                <p className="text-xs text-ink-secondary mb-3">
                  Toca la nota de cada producto para editarla.
                </p>
                <div className="divide-y divide-divider">
                  {cart.map((it) => (
                    <div key={it.menuItem.id} className="py-3 flex items-center gap-3">
                      <ProductThumb
                        src={imageCandidates(api?.base ?? "", it.menuItem.product)}
                        alt={it.menuItem.product.name}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-ink leading-snug">
                          {it.menuItem.product.name}
                        </p>
                        <p className="text-sm font-bold text-ink-secondary tabular-nums mt-0.5">
                          {formatMoney(Number(it.menuItem.price) * it.quantity)}
                        </p>
                        {it.notes && (
                          <p className="text-xs text-ink-secondary mt-1 line-clamp-2">
                            Nota: {it.notes}
                          </p>
                        )}
                        <div className="mt-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setNoteDraft(it.notes);
                              setNoteOpenId(it.menuItem.id);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-[8px] min-h-[32px] px-2.5 py-1 text-xs font-bold transition-colors duration-150 active:scale-95 ${
                              it.notes
                                ? "m-brand-gradient"
                                : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
                            }`}
                          >
                            <NotesIcon className="w-3.5 h-3.5 shrink-0" />
                            {it.notes ? "Editar nota" : "Agregar nota"}
                          </button>
                        </div>
                      </div>
                      <span className="font-black text-ink tabular-nums shrink-0">
                        x{it.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(it)}
                        aria-label={`Eliminar ${it.menuItem.product.name}`}
                        className="w-9 h-9 rounded-[10px] bg-surface-subtle text-err hover:bg-[#b91c1c] hover:text-white flex items-center justify-center shrink-0 active:scale-95 transition-colors duration-150"
                      >
                        <DeleteIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="mt-4 pt-3 border-t border-dashed border-divider">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink-secondary">
                        Nota de la orden (opcional)
                      </p>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {notes.trim()
                          ? notes
                          : "Aplica a toda la orden, no a un producto en particular."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNoteDraft(notes);
                        setNoteOpenId("order");
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] min-h-[38px] px-3 text-xs font-bold shrink-0 active:scale-95 transition-colors duration-150 ${
                        notes.trim()
                          ? "m-brand-gradient"
                          : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
                      }`}
                    >
                      <NotesIcon className="w-4 h-4 shrink-0" />
                      {notes.trim() ? "Editar" : "Agregar"}
                    </button>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-divider flex items-center justify-between">
                  <span className="font-extrabold text-ink">Total</span>
                  <span className="text-xl font-black text-brand tabular-nums">
                    {formatMoney(cartTotal)}
                  </span>
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="animate-fade space-y-4 px-4 pt-3 pb-20">
              <div className="min-h-[55vh] flex flex-col items-center justify-center text-center">
                <div className="m-card p-6 w-full max-w-sm space-y-3">
                  <h2 className="text-xl font-black text-ink">
                    {capabilities.kitchenKdsEnabled
                      ? "¿Enviar comanda a cocina?"
                      : "¿Confirmar pedido?"}
                  </h2>
                  <p className="text-sm text-ink-secondary tabular-nums">
                    {cart.reduce((s, it) => s + it.quantity, 0)} producto(s) ·{" "}
                    <span className="font-extrabold text-ink">{formatMoney(cartTotal)}</span>
                  </p>
                  <Button
                    full
                    size="lg"
                    variant="primary"
                    className="mt-4"
                    onClick={next}
                    disabled={sending}
                  >
                    {sending ? (
                      <Spinner onDark />
                    ) : (
                      <>
                        <SendIcon className="w-5 h-5" />
                        {capabilities.kitchenKdsEnabled
                          ? "Sí, enviar comanda"
                          : "Sí, confirmar pedido"}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </section>
          )}

          {detailItem && (
            <Sheet open onClose={() => setDetailItem(null)}>
              {imageCandidates(api?.base ?? "", detailItem.product).length > 0 && (
                <ProductImage
                  srcs={imageCandidates(api?.base ?? "", detailItem.product)}
                  alt={detailItem.product.name}
                  className="w-full aspect-[4/3] object-cover rounded-[12px] bg-surface-subtle"
                />
              )}
              <div className="flex items-start justify-between gap-3 mt-4">
                <p className="font-extrabold text-ink leading-snug">{detailItem.product.name}</p>
                <p className="text-base font-black text-brand tabular-nums shrink-0">
                  {formatMoney(detailItem.price)}
                </p>
              </div>
              {detailItem.product.description && (
                <p className="mt-3 text-sm text-ink-secondary leading-relaxed">
                  {detailItem.product.description}
                </p>
              )}
              {!detailItem.product.description &&
                !detailItem.product.imagePath &&
                !detailItem.product.urlImage && (
                  <p className="mt-3 text-sm text-ink-muted">
                    Este producto no tiene detalle registrado.
                  </p>
                )}
              <Button full variant="secondary" className="mt-6" onClick={() => setDetailItem(null)}>
                Cerrar
              </Button>
            </Sheet>
          )}

          {sentText && (
            <Sheet
              open={!!sentText}
              onClose={() => {
                setSentText(null);
                setCreatedOrderNumber(null);
                navigate({ name: "orders" });
              }}
            >
              <div className="flex flex-col items-center justify-center text-center py-4">
                <div className="w-20 h-20 rounded-2xl bg-[#047857] flex items-center justify-center text-white animate-slide-up">
                  <CheckCircleIcon className="w-10 h-10" />
                </div>
                <p className="mt-5 text-xl font-black text-ink">{sentText}</p>
                {createdOrderNumber && (
                  <p className="mt-1.5 text-base font-bold text-ink-secondary tabular-nums">
                    Orden #{createdOrderNumber} creada
                  </p>
                )}
                {sentText !== "Pedido enviado" && (
                  <p className="mt-2 text-sm text-ink-secondary">
                    Se enviará automáticamente cuando el servidor esté disponible.
                  </p>
                )}
                <Button
                  full
                  size="lg"
                  variant="primary"
                  className="mt-6 max-w-xs"
                  onClick={() => {
                    setSentText(null);
                    setCreatedOrderNumber(null);
                    navigate({ name: "orders" });
                  }}
                >
                  Aceptar
                </Button>
              </div>
            </Sheet>
          )}
        </div>
      </main>

      {noteOpenId !== null && (() => {
        const isOrderNote = noteOpenId === "order";
        const targetItem = isOrderNote ? null : findInCart(noteOpenId);
        const targetMenuItem =
          targetItem?.menuItem ??
          (typeof noteOpenId === "number"
            ? (menu?.menuItems.find((m) => m.id === noteOpenId) ?? null)
            : null);
        const title = isOrderNote
          ? "Nota general de la orden"
          : targetMenuItem?.product.name || "Nota del producto";
        const placeholder = isOrderNote
          ? "Ej: enviar todo junto, pagar en sitio, alergias..."
          : "Ej: sin cebolla, término medio, salsa aparte...";
        const hasSaved = isOrderNote ? Boolean(notes.trim()) : Boolean(targetItem?.notes.trim());
        const saveNote = () => {
          const clean = noteDraft.trim();
          if (isOrderNote) {
            setNotes(clean);
          } else if (typeof noteOpenId === "number") {
            if (targetItem) {
              setItemNotes(noteOpenId, clean);
            } else if (clean && targetMenuItem) {
              addItem(targetMenuItem, 1, clean);
            }
          }
          setNoteOpenId(null);
        };
        const clearNote = () => {
          if (isOrderNote) setNotes("");
          else if (typeof noteOpenId === "number") setItemNotes(noteOpenId, "");
          setNoteDraft("");
          setNoteOpenId(null);
        };
        return (
          <Sheet open keyboardAware onClose={() => setNoteOpenId(null)}>
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                    {isOrderNote
                      ? "Nota de la orden"
                      : capabilities.kitchenKdsEnabled
                        ? "Nota para cocina"
                        : "Nota del producto"}
                  </p>
                  <p className="text-lg font-extrabold text-ink leading-snug mt-0.5">{title}</p>
                </div>
                {hasSaved && (
                  <button
                    type="button"
                    onClick={clearNote}
                    aria-label="Eliminar nota"
                    title="Eliminar nota"
                    className="w-9 h-9 shrink-0 rounded-[10px] bg-surface-subtle text-err hover:bg-[#b91c1c] hover:text-white flex items-center justify-center active:scale-95 transition-colors duration-150"
                  >
                    <DeleteIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
              <TextArea
                autoFocus
                rows={3}
                placeholder={placeholder}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="flex gap-2.5">
                <Button variant="secondary" onClick={() => setNoteOpenId(null)}>
                  Cancelar
                </Button>
                <Button full size="lg" variant="primary" onClick={saveNote}>
                  Guardar nota
                </Button>
              </div>
            </div>
          </Sheet>
        );
      })()}

      {deleteTarget && (
        <Sheet open onClose={() => setDeleteTarget(null)}>
          <p className="text-lg font-extrabold text-ink mb-2">¿Eliminar del pedido?</p>
          <div className="flex items-center justify-between gap-3 mb-6">
            <p className="text-sm text-ink-secondary truncate">
              {deleteTarget.menuItem.product.name}
            </p>
            <span className="font-black text-brand tabular-nums shrink-0">
              x{deleteTarget.quantity}
            </span>
          </div>
          <div className="flex gap-3">
            <Button full variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </Button>
            <Button
              full
              variant="danger"
              onClick={() => {
                const wasLast = cart.length <= 1;
                setQty(deleteTarget.menuItem.id, 0);
                setDeleteTarget(null);
                if (wasLast) setStep(2);
              }}
            >
              <DeleteIcon className="w-5 h-5" />
              Eliminar
            </Button>
          </div>
        </Sheet>
      )}

      {showCancelConfirm && (
        <Sheet open={showCancelConfirm} onClose={() => setShowCancelConfirm(false)}>
          <p className="text-lg font-extrabold text-ink mb-2">¿Descartar el pedido actual?</p>
          <p className="text-sm text-ink-secondary mb-6">
            Se perderán los productos y datos ingresados.
          </p>
          <div className="flex gap-3">
            <Button full variant="secondary" onClick={() => setShowCancelConfirm(false)}>
              Seguir editando
            </Button>
            <Button
              full
              variant="danger"
              onClick={() => {
                setShowCancelConfirm(false);
                resetAll();
                navigate({ name: "orders" });
              }}
            >
              <CloseIcon className="w-5 h-5" />
              Descartar
            </Button>
          </div>
        </Sheet>
      )}

      {duplicateQrPrompt && (
        <Sheet open onClose={() => setDuplicateQrPrompt(null)}>
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-[10px] bg-[#b45309]/15 text-[#d97706] flex items-center justify-center shrink-0">
                <WarningIcon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-lg font-extrabold text-ink leading-snug">QR ya enviado</p>
                <p className="text-sm text-ink-secondary mt-1 leading-relaxed">
                  {duplicateQrPrompt.orderNumber !== null
                    ? `Este QR ya fue enviado en la orden #${duplicateQrPrompt.orderNumber}. ¿Seguro que deseas volver a cargarlo?`
                    : "Este QR ya fue enviado en una orden reciente. ¿Seguro que deseas volver a cargarlo?"}
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <Button full variant="secondary" onClick={() => setDuplicateQrPrompt(null)}>
                Cancelar
              </Button>
              <Button
                full
                variant="primary"
                onClick={() => {
                  const pending = duplicateQrPrompt.payload;
                  setDuplicateQrPrompt(null);
                  applyScannedOrderQr(pending, true);
                }}
              >
                Sí, volver a cargar
              </Button>
            </div>
          </div>
        </Sheet>
      )}

      <Sheet
        open={codeSheetOpen}
        keyboardAware
        onClose={() => {
          if (codeLoading) return;
          setCodeSheetOpen(false);
          setCodeError("");
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLookupCode();
          }}
          className="space-y-4"
        >
          <div>
            <p className="text-lg font-extrabold text-ink leading-snug">
              Ingresar código de pedido
            </p>
            <p className="text-xs text-ink-secondary mt-1">
              Digita el código de 6 caracteres enviado por WhatsApp o carta virtual.
            </p>
          </div>

          <input
            type="text"
            autoFocus
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={6}
            placeholder="A7K9M2"
            value={codeInput}
            disabled={codeLoading}
            onChange={(e) => {
              const clean = e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, 6);
              setCodeInput(clean);
              if (codeError) setCodeError("");
            }}
            className="w-full min-h-[52px] rounded-[12px] border-[1.5px] border-divider bg-surface-subtle px-4 py-3 text-ink placeholder:text-ink-muted tracking-widest font-mono text-center text-lg font-extrabold uppercase transition-colors duration-150 focus:outline-none focus:ring-0 focus:border-brand focus:bg-surface"
          />

          {codeError && (
            <p className="text-xs font-semibold text-err bg-[#b91c1c]/10 border border-[#b91c1c]/25 rounded-[10px] px-3 py-2 text-center">
              {codeError}
            </p>
          )}

          <div className="flex gap-2.5">
            <Button
              type="button"
              variant="secondary"
              disabled={codeLoading}
              onClick={() => {
                setCodeSheetOpen(false);
                setCodeError("");
              }}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              full
              size="lg"
              variant="primary"
              disabled={codeLoading || codeInput.trim().length === 0}
            >
              {codeLoading ? <Spinner onDark /> : "Cargar pedido"}
            </Button>
          </div>
        </form>
      </Sheet>

      <QrScannerOverlay open={scanningQr} onCancel={() => void stopQrScan()} />

      {tableConflict && (
        <TableSuggestionSheet
          open
          occupiedTableName={tableConflict.occupiedName}
          preferredLocationId={tableConflict.locationId}
          preferredLocationName={tableConflict.locationName}
          tables={tables}
          busy={sending}
          actionLabel={
            tableConflict.retrySubmit
              ? "Elige otra mesa libre para enviar el pedido de inmediato"
              : "Elige otra mesa libre para continuar con tu pedido"
          }
          onClose={() => {
            if (sending) return;
            setTableConflict(null);
            if (selectedTable === null) setStep(1);
          }}
          onSelectTable={(t) => {
            const shouldSubmit = tableConflict.retrySubmit;
            setSelectedTable(t.id);
            setTableHint(null);
            setTableConflict(null);
            setError("");
            if (shouldSubmit) {
              void submit(t.id);
            }
          }}
        />
      )}
    </div>
  );
}

function StepOnsite({
  tables,
  selected,
  onSelect,
}: {
  tables: TableDTO[];
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const [pendingReserved, setPendingReserved] = useState<TableDTO | null>(null);
  const locations = useMemo(() => {
    const map = new Map<string, { id: number | null; name: string }>();
    for (const t of tables) {
      const key =
        t.locationId !== undefined && t.locationId !== null ? String(t.locationId) : "unassigned";
      const name = t.locationName?.trim() || "Sin ubicación";
      if (!map.has(key)) map.set(key, { id: t.locationId ?? null, name });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.id === null && b.id === null) return 0;
      if (a.id === null) return 1;
      if (b.id === null) return -1;
      return a.id - b.id;
    });
  }, [tables]);

  const [locationFilter, setLocationFilter] = useState<string>("all");

  const filteredTables = useMemo(() => {
    if (locationFilter === "all") return tables;
    const target = locations.find(
      (l) => (l.id === null ? "unassigned" : String(l.id)) === locationFilter
    );
    if (!target) return tables;
    return tables.filter((t) => {
      const tName = t.locationName?.trim() || "Sin ubicación";
      if (t.locationId === target.id)
        return t.locationName?.trim() === target.name || !target.name;
      return (
        target.id === null &&
        (t.locationId === null || t.locationId === undefined) &&
        tName === target.name
      );
    });
  }, [tables, locations, locationFilter]);

  const sortedTables = useMemo(() => {
    return [...filteredTables].sort((a, b) =>
      (a.name || "").localeCompare(b.name || "", "es", { numeric: true })
    );
  }, [filteredTables]);

  useEffect(() => {
    if (locationFilter !== "all" && filteredTables.length === 0) {
      setLocationFilter("all");
    }
  }, [locationFilter, filteredTables.length]);

  return (
    <div>
      {locations.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 mb-3">
          <button
            type="button"
            onClick={() => setLocationFilter("all")}
            className={`shrink-0 px-3 min-h-[36px] rounded-[10px] text-xs font-bold tabular-nums transition-colors duration-150 ${
              locationFilter === "all"
                ? "bg-brand text-white"
                : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
            }`}
          >
            Todas ({tables.length})
          </button>
          {locations.map((l) => {
            const key = l.id === null ? "unassigned" : String(l.id);
            const count = tables.filter((t) => {
              const tName = t.locationName?.trim() || "Sin ubicación";
              return (
                (t.locationId === l.id && t.locationName?.trim() === l.name) ||
                (l.id === null &&
                  (t.locationId === null || t.locationId === undefined) &&
                  tName === l.name)
              );
            }).length;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setLocationFilter(key)}
                className={`shrink-0 px-3 min-h-[36px] rounded-[10px] text-xs font-bold transition-colors duration-150 flex items-center gap-1.5 ${
                  locationFilter === key
                    ? "bg-brand text-white"
                    : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover"
                }`}
              >
                <MapPinIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{l.name}</span>
                <span className="opacity-80 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 tab:grid-cols-3 wide:grid-cols-4 gap-2.5">
        {sortedTables.map((t) => {
          const occupied = t.statusTab === "OCCUPIED";
          const reserved = t.statusTab === "RESERVED";
          const isSel = selected === t.id;
          const label = t.name.replace(/^Mesa\s*/i, "").trim() || t.name;
          const location = t.locationName?.trim() || null;

          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (reserved) setPendingReserved(t);
                else if (!occupied) onSelect(t.id);
              }}
              disabled={occupied}
              className={`relative text-left rounded-[14px] p-3.5 transition-all duration-150 active:scale-[0.98] ${
                occupied
                  ? "bg-surface-subtle border border-divider opacity-75"
                  : isSel
                    ? "m-card border-2 border-brand"
                    : "m-card border border-divider"
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider">
                {occupied ? (
                  <span className="inline-flex items-center gap-1 text-err">
                    <LockIcon className="w-3 h-3 shrink-0" />
                    Ocupada
                  </span>
                ) : reserved ? (
                  <span className="inline-flex items-center gap-1 text-warn">
                    <LockIcon className="w-3 h-3 shrink-0" />
                    Reservada
                  </span>
                ) : (
                  <span className={isSel ? "text-brand" : "text-ok"}>
                    {isSel ? "Seleccionada" : "Libre"}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums font-bold">
                  <ChairIcon className="w-3 h-3 shrink-0" />
                  {t.seats}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 mt-2">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <TableIcon
                    className={`w-5 h-5 shrink-0 ${
                      isSel
                        ? "text-brand"
                        : occupied
                          ? "text-err"
                          : reserved
                            ? "text-warn"
                            : "text-ink"
                    }`}
                  />
                  <span className="text-lg font-black text-ink leading-none truncate tabular-nums">
                    Mesa {label}
                  </span>
                </span>
                {isSel && <CheckCircleIcon className="w-4 h-4 text-brand shrink-0" />}
              </div>

              {location && (
                <span className="flex items-center gap-1 text-[11px] text-ink-muted mt-2 truncate">
                  <MapPinIcon className="w-3 h-3 shrink-0" />
                  {location}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {pendingReserved && (
        <Sheet open onClose={() => setPendingReserved(null)}>
          <p className="text-lg font-extrabold text-ink mb-2">¿Gestionar esta reserva?</p>
          <p className="text-sm text-ink-secondary mb-6">
            La mesa{" "}
            <span className="font-bold text-ink">
              {pendingReserved.name.replace(/^Mesa\s*/i, "").trim() || pendingReserved.name}
            </span>{" "}
            está reservada. Confirma que quieres gestionarla.
          </p>
          <div className="flex gap-3">
            <Button full variant="secondary" onClick={() => setPendingReserved(null)}>
              Cancelar
            </Button>
            <Button
              full
              variant="primary"
              onClick={() => {
                onSelect(pendingReserved.id);
                setPendingReserved(null);
              }}
            >
              Sí, gestionar
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
