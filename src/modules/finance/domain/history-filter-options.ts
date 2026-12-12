// Варіанти вибору у фільтрах історії (roadmap день 20; BR-15, PRODUCT Q16). Історія показує
// операції з архівними рахунками й категоріями, тож і фільтр їх пропонує — після активних.
import type { Account } from "./account";
import { buildCategoryTree, type Category, type CategoryKind } from "./category";

/** Варіант рахунку у фільтрі. */
export interface HistoryAccountOption {
  id: string;
  name: string;
  archived: boolean;
}

/** Варіант категорії у фільтрі; підкатегорія — з назвою батька. */
export interface HistoryCategoryOption {
  id: string;
  name: string;
  kind: CategoryKind;
  /** Назва батька для підкатегорії; `null` — верхній рівень. */
  parentName: string | null;
  /** Архівна сама або її батько. */
  archived: boolean;
}

/** Підпис категорії: підкатегорія — «Батько › Назва» (PRODUCT Q16). */
export function historyCategoryLabel(option: Pick<HistoryCategoryOption, "name" | "parentName">) {
  return option.parentName ? `${option.parentName} › ${option.name}` : option.name;
}

/** Рахунки в порядку вводу: спершу активні, потім архівні. */
export function toHistoryAccountOptions(accounts: readonly Account[]): HistoryAccountOption[] {
  const options = accounts.map((account) => ({
    id: account.id,
    name: account.name,
    archived: account.archivedAt !== null,
  }));
  return [...options.filter((o) => !o.archived), ...options.filter((o) => o.archived)];
}

/**
 * Категорії типу `kind` деревом (батько, за ним його підкатегорії): спершу активні, потім
 * архівні в тому самому порядку. Підкатегорія архівного батька — архівна.
 */
export function toHistoryCategoryOptions(
  categories: readonly Category[],
  kind: CategoryKind,
): HistoryCategoryOption[] {
  const options: HistoryCategoryOption[] = [];
  const ofKind = categories.filter((category) => category.kind === kind);
  for (const node of buildCategoryTree(ofKind)) {
    const nodeArchived = node.archivedAt !== null;
    options.push({ id: node.id, name: node.name, kind, parentName: null, archived: nodeArchived });
    for (const child of node.children) {
      options.push({
        id: child.id,
        name: child.name,
        kind,
        parentName: node.name,
        archived: nodeArchived || child.archivedAt !== null,
      });
    }
  }
  return [...options.filter((o) => !o.archived), ...options.filter((o) => o.archived)];
}
