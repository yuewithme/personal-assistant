import type { Reminder, VaultRecord, scheduleState } from '@assistant/core'
import type { createActions } from './main/actions'

export const shortcuts = { reminder: 'Ctrl+Alt+R', note: 'Ctrl+Alt+N' } as const
export const mask = (value: string, visible = false, privateText = false) => visible ? value : privateText ? '私密内容已隐藏' : value
  .replace(/(?:[¥￥$]\s*[\d,.]+|[\d,.]+\s*(?:元|块钱|万元|人民币)|(?:金额|余额|报价|支付|花费)[：:\s]*[\d,.]+)/g, '¥***')
  .replace(/(?:私密|敏感)备注[：:]?[^\n]+/g, '私密备注 · 已隐藏')
export type Mode = keyof typeof shortcuts
export type Target = { kind: 'project' | 'doc', id: string, name: string }
export const targetKey = (t: Target) => t.kind + ':' + t.id
export type Capture = { mode: Mode, text: string, target?: Target, source?: string, fromDoc?: string }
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
  | { type: 'file', path: string }
  | { type: 'lock', locked: boolean }
  | { type: 'open', mode: Mode, recent: Target[], start: number }
  | { type: 'receipt', target: Target, recordId: string, until: number, all: Target[] }

export type Actions = ReturnType<typeof createActions>
export type Bridge = { [K in keyof Actions]: (...args: Parameters<Actions[K]>) => Promise<Awaited<ReturnType<Actions[K]>>> }
  & { onNotice: (fn: (notice: Notice) => void) => () => void }
export type Overview = Awaited<ReturnType<Bridge['overview']>>
export type Health = Awaited<ReturnType<Bridge['health']>>
export type DocumentData = Awaited<ReturnType<Bridge['openDoc']>>

export const quickActions = ['preview', 'capture', 'reassign', 'dismiss'] as const satisfies readonly (keyof Actions)[]
export const mainActions = ['overview', 'preview', 'capture', 'reassign', 'quick', 'complete', 'chooseTime',
  'search', 'openDoc', 'saveDoc', 'createDoc', 'openProject', 'favorite', 'appendRecord',
  'health', 'pair', 'revoke', 'mail', 'sync', 'privacy'] as const satisfies readonly (keyof Actions)[]

declare global {
  interface Window { assistant: Bridge }
}
