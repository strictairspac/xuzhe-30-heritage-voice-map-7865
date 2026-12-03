export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

export type NoteStatus = 'open' | 'pending' | 'lost' | 'settled'
export type NoteHistoryKind = 'created' | 'migrated' | 'ambiguous' | 'lost' | 'resolved' | 'settled'
export type NoteHistoryEntry = { at: string; kind: NoteHistoryKind; message: string }
export type NoteOrigin = { recordName: string; group: string; text: string; index: number; token: string }
export type NoteLanding = { text: string; index: number }
export type SyllableNote = {
  id: string
  recordId: string
  /** 最初标注的句子与音节，历次改稿后始终保留 */
  origin: NoteOrigin
  content: string
  /** open=已确定落点；pending=多种最省对法落点不一致，待复核员认定；lost=所有最省对法都找不到对应音节；settled=已结清 */
  status: NoteStatus
  /** 最近一次经唯一对法确认的落点（待定期间仍保留，作为下一轮重算起点） */
  landing?: NoteLanding
  /** pending 时：候选位置所对应的当前转写与候选下标 */
  candidateText?: string
  candidates?: number[]
  /** lost 时：未能找到对应音节的那版转写 */
  lostText?: string
  history: NoteHistoryEntry[]
  createdAt: string
  updatedAt: string
  settledAt?: string
}
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; notes: SyllableNote[]; role: Role }
