/**
 * 音节级加权编辑对法。
 *
 * 比较空格分隔、以声调数字结尾的拉丁音节（如 tong4 / mei5）。
 * 代价口径与 src/domain/analysis.ts 一致：
 *   - 相同音节：0
 *   - 同基础音节、换声调：toneCost（默认 0.5，可由演算参数覆盖）
 *   - 换基础音节 / 插入 / 删除：1
 *
 * 便签迁移不依赖某一条回溯路径，而是用前后缀 DP 判断：
 * 对被标注的旧音节，在「所有代价最小的对法」中它可能落到哪些新下标。
 * 只有所有最省对法都把它对到同一个新位置（且不会被删空）时，便签才跟随。
 */

export const SYLLABLE_PATTERN = /^[a-z]+[0-9]$/
export const MAX_SYLLABLES = 40
export const COST_SCALE = 1000
export const INDEL_COST = COST_SCALE
export const DEFAULT_TONE_COST = 0.5

export function clampToneCost(value: unknown): number {
  const number = Number(value)
  if (!Number.isFinite(number)) return DEFAULT_TONE_COST
  return Math.min(1, Math.max(0, number))
}

/** 解析转写字段；格式与 analysis.syllables 保持一致，无效时返回 null。 */
export function parseSyllables(raw: unknown): string[] | null {
  const text = String(raw ?? '').trim().toLowerCase()
  if (!text) return null
  const parts = text.split(/\s+/)
  if (parts.length > MAX_SYLLABLES) return null
  return parts.every(part => SYLLABLE_PATTERN.test(part)) ? parts : null
}

export function syllableBase(token: string): string {
  return token.slice(0, -1)
}

/** 两个音节配对的整数代价（放大 COST_SCALE 倍，保证并列比较无浮点误差）。 */
export function pairCost(left: string, right: string, toneCost: number): number {
  if (left === right) return 0
  if (syllableBase(left) === syllableBase(right)) return Math.round(clampToneCost(toneCost) * COST_SCALE)
  return INDEL_COST
}

type DpGrid = number[][]

function forwardGrid(a: string[], b: string[], toneCost: number): DpGrid {
  const n = a.length
  const m = b.length
  const dp: DpGrid = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = 0; i <= n; i++) dp[i][0] = i * INDEL_COST
  for (let j = 0; j <= m; j++) dp[0][j] = j * INDEL_COST
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const pair = dp[i - 1][j - 1] + pairCost(a[i - 1], b[j - 1], toneCost)
      const del = dp[i - 1][j] + INDEL_COST
      const ins = dp[i][j - 1] + INDEL_COST
      dp[i][j] = Math.min(pair, del, ins)
    }
  }
  return dp
}

function suffixGrid(a: string[], b: string[], toneCost: number): DpGrid {
  const n = a.length
  const m = b.length
  const suf: DpGrid = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = 0; i <= n; i++) suf[i][m] = (n - i) * INDEL_COST
  for (let j = 0; j <= m; j++) suf[n][j] = (m - j) * INDEL_COST
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const pair = suf[i + 1][j + 1] + pairCost(a[i], b[j], toneCost)
      const del = suf[i + 1][j] + INDEL_COST
      const ins = suf[i][j + 1] + INDEL_COST
      suf[i][j] = Math.min(pair, del, ins)
    }
  }
  return suf
}

export type TrackMapping = {
  /** 全局最小代价（原始量纲） */
  cost: number
  /** 存在于某条最省对法中的配对落点（新序列下标），去重升序 */
  targets: number[]
  /** 是否存在某条最省对法把被跟踪音节删除（对到空位） */
  deletePossible: boolean
}

/**
 * 计算旧序列下标 index 上的音节，在所有最优对法中的全部可能落点。
 */
export function mapTrackedIndex(
  oldTokens: string[],
  newTokens: string[],
  index: number,
  toneCost = DEFAULT_TONE_COST,
): TrackMapping {
  const n = oldTokens.length
  const m = newTokens.length
  if (index < 0 || index >= n) return { cost: 0, targets: [], deletePossible: true }
  const dp = forwardGrid(oldTokens, newTokens, toneCost)
  const suf = suffixGrid(oldTokens, newTokens, toneCost)
  const total = dp[n][m]
  const targets: number[] = []
  for (let j = 0; j < m; j++) {
    const candidate = dp[index][j]
      + pairCost(oldTokens[index], newTokens[j], toneCost)
      + suf[index + 1][j + 1]
    if (candidate === total) targets.push(j)
  }
  let deletePossible = false
  for (let j = 0; j <= m; j++) {
    const candidate = dp[index][j] + INDEL_COST + suf[index + 1][j]
    if (candidate === total) {
      deletePossible = true
      break
    }
  }
  return { cost: total / COST_SCALE, targets, deletePossible }
}

export type TrackDecision =
  | { outcome: 'follow'; target: number }
  | { outcome: 'ambiguous'; candidates: number[] }
  | { outcome: 'lost' }

/**
 * 按便签迁移规则裁决：
 * - 没有任何最省对法能对上：lost（可结清）
 * - 所有最省对法都指向同一个新下标且不会被删：follow
 * - 其余（多个落点，或落点与删除并列）：ambiguous，交复核员认定
 */
export function classifyTrackMapping(mapping: TrackMapping): TrackDecision {
  if (mapping.targets.length === 0) return { outcome: 'lost' }
  if (mapping.targets.length === 1 && !mapping.deletePossible) {
    return { outcome: 'follow', target: mapping.targets[0] }
  }
  return { outcome: 'ambiguous', candidates: [...mapping.targets].sort((a, b) => a - b) }
}

export type AlignColumn =
  | { kind: 'match' | 'tone' | 'sub'; aIndex: number; bIndex: number; left: string; right: string }
  | { kind: 'del'; aIndex: number; left: string; right: null }
  | { kind: 'ins'; bIndex: number; left: null; right: string }

export const ALIGN_OP_LABEL: Record<AlignColumn['kind'], string> = {
  match: '同音',
  tone: '换声调',
  sub: '换音节',
  del: '删除',
  ins: '插入',
}

/** 回溯一条确定性的最优对法，用于页面上的音节对齐展示。 */
export function buildAlignment(
  left: string[],
  right: string[],
  toneCost = DEFAULT_TONE_COST,
): AlignColumn[] {
  const n = left.length
  const m = right.length
  const dp = forwardGrid(left, right, toneCost)
  const columns: AlignColumn[] = []
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const pc = pairCost(left[i - 1], right[j - 1], toneCost)
      if (dp[i][j] === dp[i - 1][j - 1] + pc) {
        const a = left[i - 1]
        const b = right[j - 1]
        const kind: AlignColumn['kind'] = a === b ? 'match' : syllableBase(a) === syllableBase(b) ? 'tone' : 'sub'
        columns.push({ kind, aIndex: i - 1, bIndex: j - 1, left: a, right: b })
        i--
        j--
        continue
      }
    }
    if (i > 0 && dp[i][j] === dp[i - 1][j] + INDEL_COST) {
      columns.push({ kind: 'del', aIndex: i - 1, left: left[i - 1], right: null })
      i--
    } else {
      columns.push({ kind: 'ins', bIndex: j - 1, left: null, right: right[j - 1] })
      j--
    }
  }
  return columns.reverse()
}
