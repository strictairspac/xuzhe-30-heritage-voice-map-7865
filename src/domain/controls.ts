import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'tone', label: '同音节变调代价', type: 'number', min: 0, max: 1 },
  { key: 'limit', label: '择稿最大距离', type: 'number', min: 0, max: 12 },
  { key: 'mode', label: '用途', type: 'select', options: ['导览制作', '内部复听'] },
]

export const scenarios: Scenario[] = [
  { name: '导览试读', description: '允许轻微变调，仅择有导览许可的录音。', values: { tone: 0.25, limit: 0.5, mode: '导览制作' } },
  { name: '严格声调比对', description: '任何声调差异都要求重新复听。', values: { tone: 0.6, limit: 0, mode: '导览制作' } },
  { name: '内部方言复听', description: '纳入内部授权样本，比较音节省略。', values: { tone: 0.3, limit: 1.4, mode: '内部复听' } },
]
