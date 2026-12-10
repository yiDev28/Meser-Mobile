import { useCallback, useState } from "react";

export type MobileCatalogLayout = "list" | "cards";
export type MobileCatalogColumns = 2 | 3;

export interface CatalogViewPrefs {
  layout: MobileCatalogLayout;
  columns: MobileCatalogColumns;
}

const STORAGE_KEY = "meser_mobile_catalog_view_v1";

const DEFAULT_PREFS: CatalogViewPrefs = {
  layout: "list",
  columns: 2,
};

function readPrefs(): CatalogViewPrefs {
  if (typeof localStorage === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return DEFAULT_PREFS;
    }
    const obj = parsed as Record<string, unknown>;
    const layout: MobileCatalogLayout =
      obj.layout === "cards" || obj.layout === "list" ? obj.layout : DEFAULT_PREFS.layout;
    const columns: MobileCatalogColumns =
      obj.columns === 2 || obj.columns === 3 ? obj.columns : DEFAULT_PREFS.columns;
    return { layout, columns };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePrefs(prefs: CatalogViewPrefs): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de cuota o storage bloqueado
  }
}

export function useCatalogViewPrefs() {
  const [prefs, setPrefs] = useState<CatalogViewPrefs>(readPrefs);

  const setLayout = useCallback((layout: MobileCatalogLayout) => {
    setPrefs((prev) => {
      if (prev.layout === layout) return prev;
      const next: CatalogViewPrefs = { ...prev, layout };
      writePrefs(next);
      return next;
    });
  }, []);

  const setColumns = useCallback((columns: MobileCatalogColumns) => {
    setPrefs((prev) => {
      if (prev.columns === columns) return prev;
      const next: CatalogViewPrefs = { ...prev, columns };
      writePrefs(next);
      return next;
    });
  }, []);

  return {
    layout: prefs.layout,
    columns: prefs.columns,
    setLayout,
    setColumns,
  };
}
