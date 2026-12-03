import { useMemo, useState } from 'react'
import { useWorkspace, workspace } from '../store'
import {
  ALIGN_OP_LABEL,
  buildAlignment,
  parseSyllables,
} from '../domain/alignment'
import { Button } from '../library'
import type { Item, SyllableNote } from '../core/types'

type Composer = { recordId: string; index: number; token: string; recordName: string }

type GroupView = {
  group: string
  reference?: Item
  referenceTokens: string[] | null
  samples: { item: Item; tokens: string[] | null }[]
}

function buildGroupViews(items: Item[]): GroupView[] {
  const order: string[] = []
  const byGroup = new Map<string, Item[]>()
  for (const item of items) {
    if (!byGroup.has(item.group)) {
      byGroup.set(item.group, [])
      order.push(item.group)
    }
    byGroup.get(item.group)!.push(item)
  }
  return order.map(group => {
    const records = byGroup.get(group) ?? []
    const references = records.filter(item => item.values.source === '参考底稿')
    const reference = references.length === 1 ? references[0] : undefined
    const referenceTokens = reference ? parseSyllables(reference.values.phonetics) : null
    const samples = records
      .filter(item => item.values.source === '口述样本')
      .map(item => ({ item, tokens: parseSyllables(item.values.phonetics) }))
    return { group, reference, referenceTokens, samples }
  })
}

function markersAt(notes: SyllableNote[], recordId: string, index: number) {
  let anchored = 0
  let candidate = 0
  const ids: string[] = []
  for (const note of notes) {
    if (note.recordId !== recordId || note.status === 'settled') continue
    if (note.status === 'open' && note.landing?.index === index) {
      anchored++
      ids.push(note.id)
    }
    if (note.status === 'pending' && note.candidates?.includes(index)) {
      candidate++
      ids.push(note.id)
    }
  }
  return { anchored, candidate, total: anchored + candidate, ids }
}

