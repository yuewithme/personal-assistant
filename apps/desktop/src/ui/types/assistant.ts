export type NavRoute =
  | { type: 'today' }
  | { type: 'stream' }
  | { type: 'commitments' }
  | { type: 'ledger' }
  | { type: 'favorites' }
  | { type: 'recent' }
  | { type: 'devices' }
  | { type: 'project'; projectId: string }
  | { type: 'file'; fileId: string };

export type PhoneReceiptStatus =
  | 'exact'
  | 'pending_sync'
  | 'approx_degraded'
  | 'permission_denied'
  | 'fired_dismissed'
  | 'unscheduled';

export type TodoEnergyType = 'low_20m' | 'deep_work' | 'normal';

export interface TodoItem {
  id: string;
  title: string;
  completed: boolean;
  dateStr: string; // e.g., '2026-12-13', '' if unscheduled
  eventTime?: string; // e.g., '15:00'
  remindTime?: string; // e.g., '14:40'
  receiptStatus: PhoneReceiptStatus;
  receiptLabel: string;
  energy: TodoEnergyType;
  projectId?: string;
  projectName?: string;
  streamItemId?: string;
  documentId?: string;
  documentTitle?: string;
  anchorQuote?: string;
  deferCount?: number;
  completedOn?: string;
  head?: string;
  scheduled?: string | null;
  actual?: number | null;
  forks?: import('../../shared').Fork[];
  deferredTo?: string;
  note?: string;
}

export interface ConflictDecision {
  id: string;
  kind: 'offline_conflict';
  title: string;
  projectId: string;
  projectName: string;
  todoId: string;
  phoneActiveSchedule: string;
  pcOption: { label: string; timeStr: string; detail: string };
  phoneOption: { label: string; timeStr: string; detail: string };
  resolvedChoice?: 'pc' | 'phone';
}

export interface DraftReadyDecision {
  id: string;
  kind: 'draft_ready';
  title: string;
  summary: string;
  projectId: string;
  projectName: string;
  draftId: string;
  resolved?: boolean;
}

export interface GentleReliefDecision {
  id: string;
  kind: 'gentle_relief';
  title: string;
  deferCount: number;
  message: string;
  todoId: string;
  resolvedAction?: 'split' | 'snooze_month' | 'drop';
}

export type DecisionCard =
  | ConflictDecision
  | DraftReadyDecision
  | GentleReliefDecision
  | { id:string, kind:'bill'|'contract'|'subscription', title:string };

export type StepOwnerMode = 'self' | 'waiting_other' | 'secretary_prep' | 'check_later';

export interface ProjectStep {
  reminderId?: string;
  commitmentId?: string;
  id: string;
  index: number;
  title: string;
  status: 'done' | 'current' | 'pending_next';
  ownerMode: StepOwnerMode;
  ownerLabel: string;
  contactId?: string;
  contactName?: string;
  completedAt?: string;
  resultNote?: string;
  followUpTime?: string;
  evidences: Array<{
    id: string;
    label: string;
    type: 'photo' | 'doc' | 'quote' | 'stream';
    targetFileId?: string;
    targetStreamId?: string;
    hash?: string;
  }>;
}

export type EvidenceTier =
  | 'E1_DISCUSSED'
  | 'E2_DECIDED'
  | 'E3_ARTIFACT_VERIFIED'
  | 'E4_EXECUTED'
  | 'E5_ACCEPTED'
  | 'SUPERSEDED';

export interface BriefEvidenceItem {
  id: string;
  tier: EvidenceTier;
  statement: string;
  date: string;
  artifactRef?: string;
  fileHash?: string;
  supersededBy?: string;
  containsSensitive?: boolean;
  desensitizedStatement?: string;
}

export interface InboxDraftItem {
  id: string;
  projectId: string;
  title: string;
  createdAt: string;
  sourceNote: string;
  status: 'pending' | 'adopted' | 'archived';
  summary: string;
  candidates: Array<{
    name: string;
    price: string;
    voltage: string;
    current: string;
    stock: string;
    verdict: string;
  }>;
}

export interface ProjectProcurement {
  totalQuote: number;
  paidDeposit: number;
  remainingBalance: number;
  balanceTriggerNote: string;
  reminderId?: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  status: 'active' | 'waiting' | 'planning' | 'completed';
  statusColor: 'emerald' | 'amber' | 'slate';
  summaryText: string;
  currentNodeTitle: string;
  waitingHint?: string;
  starred: boolean;
  lastVisitedAt: string;
  procurement?: ProjectProcurement;
  steps: ProjectStep[];
  briefItems: BriefEvidenceItem[];
  blockers: string[];
  drafts: InboxDraftItem[];
}

export type StreamSourceType =
  | 'wechat_burst'
  | 'study_note'
  | 'voice_memo'
  | 'clipboard'
  | 'web_clip';

export interface MockChatScreenshot {
  id: string;
  time: string;
  chatName: string;
  messages: Array<{ sender: 'me' | 'other'; name?: string; text: string; isQuote?: boolean }>;
}

