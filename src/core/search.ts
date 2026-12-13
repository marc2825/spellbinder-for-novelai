import { matchKey } from './tags';
import type { Category, LibraryEntry, PromptWorkspace, TagDictionaryEntry, WorkbenchData } from './types';

export type LibrarySort = 'title' | 'updatedAt' | 'usage';
export interface SearchOptions {
  query: string; categoryId?: string; tag?: string; sort?: LibrarySort;
  /** The tag dictionary: a word that is a tag or alias there also finds the other spellings (黒髪 ↔ black hair). */
  dictionary?: readonly TagDictionaryEntry[];
  /** How often each entry is used (libraryUsage), for sort: 'usage'. */
  usage?: ReadonlyMap<string, number>;
}

/** Search form: full/half width, case, `_`/space and katakana/hiragana differences are ignored. */
export const searchKey = (text: string) => matchKey(text);

/** Times each library entry is placed in a workspace or in a saved preset. */
export function libraryUsage(data: Pick<WorkbenchData, 'workspaces' | 'presets'>): Map<string, number> {
  const usage = new Map<string, number>();
  const count = (workspace: PromptWorkspace) => { for (const group of workspace.groups) for (const member of group.members) usage.set(member.entryId, (usage.get(member.entryId) ?? 0) + 1); };
  data.workspaces.forEach(count);
  data.presets.forEach(preset => count(preset.workspaceSnapshot));
  return usage;
}

/** For each search word, the keys that count as a match: the word itself plus, via the dictionary, its tag and all aliases. */
function expand(query: string, dictionary: readonly TagDictionaryEntry[]): string[][] {
  const words = query.normalize('NFKC').split(/\s+/).map(searchKey).filter(Boolean);
  if (!words.length) return [];
  const byKey = new Map<string, string[]>();
  for (const entry of dictionary) {
    const keys = [entry.tag, ...entry.aliases].map(searchKey).filter(Boolean);
    for (const key of keys) byKey.set(key, [...(byKey.get(key) ?? []), ...keys]);
  }
  // A multi-word dictionary tag ("black hair") typed as one query also expands as a whole.
  const whole = searchKey(query);
  if (words.length > 1 && byKey.has(whole)) return [[...new Set([whole, ...byKey.get(whole)!])]];
  return words.map(word => [...new Set([word, ...(byKey.get(word) ?? [])])]);
}

export function searchLibrary(entries: LibraryEntry[], categories: Category[], options: SearchOptions): LibraryEntry[] {
  const terms = expand(options.query, options.dictionary ?? []);
  const categoryNames = new Map(categories.map(category => [category.id, category.name]));
  const usage = options.usage ?? new Map<string, number>();
  return entries.filter(entry => {
    if (options.categoryId && entry.categoryId !== options.categoryId) return false;
    if (options.tag && !entry.tags.includes(options.tag)) return false;
    if (!terms.length) return true;
    const fields = [entry.title, entry.raw, entry.description, ...entry.tags, categoryNames.get(entry.categoryId ?? '') ?? ''].map(searchKey);
    return terms.every(keys => keys.some(key => fields.some(field => field.includes(key))));
  }).sort((a, b) => options.sort === 'updatedAt' ? b.updatedAt.localeCompare(a.updatedAt)
    : options.sort === 'usage' ? (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.title.localeCompare(b.title, 'ja')
    : a.title.localeCompare(b.title, 'ja'));
}