export default function SyllableComparison({ toneCost }: { toneCost: number }) {
  const { items, notes, role } = useWorkspace()
  const reviewer = role === 'reviewer'
  const [composer, setComposer] = useState<Composer | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')

  const groups = useMemo(() => buildGroupViews(items), [items])
  const noteCount = notes.filter(note => note.status !== 'settled').length

  function openComposer(record: Item, index: number, token: string) {
    if (!reviewer) return
    setComposer({ recordId: record.id, index, token, recordName: record.name })
    setDraft('')
    setError('')
  }

  function submitComposer() {
    if (!composer) return
    const message = workspace.addNote({ recordId: composer.recordId, index: composer.index, content: draft })
    if (message) {
      setError(message)
      return
    }
    setComposer(null)
    setDraft('')
    setError('')
  }

  return <section className="panel syllable-board" data-testid="syllable-comparison" aria-labelledby="syllable-board-title">
    <div className="board-head">
      <div>
        <h2 id="syllable-board-title">音节比对与补听便签</h2>
        <p>按加权编辑对法逐节对齐参考底稿与口述样本。{reviewer
          ? '点击样本中的音节即可写便签；转写更新后，便签按改动最少的对法自动重算。'
          : '切换到复核员身份后，可点击音节书写补听便签。'}</p>
      </div>
      <span className="board-meta" data-testid="board-note-count">{noteCount} 条在途便签 · 变调代价 {toneCost}</span>
    </div>

    {composer && <div className="note-composer" data-testid="note-composer" role="dialog" aria-label="写补听便签">
      <h3>为音节写补听便签</h3>
      <p className="composer-context">
        「{composer.recordName}」第 <strong>{composer.index + 1}</strong> 节
        <code className="token-code">{composer.token}</code>
      </p>
      <textarea
        data-testid="note-text"
        value={draft}
        autoFocus
        rows={3}
        placeholder="例如：该处声调像 3 又像 5，请复核 00:12 的录音。"
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') setComposer(null) }}
      />
      {error && <p className="feedback" role="alert">{error}</p>}
      <div className="actions action-row">
        <Button primary data-testid="note-save" onClick={submitComposer}>保存便签</Button>
        <Button data-testid="note-cancel" onClick={() => setComposer(null)}>取消</Button>
      </div>
    </div>}

    {!groups.length && <div className="empty">还没有转写记录，请先在「口述样本」页录入。</div>}

    <div className="group-stack">
      {groups.map(view => {
        const referenceReady = !!view.reference && !!view.referenceTokens
        return <article className="syllable-group" key={view.group} data-testid="syllable-group" data-group={view.group}>
          <header className="group-head">
            <h3>{view.group}</h3>
            {view.reference && <small className="reference-name">{view.reference.name}</small>}
          </header>
          {!referenceReady && <p className="feedback">每组需一条有效参考底稿（空格分隔音节，每节以声调数字结尾，如 tong4 mei5）。</p>}
          {referenceReady && view.referenceTokens && <>
            <div className="reference-line" aria-label={'参考转写 ' + view.referenceTokens.join(' ')}>
              <span className="row-tag">参考</span>
              <div className="reference-chips">{view.referenceTokens.map((token, index) =>
                <span className="syl-chip ref-chip" key={index} data-index={index}>{token}</span>)}</div>
            </div>
            {!view.samples.length && <p className="muted">该组暂无口述样本。</p>}
            {view.samples.map(({ item, tokens }) => {
              if (!tokens) {
                return <div className="sample-row sample-invalid" key={item.id} data-record-id={item.id}>
                  <span className="row-tag">样本</span>
                  <p className="feedback">「{item.name}」转写格式无效，无法逐节比对：{String(item.values.phonetics) || '（空）'}</p>
                </div>
              }
              const columns = buildAlignment(view.referenceTokens!, tokens, toneCost)
              return <div className="sample-row" key={item.id} data-testid="sample-row" data-record-id={item.id}>
                <div className="sample-meta">
                  <span className="row-tag">样本</span>
                  <strong>{item.name}</strong>
                  <small>{item.note || item.values.permission}</small>
                </div>
                <div className="align-scroll">
                  <div className="align-grid">
                    {columns.map((column, ci) => {
                      const opTitle = column.kind === 'del' || column.kind === 'ins'
                        ? ALIGN_OP_LABEL[column.kind]
                        : ALIGN_OP_LABEL[column.kind] + '：' + (column.left ?? '') + ' → ' + (column.right ?? '')
                      return <div className={'align-col op-' + column.kind} key={ci} title={opTitle} data-op={column.kind}>
                        {column.left !== null
                          ? <span className="syl-chip ref-chip" data-a-index={column.aIndex}>{column.left}</span>
                          : <span className="gap-slot" aria-hidden="true">∅</span>}
                        {column.right !== null && column.bIndex !== undefined ? (() => {
                          const markers = markersAt(notes, item.id, column.bIndex)
                          const chipClass = ['syl-chip', 'sample-chip', 'clickable',
                            markers.candidate > 0 ? 'is-candidate' : '',
                            markers.anchored > 0 ? 'has-note' : ''].join(' ')
                          const label = '为音节 ' + column.right + '（第 ' + (column.bIndex + 1) + ' 节）写补听便签'
                          const badge = markers.total > 0
                            ? <span className="chip-badge" data-testid="chip-note-badge" aria-label={markers.total + ' 条便签'}>{markers.total}</span>
                            : null
                          return reviewer
                            ? <button type="button" className={chipClass} data-testid="syllable-chip"
                                data-record-id={item.id} data-index={column.bIndex} data-token={column.right}
                                data-note-count={markers.total} aria-label={label}
                                onClick={() => openComposer(item, column.bIndex!, column.right!)}>
                                <span className="syl-token">{column.right}</span>{badge}
                              </button>
                            : <span className={chipClass} data-testid="syllable-chip-readonly"
                                data-record-id={item.id} data-index={column.bIndex} data-token={column.right}
                                title="切换到复核员后可写便签">
                                <span className="syl-token">{column.right}</span>{badge}
                              </span>
                        })()
                          : <span className="gap-slot sample-gap" aria-hidden="true">∅</span>}
                      </div>
                    })}
                  </div>
                </div>
              </div>
            })}
          </>}
        </article>
      })}
    </div>
  </section>
}
