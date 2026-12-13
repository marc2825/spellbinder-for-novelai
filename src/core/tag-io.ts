import { foldKana, matchKey, normalizeTag, TAG_LIMITS, tagTextIssue } from './tags';
import type { LibraryEntry, TagDictionaryEntry } from './types';

/*
 * Tag dictionary as a table (CSV / TSV) and a dictionary-based batch conversion of
 * Japanese words into prompt tags. Pure functions; nothing is sent anywhere and no
 * external word list is bundled — the conversion only knows what the user put into
 * the dictionary and the names of their own library entries.
 *
 * Table format (one entry per row):
 *   tag,aliases,note
 *   black hair,黒髪|くろかみ,任意のメモ
 * - column 1: the tag inserted into the prompt (usually English)
 * - column 2: aliases (Japanese names, abbreviations), separated by | 、 or ;
 * - column 3: note (optional)
 * A first row whose first cell is "tag" / "タグ" is a header.
 */

export const DICTIONARY_FILE_MAX_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 20_000;

/** RFC 4180-style parser for comma or tab separated text (quotes, doubled quotes, CRLF). */
export function parseTable(text: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (quoted) {
      if (char === '"') { if (source[index + 1] === '"') { cell += '"'; index++; } else quoted = false; }
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++;
      row.push(cell); rows.push(row); row = []; cell = '';
      if (rows.length > MAX_ROWS) throw new Error(`行数が${MAX_ROWS}行を超えています`);
    } else cell += char;
  }
  if (quoted) throw new Error('閉じていない引用符（"）があります');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(cells => cells.some(value => value.trim() !== ''));
}

/** Tab separated when the first line has a tab and no comma outside quotes; comma separated otherwise. */
export function detectDelimiter(text: string, fileName = ''): ',' | '\t' {
  if (/\.tsv$/i.test(fileName)) return '\t';
  if (/\.csv$/i.test(fileName)) return ',';
  const first = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  return first.includes('\t') && !first.includes(',') ? '\t' : ',';
}

const quote = (value: string) => /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/** CSV with a header and a BOM (so spreadsheet apps read it as UTF-8). Aliases are joined with "|". */
export function exportDictionaryCsv(entries: readonly TagDictionaryEntry[]): string {
  return '﻿tag,aliases,note\r\n' + entries.map(entry => [entry.tag, entry.aliases.join('|'), entry.note].map(quote).join(',')).join('\r\n') + (entries.length ? '\r\n' : '');
}

export interface ImportRow { line: number; tag: string; aliases: string[]; note: string }
export interface ImportIssue { line: number; text: string; reason: string }
export interface ImportPlan {
  entries: TagDictionaryEntry[];
  added: number;
  /** Existing entries that gained aliases (or a note). */
  merged: number;
  aliasesAdded: number;
  /** Rows or aliases left out, with the reason. */
  issues: ImportIssue[];
}

/** Rows of a dictionary table; the header row (first cell tag / タグ) is skipped. */
export function readDictionaryRows(text: string, fileName = ''): ImportRow[] {
  if (new TextEncoder().encode(text).byteLength > DICTIONARY_FILE_MAX_BYTES) throw new Error(`ファイルが${DICTIONARY_FILE_MAX_BYTES / 1048576}MiBを超えています`);
  const table = parseTable(text, detectDelimiter(text, fileName));
  const header = table[0] && /^(tag|tags|タグ)$/i.test((table[0][0] ?? '').trim()) ? 1 : 0;
  return table.slice(header).map((cells, index) => ({
    line: index + header + 1,
    tag: (cells[0] ?? '').trim(),
    aliases: [...new Set((cells[1] ?? '').split(/[|、;；]/).map(alias => alias.trim()).filter(Boolean))],
    note: (cells[2] ?? '').trim(),
  }));
}

/**
 * Merges rows into the dictionary without overwriting: a row whose tag is already
 * there (表記ゆれ included) adds only its new aliases, and its note only when the
 * entry has none. Anything the dictionary rules would reject is left out and listed.
 */
