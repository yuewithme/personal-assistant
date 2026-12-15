import type { TodoItem } from './ui/types/assistant'
import type { Reminder, VaultRecord, scheduleState } from '@assistant/core'
import type { createActions } from './main/actions'

export const shortcuts = { reminder: 'Ctrl+Alt+R', note: 'Ctrl+Alt+N' } as const
export type Mode = keyof typeof shortcuts
export type Target = { kind: 'project' | 'doc', id: string, name: string }
export const targetKey = (t: Target) => t.kind + ':' + t.id
export type Capture = { mode: Mode, category?: Category, text: string, target?: Target, source?: string, fromDoc?: string, at?:{date:string,time:string}, note?:string, energy?:TodoItem["energy"] }
export type Fork = { opId: string, deviceId: string, eventTimeMs: number, notifyTimeMs: number }
export type Task = Reminder & {
  state: ReturnType<typeof scheduleState>
  label: string
  forks: Fork[]
  origin?: string
}
export type Item = VaultRecord & { documents: string[], tasks: string[] }
export type MailConfig = { url: string, username: string, password: string }
export type Notice =
  | { type: 'changed' }
  | { type:'posted',id:string,text:string }
  | { type: 'file', path: string }
  | { type: 'open', mode: Mode, recent: Target[], start: number }
  | { type: 'receipt', target: Target, recordId: string, until: number, all: Target[] }

export type Actions = ReturnType<typeof createActions>
export type Bridge = { [K in keyof Actions]: (...args: Parameters<Actions[K]>) => Promise<Awaited<ReturnType<Actions[K]>>> }
  & { web?: boolean, onNotice: (fn: (notice: Notice) => void) => () => void }
export type Overview = Awaited<ReturnType<Bridge['overview']>>
export type Health = Awaited<ReturnType<Bridge['health']>>
export type DocumentData = Awaited<ReturnType<Bridge['openDoc']>>

export const quickActions = ['preview', 'capture', 'reassign', 'dismiss'] as const satisfies readonly (keyof Actions)[]
export const mainActions = ['overview', 'preview', 'capture', 'reassign', 'quick', 'complete', 'chooseTime',
  'search', 'openDoc', 'saveDoc', 'createDoc', 'openProject', 'favorite', 'appendRecord',
  'health', 'pair', 'revoke', 'mail', 'sync', 'workbench', 'saveWork', 'manage', 'restore', 'reschedule', 'attach', 'clearDemo', 'removeItem', 'editTask', 'copyBaseline','locateAsset','importExcel'] as const satisfies readonly (keyof Actions)[]

declare global {
  interface Window { assistant: Bridge }
}

export const categories = { reminder: '提醒', ledger: '直接入账', commitment: '人脉往来', inventory: '抽屉库存', note: '速记' }
export type Category = keyof typeof categories
export function classify(text: string): Category {
  if (/^(?:速记|笔记|记录一下)/.test(text)) return 'note'
  if (/抽屉|储物柜|收纳盒|库存/.test(text)) return 'inventory'
  if (/借走|借给|借了|答应|欠我|归还|还给/.test(text)) return 'commitment'
  if (/提醒|明天|待办|(?:\d|[一二三四五六七八九十])点/.test(text)) return 'reminder'
  if (/(?:花了?|消费|记账|支付|饭|餐|车费|买|¥|￥|\s)\s*\d+(?:\.\d+)?\s*(?:元|块)?$/.test(text)) return 'ledger'
  return 'reminder'
}
export function dateKey(t = Date.now()) {
  const d = new Date(t)
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
}
export function dayAfter(date: string, n: number) {
  const day = new Date(date+'T12:00:00')
  return dateKey(day.setDate(day.getDate()+n))
}
export const clock = (ms: number) => new Date(ms).toTimeString().slice(0,5)
export const media = (path:string) => (typeof window!=='undefined' && window.assistant?.web ? './media/' : 'vault-media://local/')+path.split('/').map(encodeURIComponent).join('/')
export type FileCommand = { action: 'folder'|'copy'|'move'|'rename'|'bind'|'locate'|'trash', id?:string, name?:string, target?:string }
