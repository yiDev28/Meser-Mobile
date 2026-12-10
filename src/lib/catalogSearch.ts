import type { MenuItemDTO } from "./types";

/**
 * Normaliza un texto para búsqueda insensible a tildes, mayúsculas y espacios repetidos.
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function scoreMenuItem(item: MenuItemDTO, normalizedQuery: string): number {
  const name = normalizeSearchText(item.product.name);
  if (name.startsWith(normalizedQuery)) return 0;

  const words = name.split(/[\s\-_/(),.]+/);
  if (words.some((w) => w.startsWith(normalizedQuery))) return 1;

  if (name.includes(normalizedQuery)) return 2;

  const category = normalizeSearchText(item.product.productCategory?.name);
  if (category && category.includes(normalizedQuery)) return 3;

  const description = normalizeSearchText(item.product.description);
  if (description && description.includes(normalizedQuery)) return 4;

  return -1;
}

/**
 * Filtra y ordena productos por relevancia (nombre primero -> categoría -> descripción),
 * desempatando alfabéticamente en español.
 */
export function rankAndFilterMenuItems(items: MenuItemDTO[], query: string): MenuItemDTO[] {
  const q = normalizeSearchText(query);
  if (!q) {
    return [...items].sort((a, b) => a.product.name.localeCompare(b.product.name, "es"));
  }

  const scored: Array<{ item: MenuItemDTO; score: number }> = [];
  for (const item of items) {
    const score = scoreMenuItem(item, q);
    if (score >= 0) {
      scored.push({ item, score });
    }
  }

  scored.sort(
    (a, b) => a.score - b.score || a.item.product.name.localeCompare(b.item.product.name, "es")
  );
  return scored.map((entry) => entry.item);
}