export interface PhoneStreamItem {
  id: string;
  sourceType: StreamSourceType;
  sourceLabel: string;
  timestamp: string;
  dateStr: string;
  projectId?: string;
  projectName?: string;
  spokenNote?: string;
  asset?: string;
  audio?: string;
  group?: string;
  archived?: boolean;
  tasks?: string[];
  ocrText?: string;
  ocrMode?: '充电空闲识别' | '即时识别';
  screenshots?: MockChatScreenshot[];
  audioDurationSec?: number;
  audioFileName?: string;
  properNouns?: string[];
  webTitle?: string;
  webUrl?: string;
  webSummary?: string;
  linkedDocIds: Array<{ id: string; title: string }>;
  convertedDocId?: string;
}

export type FileKind = 'md' | 'bitable' | 'xlsx';

export interface WorkspaceFolder {
  id: string;
  name: string;
  expanded: boolean;
  parentId?: string;
}

export interface BitableRow {
  id: string;
  title: string;
  vendorOrPlace: string;
  status: '待联系' | '比价中' | '已付订金' | '待验收' | '已确认';
  amount: number;
  keyDate: string;
  linkedReminderId?: string;
  linkedReminderTitle?: string;
  linkedDocId?: string;
  linkedDocTitle?: string;
  evidenceNote: string;
  notes: string;
}

export interface SpreadsheetCellStyle {
  bg?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: 'left' | 'center' | 'right';
  vAlign?: 'top' | 'middle' | 'bottom';
  fontSize?: number;
  fontFamily?: string;
  wrap?: boolean;
  numFormat?: 'general' | 'currency' | 'percent';
  decimals?: number;
}

export interface SpreadsheetMerge {
  startRow: number; // 0-indexed into sheet.rows
  endRow: number;
  startCol: number; // 0-indexed into sheet.columns
  endCol: number;
}

export interface SpreadsheetSheet {
  id: string;
  name: string;
  columns: string[]; // Column labels e.g. ['A', 'B', 'C', 'F', 'G', 'H', 'I', 'J', 'K']
  colWidths?: Record<string, number>;
  freezeCols?: number; // Number of frozen left columns (e.g. 3 for A-C)
  merges?: SpreadsheetMerge[];
  comments?: Record<string, string>; // key: `${rowIdx}:${colIdx}`
  rows: Array<{
    id: string;
    height?: number;
    cells: Record<string, string>;
    formulas?: Record<string, string>;
    styles?: Record<string, SpreadsheetCellStyle>;
  }>;
}

export interface WorkspaceFile {
  id: string;
  folderId: string;
  folderName: string;
  name: string;
  kind: FileKind;
  starred: boolean;
  updatedAt: string;
  projectId?: string;
  projectName?: string;
  // For md
  markdownContent?: string;
  rich?: {blocks:unknown[], parts:string[]};
  externalDiskContent?: string;
  linkedStreamIds?: string[];
  base?: import('../../bitable').Base;
  workbook?: import('@univerjs/presets').IWorkbookData;
  // Legacy input for upgrading existing files and examples.
  bitableRows?: BitableRow[];
  // For xlsx
  sheets?: SpreadsheetSheet[];
  path?: string;
  version?: string;
}

export interface CommitmentItem {
  reminderId?: string;
  stepId?: string;
  id: string;
  direction: 'i_owe' | 'waiting_on';
  personId: string;
  personName: string;
  title: string;
  dueLabel: string;
  projectId?: string;
  projectName?: string;
  status: 'open' | 'done';
  followUpDraft?: string;
  contextNote: string;
}

export type RelationshipCircle = '工匠与服务' | '同事与合作' | '生活与房东' | '亲友与人情';

export interface PersonProfile {
  id: string;
  name: string;
  role: string;
  circle: RelationshipCircle;
  resources: string;
  contactInfo: string;
  lastContacted: string;
  cadenceHint: string;
  communicationPref: string;
  deliveryPatternHint?: string;
  privateNote: string;
  lentOrBorrowed: Array<{ item: string; direction: 'lent' | 'borrowed'; note: string }>;
  financialHistory: Array<{ date: string; desc: string; amount: number }>;
  lifeHooks: string[];
}

export interface LedgerCandidatePair {
  id: string;
  time: string;
  amount: number;
  sourceA: { channel: string; rawText: string; time: string };
  sourceB: { channel: string; rawText: string; time: string };
  merchant: string;
  status: 'pending' | 'merged' | 'split';
}

export interface LedgerEntry {
  id: string;
  time: string;
  merchant: string;
  category: string;
  amount: number;
  type: 'expense' | 'refund' | 'internal_excluded';
  channel: string;
  verified: boolean;
}

export interface IdleSubscription {
  id: string;
  name: string;
  unusedDays: number;
  renewInDays: number;
  renewDate?: string;
  amount: number;
  cycle: string;
  handled: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  keywords: string[];
  quantity: string;
  location: string;
  lastChecked: string;
}

export interface ContractRadarItem {
  id: string;
  title: string;
  daysLeftToNotify: number;
  noticeRule: string;
  deadlineDate: string;
  amountNote: string;
  acknowledged: boolean;
}

export interface RestTrayNotification {
  id: string;
  time: string;
  title: string;
  source: string;
  priority: 'low' | 'medium';
  read: boolean;
  route?: NavRoute;
  target?: string;
}

