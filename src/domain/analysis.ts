import type { Finding, Item, Parameters, Result } from '../core/types'

function syllables(raw: string | number) {
  const parts = String(raw).trim().toLowerCase().split(/\s+/)
  return parts.length <= 40 && parts.every(part => /^[a-z]+[0-9]$/.test(part)) ? parts : null
}

function nearby(left: string[], right: string[], toneCost: number) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (const [index, source] of left.entries()) {
    const current = [index + 1]
    for (const [position, target] of right.entries()) {
      const cost = source === target ? 0 : source.slice(0, -1) === target.slice(0, -1) ? toneCost : 1
      current.push(Math.min(current[position] + 1, previous[position + 1] + 1, previous[position] + cost))
    }
    previous = current
  }
  return previous[right.length]
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const toneCost = Number(parameters.tone)
  const limit = Number(parameters.limit)
  const groups = new Map<string, Item[]>()
  const owners = new Map<string, Set<string>>()
  for (const item of items) {
    const group = groups.get(item.group) ?? []
    group.push(item)
    groups.set(item.group, group)
    const phonetics = syllables(item.values.phonetics)
    const alias = String(item.values.alias).trim().normalize('NFKC').toLowerCase()
    const terms = [...(phonetics ? ['读音 ' + phonetics.join(' ')] : []), ...(alias === '无' ? [] : ['别称 ' + alias])]
    for (const term of terms) {
      const existing = owners.get(term) ?? new Set<string>()
      existing.add(item.group)
      owners.set(term, existing)
    }
  }

  const findings: Finding[] = []
  const marks: Result['plot']['marks'] = []
  let ready = 0
  for (const [group, records] of groups) {
    const references = records.filter(item => item.values.source === '参考底稿')
    const reference = references.length === 1 ? syllables(references[0].values.phonetics) : null
    if (!reference) {
      findings.push({ id: group, title: group, detail: '每组需一条有效参考底稿，音节示例 tong4 mei5。', value: '缺底稿', tone: 'warn' })
      continue
    }

    const candidates = records.flatMap(item => {
      if (item.values.source !== '口述样本') return []
      const sample = syllables(item.values.phonetics)
      if (!sample) {
        findings.push({ id: item.id, title: item.name, detail: '音节用空格分开，每节以声调数字结尾。', value: '转写格式', tone: 'warn' })
        return []
      }
      return [{ item, sample, distance: nearby(reference, sample, toneCost) }]
    })
    const allowed = candidates.filter(({ item }) => parameters.mode === '内部复听' || item.values.permission === '导览可用')
    allowed.sort((a, b) => a.distance - b.distance || a.item.name.localeCompare(b.item.name, 'zh-CN'))
    const best = allowed[0]
    if (best) marks.push({ label: group, value: best.distance, limit })
    if (!best || best.distance > limit + 1e-8) {
      findings.push({ id: group, title: group, detail: best ? best.item.name + ' · ' + best.item.note : '当前用途下没有可用的口述录音。', value: best ? best.distance.toFixed(2) + ' · 超限' : '缺样本', tone: 'warn' })
      continue
    }
    ready++
    findings.push({ id: group, title: group, detail: best.item.name + ' · ' + best.sample.join(' ') + ' · ' + best.item.note, value: best.distance.toFixed(2) + ' · 可择稿', tone: 'good' })
  }

  const conflicts = [...owners].filter(([, candidates]) => candidates.size > 1)
  for (const [term, candidates] of conflicts) {
    findings.push({ id: 'collision:' + term, title: term, detail: [...candidates].join('、') + '共享此写法，请在导览中同时读出地名和位置。', value: '核对指代', tone: 'warn' })
  }
  const shortage = groups.size - ready
  return {
    headline: shortage ? shortage + ' 组需补听' : ready ? ready + ' 组已有可择稿样本' : '等待选择地名样本',
    summary: '距离从每组参考底稿算起。不同基础音节和增删音节的代价均为 1。别称冲突单独列出。',
    metrics: [
      { label: '可择稿地名', value: ready + ' / ' + groups.size, detail: String(parameters.mode) },
      { label: '跨组冲突', value: String(conflicts.length), detail: '相同读音或别称' },
      { label: '最大容许差异', value: limit.toFixed(2), detail: '同音节变调代价 ' + toneCost },
    ],
    findings,
    plot: { title: '各地名的最小可用转写距离', unit: '加权差异', variant: 'range', marks },
  }
}
