// Колір категорії (DESIGN.md §2.4): номер у палітрі `--chart-1…6` закріплений за id категорії, а
// не за позицією, — однаковий у формі операції, історії й діаграмах. Без React: ним користуються
// і компоненти finance, і dashboard (через index.ts).

/** Кольорів категорій у палітрі; сьомий (`--chart-7`) — лише для «Інше». */
export const CATEGORY_COLOR_COUNT = 6;

/** Закріплений за категорією номер кольору: 0 … CATEGORY_COLOR_COUNT − 1. */
export function categoryColorIndex(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % 1_000_003;
  }
  return hash % CATEGORY_COLOR_COUNT;
}

/**
 * Номери кольорів для категорій однієї діаграми (у порядку показу). Кожна отримує свій
 * закріплений колір; якщо його вже взяла категорія вище — наступний вільний за порядком палітри,
 * щоб сегменти не зливалися. Повтори можливі лише коли категорій більше, ніж кольорів.
 */
export function assignCategoryColors(ids: readonly string[]): number[] {
  const used = new Set<number>();
  return ids.map((id) => {
    const preferred = categoryColorIndex(id);
    if (used.size >= CATEGORY_COLOR_COUNT) return preferred;
    let index = preferred;
    while (used.has(index)) index = (index + 1) % CATEGORY_COLOR_COUNT;
    used.add(index);
    return index;
  });
}
