import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import {
  createNote,
  markNotesLostForRecord,
  migrateNotesForRecord,
  resolveNoteCandidate,
  settleNote,
} from '../domain/notes'
import { clampToneCost, DEFAULT_TONE_COST, parseSyllables } from '../domain/alignment'
import type { Item, Parameters, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], notes: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  /** 便签重算使用最近一次演算的变调代价；没有演算时用中性默认值。 */
  function migrationToneCost(): number {
    const latest = current.runs[0]
    const tone = latest?.parameters?.tone
    return tone === undefined ? DEFAULT_TONE_COST : clampToneCost(tone)
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      const previous = current.items.find(existing => existing.id === item.id)
      const items = current.items.map(existing => existing.id === item.id ? item : existing)
      // 转写字段变更后，旧音节位置失效：按最小改动对法重算该记录上的便签。
      let notes = current.notes
      if (previous && String(previous.values.phonetics ?? '') !== String(item.values.phonetics ?? '')) {
        notes = migrateNotesForRecord(
          current.notes,
          item.id,
          String(item.values.phonetics ?? ''),
          migrationToneCost(),
        )
      }
      return commit({ ...current, items, notes })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({
        ...current,
        items: current.items.filter(item => item.id !== id),
        notes: markNotesLostForRecord(current.notes, id),
      })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    addNote(input: { recordId: string; index: number; content: string }) {
      if (current.role !== 'reviewer') return '请切换到复核员后再写补听便签。'
      const record = current.items.find(item => item.id === input.recordId)
      if (!record) return '对应的转写记录不存在。'
      const syllables = parseSyllables(record.values.phonetics)
      if (!syllables) return '转写音节格式无效（空格分隔，每节以声调数字结尾），暂时无法标注。'
      if (!Number.isInteger(input.index) || input.index < 0 || input.index >= syllables.length) {
        return '请选择有效的音节位置。'
      }
      if (!input.content.trim()) return '请填写便签内容。'
      const note = createNote({
        id: crypto.randomUUID(),
        recordId: record.id,
        recordName: record.name,
        group: record.group,
        text: String(record.values.phonetics ?? ''),
        index: input.index,
        content: input.content,
      })
      return commit({ ...current, notes: [note, ...current.notes] })
    },
    resolveNote(noteId: string, candidateIndex: number) {
      if (current.role !== 'reviewer') return '请切换到复核员后认定候选位置。'
      const note = current.notes.find(row => row.id === noteId)
      if (!note) return '这条便签不存在。'
      if (note.status !== 'pending') return '这条便签不在待定状态，无需认定。'
      const resolved = resolveNoteCandidate(note, candidateIndex)
      if (!resolved) return '候选位置已失效，请等待转写重新比对。'
      return commit({ ...current, notes: current.notes.map(row => (row.id === noteId ? resolved : row)) })
    },
    settleNote(noteId: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后结清便签。'
      const note = current.notes.find(row => row.id === noteId)
      if (!note) return '这条便签不存在。'
      if (note.status === 'settled') return ''
      return commit({ ...current, notes: current.notes.map(row => (row.id === noteId ? settleNote(row) : row)) })
    },
    deleteNote(noteId: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后删除便签。'
      if (!current.notes.some(row => row.id === noteId)) return '这条便签不存在。'
      return commit({ ...current, notes: current.notes.filter(row => row.id !== noteId) })
    },
  }
}

export const workspace = createWorkspace()
