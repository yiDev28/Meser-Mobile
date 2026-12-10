import type { MobileCatalogColumns, MobileCatalogLayout } from "../hooks/useCatalogViewPrefs";
import { ViewGridIcon, ViewListIcon } from "./icons";

interface CatalogViewToolbarProps {
  layout: MobileCatalogLayout;
  columns: MobileCatalogColumns;
  columnOptions: readonly MobileCatalogColumns[];
  onChangeLayout: (layout: MobileCatalogLayout) => void;
  onChangeColumns: (columns: MobileCatalogColumns) => void;
}

export function CatalogViewToolbar({
  layout,
  columns,
  columnOptions,
  onChangeLayout,
  onChangeColumns,
}: CatalogViewToolbarProps) {
  return (
    <div className="flex items-center gap-2">
      <div
        role="group"
        aria-label="Vista del catálogo"
        className="inline-flex items-center p-0.5 rounded-[10px] bg-surface-subtle border border-divider"
      >
        <button
          type="button"
          onClick={() => onChangeLayout("list")}
          aria-pressed={layout === "list"}
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
            layout === "list"
              ? "m-brand-gradient shadow-xs"
              : "text-ink-secondary hover:text-ink"
          }`}
        >
          <ViewListIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Lista</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeLayout("cards")}
          aria-pressed={layout === "cards"}
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[8px] text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
            layout === "cards"
              ? "m-brand-gradient shadow-xs"
              : "text-ink-secondary hover:text-ink"
          }`}
        >
          <ViewGridIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Tarjetas</span>
        </button>
      </div>

      {layout === "cards" && (
        <div
          role="group"
          aria-label="Columnas de tarjetas"
          className="inline-flex items-center p-0.5 rounded-[10px] bg-surface-subtle border border-divider animate-fade"
        >
          {columnOptions.map((col) => {
            const active = columns === col;
            return (
              <button
                key={col}
                type="button"
                onClick={() => onChangeColumns(col)}
                aria-pressed={active}
                aria-label={`${col} columnas`}
                className={`h-8 min-w-[32px] px-2 rounded-[8px] text-xs font-extrabold tabular-nums transition-all duration-150 active:scale-[0.98] ${
                  active
                    ? "bg-surface text-brand shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {col}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
