import { useCallback, useEffect, useState } from "react";

export type MobileCatalogLayout = "list" | "cards";
export type MobileCatalogColumns = 2 | 3 | 4;

export interface CatalogViewPrefs {
  layout: MobileCatalogLayout;
  columns: MobileCatalogColumns;
}

interface StoredCatalogViewPrefs {
  layout?: MobileCatalogLayout;
  columns?: MobileCatalogColumns;
}

const STORAGE_KEY = "meser_mobile_catalog_view_v2";
const TABLET_MIN_WIDTH = 640;
const TABLET_MEDIA_QUERY = `(min-width: ${TABLET_MIN_WIDTH}px)`;

const MOBILE_COLUMN_OPTIONS = [2, 3] as const;
const TABLET_COLUMN_OPTIONS = [2, 3, 4] as const;

function getIsTablet(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(TABLET_MEDIA_QUERY).matches;
}

function readStoredPrefs(): StoredCatalogViewPrefs {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const obj = parsed as Record<string, unknown>;
    const result: StoredCatalogViewPrefs = {};
    if (obj.layout === "cards" || obj.layout === "list") {
      result.layout = obj.layout;
    }
    if (obj.columns === 2 || obj.columns === 3 || obj.columns === 4) {
      result.columns = obj.columns;
    }
    return result;
  } catch {
    return {};
  }
}

function writeStoredPrefs(prefs: StoredCatalogViewPrefs): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de cuota o storage bloqueado
  }
}

export function useCatalogViewPrefs() {
  const [isTablet, setIsTablet] = useState<boolean>(getIsTablet);
  const [stored, setStored] = useState<StoredCatalogViewPrefs>(readStoredPrefs);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia(TABLET_MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setIsTablet(event.matches);
    };
    mediaQuery.addEventListener("change", onChange);
    return () => {
      mediaQuery.removeEventListener("change", onChange);
    };
  }, []);

  const columnOptions: readonly MobileCatalogColumns[] = isTablet
    ? TABLET_COLUMN_OPTIONS
    : MOBILE_COLUMN_OPTIONS;

  const viewLayout: MobileCatalogLayout = stored.layout ?? "cards";
  const preferredColumns: MobileCatalogColumns = stored.columns ?? (isTablet ? 3 : 2);
  const cardsColumns: MobileCatalogColumns = columnOptions.includes(preferredColumns)
    ? preferredColumns
    : columnOptions[columnOptions.length - 1];

  const setViewLayout = useCallback((layout: MobileCatalogLayout) => {
    setStored((prev) => {
      if (prev.layout === layout) return prev;
      const next: StoredCatalogViewPrefs = { ...prev, layout };
      writeStoredPrefs(next);
      return next;
    });
  }, []);

  const setCardsColumns = useCallback((columns: MobileCatalogColumns) => {
    setStored((prev) => {
      if (prev.columns === columns) return prev;
      const next: StoredCatalogViewPrefs = { ...prev, columns };
      writeStoredPrefs(next);
      return next;
    });
  }, []);

  return {
    viewLayout,
    cardsColumns,
    columnOptions,
    isTablet,
    setViewLayout,
    setCardsColumns,
  };
}