export function planDictionaryImport(current: readonly TagDictionaryEntry[], rows: readonly ImportRow[], newId: () => string, now: string): ImportPlan {
  const entries = current.map(entry => ({ ...entry, aliases: [...entry.aliases] }));
  const byTag = new Map(entries.map((entry, index) => [normalizeTag(entry.tag), index]));
  const aliasOwner = new Map<string, number>();
  entries.forEach((entry, index) => entry.aliases.forEach(alias => aliasOwner.set(normalizeTag(alias), index)));
  let totalAliases = entries.reduce((sum, entry) => sum + entry.aliases.length, 0);
  const touched = new Set<number>(); const created = new Set<number>();
  const issues: ImportIssue[] = []; let aliasesAdded = 0;
  for (const row of rows) {
    const tagIssue = tagTextIssue(row.tag);
    if (tagIssue) { issues.push({ line: row.line, text: row.tag, reason: tagIssue }); continue; }
    const key = normalizeTag(row.tag);
    if (aliasOwner.has(key)) { issues.push({ line: row.line, text: row.tag, reason: `別の項目「${entries[aliasOwner.get(key)!]!.tag}」の別名と同じ表記です` }); continue; }
    let index = byTag.get(key);
    if (index === undefined) {
      if (entries.length >= TAG_LIMITS.entries) { issues.push({ line: row.line, text: row.tag, reason: `辞書は${TAG_LIMITS.entries}件までです` }); continue; }
      index = entries.push({ id: newId(), tag: row.tag, aliases: [], note: row.note.slice(0, TAG_LIMITS.note), createdAt: now, updatedAt: now }) - 1;
      byTag.set(key, index); created.add(index);
    } else if (!entries[index]!.note && row.note) { entries[index] = { ...entries[index]!, note: row.note.slice(0, TAG_LIMITS.note), updatedAt: now }; touched.add(index); }
    const entry = entries[index]!;
    const own = new Set([normalizeTag(entry.tag), ...entry.aliases.map(normalizeTag)]);
    for (const alias of row.aliases) {
      const aliasIssue = tagTextIssue(alias);
      const aliasKey = normalizeTag(alias);
      if (aliasIssue) { issues.push({ line: row.line, text: alias, reason: aliasIssue }); continue; }
      if (own.has(aliasKey)) continue; // already known for this entry: nothing to do
      if (byTag.has(aliasKey)) { issues.push({ line: row.line, text: alias, reason: `別の項目のタグ「${entries[byTag.get(aliasKey)!]!.tag}」と同じ表記です` }); continue; }
      if (aliasOwner.has(aliasKey)) { issues.push({ line: row.line, text: alias, reason: `別の項目「${entries[aliasOwner.get(aliasKey)!]!.tag}」の別名です` }); continue; }
      if (entries[index]!.aliases.length >= TAG_LIMITS.aliasesPerEntry) { issues.push({ line: row.line, text: alias, reason: `別名は1項目${TAG_LIMITS.aliasesPerEntry}件までです` }); continue; }
      if (totalAliases >= TAG_LIMITS.totalAliases) { issues.push({ line: row.line, text: alias, reason: `別名は合計${TAG_LIMITS.totalAliases}件までです` }); continue; }
      entries[index] = { ...entries[index]!, aliases: [...entries[index]!.aliases, alias], updatedAt: now };
      own.add(aliasKey); aliasOwner.set(aliasKey, index); totalAliases++; aliasesAdded++;
      if (!created.has(index)) touched.add(index);
    }
  }
  return { entries, added: created.size, merged: [...touched].filter(index => !created.has(index)).length, aliasesAdded, issues };
}

// ---------------------------------------------------------------------------
// Batch conversion

export type ConvertKind = 'dictionary' | 'part' | 'kept' | 'unknown';
export interface ConvertItem { input: string; output: string; kind: ConvertKind; source?: string }

const WEIGHT = /^(-?\d+(?:\.\d+)?::)([\s\S]*)(::)$/;
const BRACES = /^([{[]+)([\s\S]*?)([}\]]+)$/;
const ASCII = /^[\x20-\x7e]*$/;

/**
 * Converts comma / 、 / newline separated words with the user's dictionary
 * (a tag or any alias) and the names of library entries (inserting the entry's raw
 * text). Weight and brace wrappers stay around the converted text. Words without a
 * match are kept as written: ASCII-only words as probably-English ("kept"), others
 * flagged as "unknown". Nothing is guessed or translated.
 */
export function convertPhrases(text: string, dictionary: readonly TagDictionaryEntry[], library: readonly Pick<LibraryEntry, 'title' | 'raw'>[]): ConvertItem[] {
  const tags = new Map<string, TagDictionaryEntry>();
  for (const entry of dictionary) for (const key of [entry.tag, ...entry.aliases]) { const folded = matchKey(key); if (!tags.has(folded)) tags.set(folded, entry); }
  const parts = new Map<string, Pick<LibraryEntry, 'title' | 'raw'>>();
  for (const entry of library) { const key = matchKey(entry.title); if (key && entry.raw.trim() && !parts.has(key)) parts.set(key, entry); }
  return text.split(/[,、，\n]/).map(piece => piece.trim()).filter(Boolean).map(input => {
    const weight = WEIGHT.exec(input); const braces = weight ? null : BRACES.exec(input);
    const [open, core, close] = weight ? [weight[1]!, weight[2]!.trim(), weight[3]!] : braces && braces[1]!.length === braces[3]!.length ? [braces[1]!, braces[2]!.trim(), braces[3]!] : ['', input, ''];
    const key = foldKana(normalizeTag(core));
    const entry = tags.get(key);
    if (entry) return { input, output: `${open}${entry.tag}${close}`, kind: entry.tag === core ? 'kept' as const : 'dictionary' as const, source: entry.tag === core ? undefined : 'タグ辞書' };
    const part = parts.get(key);
    if (part) return { input, output: `${open}${part.raw.trim()}${close}`, kind: 'part' as const, source: `部品「${part.title}」` };
    return { input, output: input, kind: ASCII.test(core) ? 'kept' as const : 'unknown' as const };
  });
}

export const joinConverted = (items: readonly ConvertItem[]) => items.map(item => item.output).join(', ');
