// Категорія — доменні типи й чисті функції без I/O (FIN-5, BR-13, BR-15, PRODUCT Q8, Q13;
// TECHNICAL_PLAN §7.1). Дерево двох рівнів і варіанти для вибору будуються тут, а не в UI,
// щоб правило «архівна не пропонується» було одне для всіх форм (дні 11, 15+).

/** Типи категорії в порядку показу. Збігаються з enum `CategoryKind` у schema.prisma. */
export const CATEGORY_KINDS = ["expense", "income"] as const;

export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** Підпис типу в однині — сегмент форми. */
export const CATEGORY_KIND_LABELS: Readonly<Record<CategoryKind, string>> = {
  expense: "Витрата",
  income: "Дохід",
};

/** Підпис типу в множині — вкладки екрана. */
export const CATEGORY_KIND_PLURAL_LABELS: Readonly<Record<CategoryKind, string>> = {
  expense: "Витрати",
  income: "Доходи",
};

/** Найбільша довжина назви категорії (CHECK `Category_name_check`). */
export const CATEGORY_NAME_MAX_LENGTH = 100;

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  /** Батьківська категорія верхнього рівня; `null` — сама верхнього рівня. */
  parentId: string | null;
  sortOrder: number;
  /** Час архівування; `null` — активна. Архівна не пропонується для нових записів (BR-15). */
  archivedAt: Date | null;
}

/** Категорія верхнього рівня з підкатегоріями. */
export interface CategoryNode extends Category {
  children: Category[];
}

/** Варіант у виборі категорії (форма підкатегорії, з дня 15 — форма операції). */
export interface CategoryOption {
  id: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  /** Назва батьківської категорії для підкатегорії (група у виборі); `null` — верхній рівень. */
  parentName: string | null;
}

function compareCategories(a: Category, b: Category): number {
  return a.sortOrder - b.sortOrder;
}

/**
 * Дерево двох рівнів: батьківські категорії за `sortOrder`, у кожної — підкатегорії за
 * `sortOrder`. Порядок вводу зберігається для однакових `sortOrder` (сортування стабільне),
 * тож репозиторій задає додаткові ключі. Підкатегорія без батька у вводі (сирота) не губиться —
 * показується як верхній рівень.
 */
export function buildCategoryTree(categories: readonly Category[]): CategoryNode[] {
  const ids = new Set(categories.map((category) => category.id));
  const children = new Map<string, Category[]>();
  const roots: Category[] = [];
  for (const category of categories) {
    if (category.parentId !== null && ids.has(category.parentId)) {
      const list = children.get(category.parentId) ?? [];
      list.push(category);
      children.set(category.parentId, list);
    } else {
      roots.push(category);
    }
  }
  return roots.sort(compareCategories).map((root) => ({
    ...root,
    children: [...(children.get(root.id) ?? [])].sort(compareCategories),
  }));
}

/**
 * Варіанти для вибору категорії типу `kind` (BR-13, BR-15): лише активні; підкатегорія — лише
 * якщо активна й вона, і її батько. Порядок — батько, одразу за ним його підкатегорії.
 * `topLevelOnly` — лише категорії верхнього рівня (вибір батька нової підкатегорії).
 */
export function toCategoryOptions(
  categories: readonly Category[],
  kind: CategoryKind,
  options: { topLevelOnly?: boolean } = {},
): CategoryOption[] {
  const active = categories.filter(
    (category) => category.kind === kind && category.archivedAt === null,
  );
  const result: CategoryOption[] = [];
  for (const node of buildCategoryTree(active)) {
    // Активна підкатегорія архівного батька (у вводі батька немає) — не пропонується.
    if (node.parentId !== null) continue;
    result.push({ id: node.id, name: node.name, kind, parentId: null, parentName: null });
    if (options.topLevelOnly) continue;
    for (const child of node.children) {
      result.push({
        id: child.id,
        name: child.name,
        kind,
        parentId: node.id,
        parentName: node.name,
      });
    }
  }
  return result;
}

/** Батько з підкатегоріями — одна група у виборі категорії. */
export interface CategoryOptionGroup {
  parent: CategoryOption;
  children: CategoryOption[];
}

/**
 * Групує варіанти (у порядку `toCategoryOptions`) за батьком для `<optgroup>`. Підкатегорія,
 * чийого батька немає серед варіантів, не показується — так само, як у `toCategoryOptions`.
 */
export function groupCategoryOptions(options: readonly CategoryOption[]): CategoryOptionGroup[] {
  const groups: CategoryOptionGroup[] = [];
  const byParent = new Map<string, CategoryOptionGroup>();
  for (const option of options) {
    if (option.parentId === null) {
      const group: CategoryOptionGroup = { parent: option, children: [] };
      groups.push(group);
      byParent.set(option.id, group);
    } else {
      byParent.get(option.parentId)?.children.push(option);
    }
  }
  return groups;
}

const PLURAL_RULES = new Intl.PluralRules("uk-UA");

/** «1 підкатегорія», «2 підкатегорії», «5 підкатегорій», «21 підкатегорія». */
export function formatSubcategoryCount(count: number): string {
  const form = PLURAL_RULES.select(count);
  const word = form === "one" ? "підкатегорія" : form === "few" ? "підкатегорії" : "підкатегорій";
  return `${count} ${word}`;
}
