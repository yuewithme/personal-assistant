import type { AssistantStateSnapshot } from '../../../../desktop/src/ui/services/assistantService'
import type { PhoneStreamItem, TodoItem } from '../../../../desktop/src/ui/types/assistant'

export type { WorkspaceFile, ProjectItem, PersonProfile, CommitmentItem, LedgerCandidatePair } from '../../../../desktop/src/ui/types/assistant'
export type MainTabId = '今天' | '收集流' | '资料' | '管家'
export type ScenarioId = 'App' | '小组件' | '截屏浮层' | '通知'
export type Page = { tab: MainTabId, project?: string, file?: string, section?: string }
export type Sheet =
  | { kind: '连接' | '搜索' }
  | { kind: '录音', photos?: ScreenshotAsset[], note?: string }
  | { kind: '待办' | '改期' | '记录' | '名片' | '往来' | '物品' | '账单' | '追加' | '文末' | '派生', id: string }
  | { kind: '归属', id: string, target: 'todos' | 'streamItems' }
  | { kind: '状态' | '表格记录', id: string, row: string }

export interface ScreenshotAsset {
  id: string
  template?: 'quote_sheet' | 'board_chat' | 'deposit_term' | 'site_measure' | 'property_notice'
  caption: string
  timestamp: string
  src?: string
}
export interface Reminder extends TodoItem {
  eventTimeMs: number | null
  notifyTimeMs: number | null
}
export interface Entry extends PhoneStreamItem {
  photos?: ScreenshotAsset[]
  capturedAt: number
}
export const permissions = {
  notifications: '到期通知',
  exactAlarm: '精确闹钟',
  notificationListener: '通知使用权',
  batteryUnrestricted: '后台运行',
}
export type Library = Pick<AssistantStateSnapshot,'projects'|'folders'|'files'|'people'|'commitments'|'inventory'|'candidatePairs'> & {
  ledgerEntries: (AssistantStateSnapshot['ledgerEntries'][number] & {dateStr:string})[]
  todos: Reminder[]
  streamItems: Entry[]
  connected: boolean
  permissions: Record<keyof typeof permissions, boolean>
  pauseUntil: number
  removed: string[]
}
