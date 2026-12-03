import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  { key: 'phonetics', label: '转写音节', type: 'text' },
  { key: 'alias', label: '口述别称', type: 'text' },
  { key: 'source', label: '用音角色', type: 'select', options: ['参考底稿', '口述样本'] },
  { key: 'permission', label: '引用许可', type: 'select', options: ['导览可用', '仅内部复听'] },
]

export const seedRecords: Item[] = [
  { id: 'r01', name: '塘尾埠底稿', group: '塘尾埠', values: { phonetics: 'tong4 mei5 bou6', alias: '塘埠', source: '参考底稿', permission: '仅内部复听' }, note: '资料册 T-1' },
  { id: 'r02', name: '塘尾埠录音 T-14', group: '塘尾埠', values: { phonetics: 'tong4 mei3 bou6', alias: '塘埠', source: '口述样本', permission: '导览可用' }, note: '复听 00:12' },
  { id: 'r03', name: '塘尾埠录音 T-18', group: '塘尾埠', values: { phonetics: 'tong4 bou6', alias: '尾埠', source: '口述样本', permission: '仅内部复听' }, note: '复听 00:07' },
  { id: 'r04', name: '石井巷底稿', group: '石井巷', values: { phonetics: 'sek6 zeng2 hong6', alias: '井巷', source: '参考底稿', permission: '仅内部复听' }, note: '资料册 S-4' },
  { id: 'r05', name: '石井巷录音 S-09', group: '石井巷', values: { phonetics: 'sek6 zeng2 hong6', alias: '井巷', source: '口述样本', permission: '导览可用' }, note: '复听 00:22' },
  { id: 'r06', name: '纸坊口底稿', group: '纸坊口', values: { phonetics: 'zi2 fong4 hau2', alias: '井巷', source: '参考底稿', permission: '仅内部复听' }, note: '别称与石井巷重名' },
  { id: 'r07', name: '纸坊口录音 Z-06', group: '纸坊口', values: { phonetics: 'zi3 fong4 hau2', alias: '纸口', source: '口述样本', permission: '导览可用' }, note: '复听 00:16' },
]
