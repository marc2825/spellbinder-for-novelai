import { describe, expect, it } from 'vitest';
import { savePreset } from '../../src/core/presets';
import { libraryUsage, searchLibrary } from '../../src/core/search';
import { convertPhrases, detectDelimiter, exportDictionaryCsv, joinConverted, parseTable, planDictionaryImport, readDictionaryRows } from '../../src/core/tag-io';
import { buildTagIndex, collectLibraryTags, completionTokenAt, normalizeTag, suggestTags } from '../../src/core/tags';
import type { LibraryEntry, TagDictionaryEntry } from '../../src/core/types';
import { validateData } from '../../src/data/validation';
import { fixture, timestamp } from './helpers';

let counter = 0;
const id = () => `abababab-abab-4bab-8bab-${String(++counter).padStart(12, '0')}`;
const entry = (tag: string, aliases: string[] = [], note = ''): TagDictionaryEntry => ({ id: id(), tag, aliases, note, createdAt: timestamp, updatedAt: timestamp });
const part = (title: string, raw: string, extra: Partial<LibraryEntry> = {}): LibraryEntry => ({ id: id(), title, raw, description: '', defaultChannel: 'positive', categoryId: null, tags: [], previewImageIds: [], createdAt: timestamp, updatedAt: timestamp, ...extra });

describe('library names as completion candidates (proposal 1)', () => {
  const parts = [part('黒髪ロング', '{black hair}, long hair'), part('金髪ショート', 'blonde hair, short hair'), part('黒髪ロング', '{black hair}, long hair'), part('空の部品', '  ')];
  const dictionary = [entry('black hair', ['黒髪'])];
  const index = buildTagIndex(dictionary, collectLibraryTags(parts), parts);
  it('offers an entry by the start of its name and inserts its raw text, after the dictionary', () => {
    const found = suggestTags(index, '黒髪');
    expect(found.map(item => [item.source, item.tag, item.title ?? item.alias])).toEqual([['dictionary', 'black hair', '黒髪'], ['part', '{black hair}, long hair', '黒髪ロング']]);
  });
  it('finds a name from inside it and across katakana / hiragana; duplicates and empty raw text are not offered', () => {
    expect(suggestTags(index, 'ロング').map(item => item.title)).toEqual(['黒髪ロング']);
    expect(suggestTags(index, 'しょーと').map(item => item.title)).toEqual(['金髪ショート']);
    expect(suggestTags(index, '空').filter(item => item.source === 'part')).toEqual([]);
  });
  it('ranks library tags after parts and keeps dictionary uniqueness rules unchanged (kana is folded only for matching)', () => {
    expect(suggestTags(index, 'long').map(item => item.source)).toEqual(['library']);
    expect(normalizeTag('ロング')).not.toBe(normalizeTag('ろんぐ'));
    expect(() => validateData({ ...fixture(), tagDictionary: { schemaVersion: 1, entries: [entry('long', ['ロング']), entry('long hair', ['ろんぐ'])] } })).not.toThrow();
  });
  it('treats 「、」 as a word boundary when typing Japanese', () => {
    expect(completionTokenAt('黒髪、笑', 4)).toEqual({ start: 3, end: 4, query: '笑' });
  });
});

describe('tag dictionary as CSV / TSV (proposal 2)', () => {
  it('parses quotes, doubled quotes, CRLF, BOM and empty lines; detects tabs', () => {
    expect(parseTable('﻿tag,aliases\r\n"a, b","say ""hi"""\r\n\r\nc,d\n', ',')).toEqual([['tag', 'aliases'], ['a, b', 'say "hi"'], ['c', 'd']]);
    expect(parseTable('x\ty\n', '\t')).toEqual([['x', 'y']]);
    expect(detectDelimiter('tag\taliases\nx\ty')).toBe('\t');
    expect(detectDelimiter('tag,aliases')).toBe(',');
    expect(detectDelimiter('a\tb', 'words.csv')).toBe(',');
    expect(() => parseTable('"unclosed', ',')).toThrow('引用符');
  });
  it('round-trips the dictionary through its own CSV export', () => {
    const entries = [entry('black hair', ['黒髪', 'くろかみ'], 'メモ, カンマ入り'), entry('smile')];
    const rows = readDictionaryRows(exportDictionaryCsv(entries));
    expect(rows.map(row => [row.tag, row.aliases, row.note])).toEqual([['black hair', ['黒髪', 'くろかみ'], 'メモ, カンマ入り'], ['smile', [], '']]);
  });
  it('merges without overwriting: new tags are added, existing ones (表記ゆれ included) only gain aliases', () => {
    const current = [entry('black hair', ['黒髪'], 'keep me')];
    const rows = readDictionaryRows('タグ,別名,メモ\nBlack_Hair,くろかみ|黒髪,ignored\nsmile,笑顔、えがお,表情\nsmile,ほほえみ\n');
    const plan = planDictionaryImport(current, rows, id, timestamp);
    expect([plan.added, plan.merged, plan.aliasesAdded, plan.issues]).toEqual([1, 1, 4, []]);
    expect(plan.entries.map(item => [item.tag, item.aliases, item.note])).toEqual([['black hair', ['黒髪', 'くろかみ'], 'keep me'], ['smile', ['笑顔', 'えがお', 'ほほえみ'], '表情']]);
    expect(() => validateData({ ...fixture(), tagDictionary: { schemaVersion: 1, entries: plan.entries } })).not.toThrow();
  });
  it('lists rows and aliases the dictionary rules reject, and leaves the rest', () => {
    const current = [entry('black hair', ['黒髪']), entry('smile')];
    const rows = readDictionaryRows('{bad},x\n黒髪,y\nnew tag,smile|黒髪|ok\n');
    const plan = planDictionaryImport(current, rows, id, timestamp);
    expect(plan.issues.map(item => [item.line, item.text])).toEqual([[1, '{bad}'], [2, '黒髪'], [3, 'smile'], [3, '黒髪']]);
    expect(plan.entries.find(item => item.tag === 'new tag')!.aliases).toEqual(['ok']);
    expect(() => validateData({ ...fixture(), tagDictionary: { schemaVersion: 1, entries: plan.entries } })).not.toThrow();
  });
  it('respects the per-entry alias limit', () => {
    const many = Array.from({ length: 25 }, (_, index) => `a${index}`).join('|');
    const plan = planDictionaryImport([], readDictionaryRows(`tag,aliases\nx,${many}\n`), id, timestamp);
    expect(plan.entries[0]!.aliases).toHaveLength(20);
    expect(plan.issues).toHaveLength(5);
  });
});

