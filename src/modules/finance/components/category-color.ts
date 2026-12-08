// Колір категорії (DESIGN.md §2.4, без «інше»): закріплений за id батьківської категорії, а не за
// позицією, — однаковий у формі операції (день 15) і в історії (день 16).
const CATEGORY_COLOR_CLASSES = [
  { dot: "bg-chart-1", soft: "bg-chart-1/15 text-chart-1" },
  { dot: "bg-chart-2", soft: "bg-chart-2/15 text-chart-2" },
  { dot: "bg-chart-3", soft: "bg-chart-3/15 text-chart-3" },
  { dot: "bg-chart-4", soft: "bg-chart-4/15 text-chart-4" },
  { dot: "bg-chart-5", soft: "bg-chart-5/15 text-chart-5" },
  { dot: "bg-chart-6", soft: "bg-chart-6/15 text-chart-6" },
] as const;

function colorIndex(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % 1_000_003;
  }
  return hash % CATEGORY_COLOR_CLASSES.length;
}

/** Клас кольорової крапки категорії (чип форми операції). */
export function categoryDotClass(id: string): string {
  return CATEGORY_COLOR_CLASSES[colorIndex(id)].dot;
}

/** Класи кружка категорії в списку: фон ~15 % кольору й текст цього кольору (DESIGN.md §4). */
export function categoryAvatarClass(id: string): string {
  return CATEGORY_COLOR_CLASSES[colorIndex(id)].soft;
}
