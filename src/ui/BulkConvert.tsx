import { useId, useMemo, useState } from 'react';
import { appendFragment } from '../core/compose';
import { convertPhrases, joinConverted, type ConvertKind } from '../core/tag-io';
import { Hint } from './InfoTip';
import { now } from './shared';
import { message, type Workbench } from './useWorkbench';

const KIND_LABEL: Record<ConvertKind, string> = { dictionary: '辞書で変換', part: '部品で変換', kept: 'そのまま', unknown: '辞書にない' };

/**
 * Japanese words → prompt tags with the user's own tag dictionary and library names
 * (proposal 2). A preview only: nothing changes until the user copies the result or
 * adds it to the workspace's free text, which is one ordinary, undoable edit.
 */
export function BulkConvert({ workbench }: { workbench: Workbench }) {
  const data = workbench.data!;
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const inputId = useId(); const resultId = useId();
  const items = useMemo(() => convertPhrases(text, data.tagDictionary?.entries ?? [], data.libraryEntries), [text, data.tagDictionary, data.libraryEntries]);
  const result = joinConverted(items);
  const unknown = items.filter(item => item.kind === 'unknown').length;
  const workspace = data.workspaces.find(item => item.id === data.settings.activeWorkspaceId);
  return <details className="panel"><summary>日本語からまとめて変換</summary><div className="stack">
    <Hint label="日本語からまとめて変換" summary="タグ辞書と部品の名前で、日本語の語句をタグに置き換えます。">「、」「,」または改行で区切った語句を、タグ辞書（タグ・別名）とライブラリの部品の名前で照合して置き換えます。部品の名前に一致した場合は、その部品の原文が入ります。重みや括弧（1.2::黒髪::、{'{黒髪}'}）は残します。辞書にない語はそのまま残して色で示すので、タグ辞書に登録すると次から変換されます。翻訳サービスは使わず、外部には何も送信しません。</Hint>
    <label htmlFor={inputId}>変換する語句</label>
    <textarea id={inputId} value={text} rows={3} maxLength={20_000} placeholder="例: 黒髪、笑顔、夜の街" onChange={event => { setText(event.target.value); setNotice(''); }} />
    {items.length > 0 && <>
      <ul className="convert-list" aria-label="変換の内訳">{items.map((item, index) => <li key={index} className={`convert-${item.kind}`}>
        <span>{item.input}</span>{item.output !== item.input && <> → <span className="mono">{item.output}</span></>}<small> {KIND_LABEL[item.kind]}{item.source ? `（${item.source}）` : ''}</small>
      </li>)}</ul>
      {unknown > 0 && <p className="hint" role="status">辞書にない語が{unknown}件あります。そのまま残しています。</p>}
      <label htmlFor={resultId}>変換結果</label>
      <textarea id={resultId} readOnly rows={2} value={result} />
      <div className="actions">
        <button type="button" className="small primary" onClick={() => { void navigator.clipboard.writeText(result).then(() => setNotice('変換結果をコピーしました。')).catch(() => workbench.setError('コピーできませんでした。変換結果の欄を選択してコピーしてください。')); }}>変換結果をコピー</button>
        <button type="button" className="small" disabled={!workspace} onClick={() => {
          if (!workspace) return;
          try {
            if (workbench.commit(previous => ({ ...previous, workspaces: previous.workspaces.map(item => {
              if (item.id !== workspace.id) return item;
              const { freeformPositiveSpans: _spans, ...rest } = item;
              return { ...rest, freeformPositive: appendFragment(item.freeformPositive, result), updatedAt: now() };
            }) }))) setNotice(`「${workspace.title}」の自由入力 Positive に追加しました。「元に戻す」で戻せます。`);
          } catch (error) { workbench.setError(message(error)); }
        }}>自由入力 Positive に追加</button>
      </div>
    </>}
    {notice && <p role="status">{notice}</p>}
  </div></details>;
}
