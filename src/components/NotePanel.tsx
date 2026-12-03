import { useState, Fragment } from 'react'
import { useWorkspace, workspace } from '../store'
import { rowTime } from '../core/workspace'
import { parseSyllables } from '../domain/alignment'
import { compareNotesForDisplay, NOTE_STATUS_LABEL } from '../domain/notes'
import { Button, StatusPill } from '../library'
import type { SyllableNote, NoteStatus, Tone } from '../core/types'

const STATUS_TONE: Record<NoteStatus, Tone> = {
  open: 'good',
  pending: 'warn',
  lost: 'warn',
  settled: 'neutral',
}

function OriginSentence({ note }: { note: SyllableNote }) {
  const tokens = parseSyllables(note.origin.text) ?? note.origin.text.split(/\s+/)
  return <p className="note-origin" data-testid="note-origin">
    <span className="origin-label">最初标注</span>
    <span className="origin-record">{note.origin.recordName} · {note.origin.group}</span>
    <code className="origin-sentence" aria-label={'原句 ' + note.origin.text} title={note.origin.text}>
      {tokens.map((token, index) => <Fragment key={index}>
        <span className={'origin-token' + (index === note.origin.index ? ' is-marked' : '')}
          data-origin-index={index}>{token}</span>
        {index < tokens.length - 1 ? ' ' : null}
      </Fragment>)}
    </code>
  </p>
}

function NoteCard({ note, reviewer }: { note: SyllableNote; reviewer: boolean }) {
  const [error, setError] = useState('')
  const tokens = note.status === 'open' && note.landing ? parseSyllables(note.landing.text) : null
  const candidateTokens = note.candidateText ? parseSyllables(note.candidateText) : null

  function act(action: () => string) {
    setError(action() || '')
  }

  return <li className={'note-card status-' + note.status} data-testid="note-card" data-note-id={note.id} data-status={note.status}>
    <div className="note-card-head">
      <span data-testid="note-status" data-status={note.status}>
        <StatusPill tone={STATUS_TONE[note.status]}>{NOTE_STATUS_LABEL[note.status]}</StatusPill>
      </span>
      <time dateTime={note.updatedAt}>{rowTime(note.updatedAt)}</time>
    </div>
    <p className="note-content" data-testid="note-content">{note.content}</p>
    <OriginSentence note={note} />

    {note.status === 'open' && note.landing && <p className="note-landing" data-testid="note-landing">
      <span className="landing-label">现落点</span>
      第 {note.landing.index + 1} 节
      <code className="token-code">{tokens?.[note.landing.index] ?? note.origin.token}</code>
      <small>（{note.landing.text}）</small>
    </p>}

    {note.status === 'pending' && <div className="note-pending" data-testid="note-pending">
      <p className="pending-hint">最小改动对法存在多种等省落点，请认定一处；其余音节照常补听。</p>
      {candidateTokens && <div className="candidate-sentence" aria-label="当前转写候选位置">
        {candidateTokens.map((token, index) => <Fragment key={index}>
          <span className={'candidate-token' + (note.candidates?.includes(index) ? ' is-candidate' : '')}>{token}</span>
          {index < candidateTokens.length - 1 ? ' ' : null}
        </Fragment>)}
      </div>}
      <div className="candidate-actions">
        {(note.candidates ?? []).map(index => <Button key={index} className="candidate-button"
          data-testid="note-candidate" data-index={index}
          disabled={!reviewer}
          aria-label={'认定落点到第 ' + (index + 1) + ' 节 ' + (candidateTokens?.[index] ?? '')}
          onClick={() => act(() => workspace.resolveNote(note.id, index))}>
          认定第 {index + 1} 节 · {candidateTokens?.[index] ?? '?'}
        </Button>)}
      </div>
      {!reviewer && <p className="muted">切换到复核员后可认定候选位置。</p>}
    </div>}

    {note.status === 'lost' && <div className="note-lost" data-testid="note-lost">
      <p>新转写的所有最省改动对法都找不到对应音节
        <code className="token-code">{note.origin.token || '第 ' + (note.origin.index + 1) + ' 节'}</code>。
        可以结清；此后即使再次出现同音音节也不会重开。</p>
      <Button primary data-testid="note-settle" disabled={!reviewer}
        onClick={() => act(() => workspace.settleNote(note.id))}>结清便签</Button>
      {!reviewer && <p className="muted">切换到复核员后可结清。</p>}
    </div>}

    {note.status === 'settled' && <p className="note-settled" data-testid="note-settled">
      {note.settledAt ? '已于 ' + rowTime(note.settledAt) + ' 结清。' : '已结清。'}
      同音再现不重开。
    </p>}

    {error && <p className="feedback" role="alert">{error}</p>}

    <details className="note-history">
      <summary>改稿记录（{note.history.length}）</summary>
      <ol>{note.history.map((entry, index) => <li key={index} data-history-kind={entry.kind}>
        <time>{rowTime(entry.at)}</time><span>{entry.message}</span>
      </li>)}</ol>
    </details>

    {reviewer && <div className="note-card-actions">
      <Button className="small-button danger-button" data-testid="note-delete"
        aria-label={'删除便签 ' + note.content.slice(0, 12)}
        onClick={() => act(() => workspace.deleteNote(note.id))}>删除便签</Button>
    </div>}
  </li>
}

export default function NotePanel() {
  const { notes, role } = useWorkspace()
  const reviewer = role === 'reviewer'
  const sorted = [...notes].sort(compareNotesForDisplay)
  const attention = notes.filter(note => note.status === 'pending' || note.status === 'lost').length

  return <section className="panel notes-panel" data-testid="note-panel" aria-labelledby="note-panel-title">
    <div className="notes-head">
      <h2 id="note-panel-title">补听便签</h2>
      <StatusPill tone={attention > 0 ? 'warn' : 'neutral'}>
        {notes.length} 条 · {attention} 条待认定/结清
      </StatusPill>
    </div>
    <p className="notes-intro">
      便签始终记住最初标注的句子。录入员改转写后按最小改动对法重算：所有最省对法指向同一处才自动跟随；
      落点有歧义时保留原句与候选位置等复核员认定；找不到对应音节的便签可结清，同音再现不重开。
    </p>
    {!notes.length && <div className="empty" data-testid="note-empty">
      还没有便签。{reviewer ? '在上方音节比对中点击任一样本音节，写下需要补听的内容。' : '切换到复核员身份后，即可在上方音节上写便签。'}
    </div>}
    {notes.length > 0 && <ul className="note-list" data-testid="note-list">{sorted.map(note => <NoteCard key={note.id} note={note} reviewer={reviewer} />)}</ul>}
  </section>
}
