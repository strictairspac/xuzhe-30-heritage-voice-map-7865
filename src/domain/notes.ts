import type { NoteHistoryEntry, SyllableNote } from '../core/types'
import {
  classifyTrackMapping,
  DEFAULT_TONE_COST,
  mapTrackedIndex,
  parseSyllables,
} from './alignment'

export function nowIso(): string {
  return new Date().toISOString()
}

export function createNote(input: {
  id: string
  recordId: string
  recordName: string
  group: string
  text: string
  index: number
  content: string
  at?: string
}): SyllableNote {
  const at = input.at ?? nowIso()
  const text = String(input.text ?? '').trim()
  const syllables = parseSyllables(text) ?? []
  const token = syllables[input.index] ?? ''
  return {
    id: input.id,
    recordId: input.recordId,
    origin: {
      recordName: input.recordName,
      group: input.group,
      text,
      index: input.index,
      token,
    },
    content: input.content.trim(),
    status: 'open',
    landing: { text, index: input.index },
    history: [{
      at,
      kind: 'created',
      message: `在「${input.recordName}」第 ${input.index + 1} 节 ${token || '?'} 上写下便签。`,
    }],
    createdAt: at,
    updatedAt: at,
  }
}

function sameNumbers(a: number[] | undefined, b: number[]): boolean {
  return !!a && a.length === b.length && a.every((value, index) => value === b[index])
}

function appendHistory(note: SyllableNote, entry: Omit<NoteHistoryEntry, 'at'> & { at?: string }): NoteHistoryEntry[] {
  return [...note.history, { at: entry.at ?? nowIso(), kind: entry.kind, message: entry.message }]
}

/**
 * 录入员保存一条记录的新转写后，重算该记录上所有未结清便签的落点。
 *
 * 对每条便签，从「最近一次唯一确认的落点」（landing）对齐到新转写：
 *   - 所有最省对法指向同一处 → 便签跟随，更新 landing；
 *   - 落点不唯一 → 进入 pending，保留原句 origin 与候选位置；
 *   - 所有最省对法都删掉该音节 → 进入 lost，等待复核员结清；
 *   - settled 便签永不重开，即使新转写里再次出现同音音节。
 */
export function migrateNote(
  note: SyllableNote,
  newTextRaw: string,
  toneCost: number = DEFAULT_TONE_COST,
  at: string = nowIso(),
): SyllableNote {
  if (note.status === 'settled') return note

  const newText = String(newTextRaw ?? '').trim()
  const nextTokens = parseSyllables(newText)
  // 新转写格式暂不合法：旧位置保持不动，等格式修正后的下一次保存再重算。
  if (!nextTokens) return note

  const anchorText = note.landing?.text ?? note.origin.text
  const anchorTokens = parseSyllables(anchorText)
  const anchorIndex = note.landing?.index ?? note.origin.index
  if (!anchorTokens || anchorIndex < 0 || anchorIndex >= anchorTokens.length) {
    const originTokens = parseSyllables(note.origin.text)
    if (!originTokens || note.origin.index < 0 || note.origin.index >= originTokens.length) return note
    return migrateNote({ ...note, landing: { text: note.origin.text, index: note.origin.index } }, newTextRaw, toneCost, at)
  }

  const decision = classifyTrackMapping(
    mapTrackedIndex(anchorTokens, nextTokens, anchorIndex, toneCost),
  )
  const updated: SyllableNote = { ...note, updatedAt: at }

  if (decision.outcome === 'follow') {
    const target = decision.target
    if (
      note.status === 'open'
      && note.landing?.text === newText
      && note.landing.index === target
    ) {
      return note
    }
    const token = nextTokens[target] ?? ''
    const history = appendHistory(note, {
      at,
      kind: 'migrated',
      message: `按改动最少的对法跟随到新位置：第 ${target + 1} 节 ${token}（旧第 ${anchorIndex + 1} 节 ${anchorTokens[anchorIndex] ?? ''}）。`,
    })
    return {
      ...updated,
      status: 'open',
      landing: { text: newText, index: target },
      candidateText: undefined,
      candidates: undefined,
      lostText: undefined,
      history,
    }
  }

  if (decision.outcome === 'ambiguous') {
    const candidates = decision.candidates
    if (note.status === 'pending' && note.candidateText === newText && sameNumbers(note.candidates, candidates)) {
      return note
    }
    const positions = candidates.map(index => `第 ${index + 1} 节 ${nextTokens[index] ?? ''}`).join('、')
    const history = appendHistory(note, {
      at,
      kind: 'ambiguous',
      message: `每种最省改动的对法落点不一致，候选位置：${positions}；保留原句「${note.origin.text}」，等待复核员认定。`,
    })
    return {
      ...updated,
      status: 'pending',
      candidateText: newText,
      candidates,
      // landing 保留上一次唯一确认的位置，作为后续改稿的重算起点
      history,
    }
  }

  // lost：所有最优对法中该音节都被删除，没有可跟随的对应音节
  if (note.status === 'lost' && note.lostText === newText) return note
  const history = appendHistory(note, {
    at,
    kind: 'lost',
    message: `新转写「${newText}」的所有最小改动对法都找不到对应音节 ${note.origin.token || note.origin.index + 1}，可结清。`,
  })
  return {
    ...updated,
    status: 'lost',
    lostText: newText,
    candidateText: undefined,
    candidates: undefined,
    history,
  }
}