describe('batch conversion with the dictionary and library names (proposal 2)', () => {
  const dictionary = [entry('black hair', ['黒髪']), entry('smile', ['笑顔', 'えがお'])];
  const library = [part('夜の街', 'night, city lights')];
  it('converts aliases and library names, keeps weights and braces, keeps English, flags unknown words', () => {
    const items = convertPhrases('黒髪、1.2::エガオ::\n{夜の街}, long hair, 猫耳', dictionary, library);
    expect(items.map(item => [item.input, item.output, item.kind])).toEqual([
      ['黒髪', 'black hair', 'dictionary'], ['1.2::エガオ::', '1.2::smile::', 'dictionary'], ['{夜の街}', '{night, city lights}', 'part'], ['long hair', 'long hair', 'kept'], ['猫耳', '猫耳', 'unknown'],
    ]);
    expect(joinConverted(items)).toBe('black hair, 1.2::smile::, {night, city lights}, long hair, 猫耳');
    expect(convertPhrases('  ,、\n', dictionary, library)).toEqual([]);
    expect(convertPhrases('black hair', dictionary, library)[0]!.kind).toBe('kept');
  });
});

describe('library search (proposal 3)', () => {
  const data = fixture();
  const entries = [part('黒髪ロング', '{black hair}, long hair', { tags: ['髪型'] }), part('ショートカット', 'short hair'), part('夜の街', 'night, city lights', { description: '背景' })];
  it('matches every word, ignoring katakana / hiragana and width / case', () => {
    expect(searchLibrary(entries, [], { query: 'しょーと' }).map(item => item.title)).toEqual(['ショートカット']);
    expect(searchLibrary(entries, [], { query: 'ＬＯＮＧ 黒髪' }).map(item => item.title)).toEqual(['黒髪ロング']);
    expect(searchLibrary(entries, [], { query: 'long night' })).toEqual([]);
  });
  it('finds entries through dictionary aliases in both directions', () => {
    const dictionary = [entry('black hair', ['黒髪']), entry('night', ['夜'])];
    expect(searchLibrary(entries, [], { query: '黒髪', dictionary }).map(item => item.title)).toEqual(['黒髪ロング']);
    expect(searchLibrary([part('BH', 'black hair')], [], { query: '黒髪', dictionary }).map(item => item.title)).toEqual(['BH']);
    expect(searchLibrary([part('くろ', '黒髪')], [], { query: 'black hair', dictionary }).map(item => item.title)).toEqual(['くろ']);
  });
  it('sorts by how often entries are used in workspaces and presets', () => {
    const workspace = data.workspaces[0]!;
    const used = workspace.groups.flatMap(group => group.members.map(member => member.entryId));
    const withPreset = savePreset(data, workspace.id, id(), 'p', timestamp);
    const usage = libraryUsage(withPreset);
    expect(usage.get(used[0]!)).toBe(2);
    const sorted = searchLibrary(withPreset.libraryEntries, withPreset.categories, { query: '', sort: 'usage', usage });
    expect(usage.get(sorted[0]!.id) ?? 0).toBeGreaterThanOrEqual(usage.get(sorted.at(-1)!.id) ?? 0);
    expect(() => validateData({ ...data, settings: { ...data.settings, librarySort: 'usage' } })).not.toThrow();
  });
});