export function migrateNotesForRecord(
  notes: SyllableNote[],
  recordId: string,
  newText: string,
  toneCost: number = DEFAULT_TONE_COST,
  at: string = nowIso(),
): SyllableNote[] {
  return notes.map(note => (note.recordId === recordId ? migrateNote(note, newText, toneCost, at) : note))
}

/** 记录被删除：未结清便签转为 lost，仍保留最初标注的原句，可供结清。 */
export function markNotesLostForRecord(
  notes: SyllableNote[],
  recordId: string,
  at: string = nowIso(),
): SyllableNote[] {
  return notes.map((note): SyllableNote => {
    if (note.recordId !== recordId || note.status === 'settled' || note.status === 'lost') return note
    const history = appendHistory(note, { at, kind: 'lost', message: `记录「${note.origin.recordName}」已删除，原音节失去对应转写。` })
    return { ...note, status: 'lost', updatedAt: at, candidateText: undefined, candidates: undefined, history }
  })
}

/** 复核员在待定候选中认定一处落点。 */
export function resolveNoteCandidate(note: SyllableNote, candidateIndex: number, at: string = nowIso()): SyllableNote | null {
  if (note.status !== 'pending' || !note.candidateText || !note.candidates?.includes(candidateIndex)) return null
  const tokens = parseSyllables(note.candidateText)
  const token = tokens?.[candidateIndex] ?? ''
  const history = appendHistory(note, {
    at,
    kind: 'resolved',
    message: `复核员认定落点为第 ${candidateIndex + 1} 节 ${token}。`,
  })
  return {
    ...note,
    status: 'open',
    landing: { text: note.candidateText, index: candidateIndex },
    candidateText: undefined,
    candidates: undefined,
    updatedAt: at,
    history,
  }
}

/** 结清便签；结清后不再因同音再现而重开。 */
export function settleNote(note: SyllableNote, at: string = nowIso()): SyllableNote {
  if (note.status === 'settled') return note
  const history = appendHistory(note, {
    at,
    kind: 'settled',
    message: '复核员结清这条补听便签；之后即使出现同音音节也不再重开。',
  })
  return { ...note, status: 'settled', settledAt: at, updatedAt: at, candidateText: undefined, candidates: undefined, history }
}

export const NOTE_STATUS_LABEL: Record<SyllableNote['status'], string> = {
  open: '已落点',
  pending: '位置待定',
  lost: '未找到音节',
  settled: '已结清',
}

/** 列表排序：待处理优先，其余按更新时间倒序。 */
export function compareNotesForDisplay(a: SyllableNote, b: SyllableNote): number {
  const rank: Record<SyllableNote['status'], number> = { pending: 0, lost: 1, open: 2, settled: 3 }
  return rank[a.status] - rank[b.status] || b.updatedAt.localeCompare(a.updatedAt)
}
