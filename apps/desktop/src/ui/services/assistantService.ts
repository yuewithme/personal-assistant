import {
  BitableRow,
  CommitmentItem,
  ContractRadarItem,
  DecisionCard,
  IdleSubscription,
  InventoryItem,
  LedgerCandidatePair,
  LedgerEntry,
  PersonProfile,
  PhoneStreamItem,
  ProjectItem,
  ProjectStep,
  RestTrayNotification,
  StepOwnerMode,
  TodoItem,
  WorkspaceFile,
  WorkspaceFolder,
} from '../types/assistant';
export interface AssistantStateSnapshot {
  todos: TodoItem[];
  decisions: DecisionCard[];
  projects: ProjectItem[];
  streamItems: PhoneStreamItem[];
  folders: WorkspaceFolder[];
  files: WorkspaceFile[];
  commitments: CommitmentItem[];
  people: PersonProfile[];
  ledgerEntries: LedgerEntry[];
  candidatePairs: LedgerCandidatePair[];
  subscriptions: IdleSubscription[];
  inventory: InventoryItem[];
  contracts: ContractRadarItem[];
  restTray: RestTrayNotification[];
  deviceHealth: { connected: boolean, connectionLabel: string, permissions: { ok: boolean }[] };
  demo: boolean;
  recentProjectIds: string[];
  recentFileIds: string[];
}

export function buildDesensitizedBaselineMarkdown(project: ProjectItem): {
  markdown: string;
  strippedSupersededCount: number;
  maskedSensitiveCount: number;
} {
  const validItems = project.briefItems.filter(
    (b) => b.tier !== 'SUPERSEDED' && b.tier !== 'E1_DISCUSSED'
  );
  const discussedItems = project.briefItems.filter((b) => b.tier === 'E1_DISCUSSED');
  const supersededItems = project.briefItems.filter((b) => b.tier === 'SUPERSEDED');
  const maskedSensitiveCount = project.briefItems.filter((b) => b.containsSensitive).length;

  const tierLabelMap: Record<string, string> = {
    E5_ACCEPTED: '已验收',
    E4_EXECUTED: '已执行',
    E3_ARTIFACT_VERIFIED: '凭证核验',
    E2_DECIDED: '已拍板',
    E1_DISCUSSED: '待定讨论',
    SUPERSEDED: '已作废',
  };

  const lines: string[] = [
    `# 项目事实基线：${project.name}`,
    `> 导出时间：${new Date().toLocaleDateString()} · 已自动脱敏并剔除 ${supersededItems.length} 条已推翻旧讨论`,
    '',
    '## 1. 当前客观状态',
    `- ${project.summaryText}`,
    `- 当前焦点节点：${project.currentNodeTitle}`,
    '',
    '## 2. 已确认有效结论',
    ...validItems.map((item) => {
      const text = item.containsSensitive && item.desensitizedStatement
        ? item.desensitizedStatement
        : item.statement;
      const ref = item.artifactRef ? `（来源：${item.artifactRef}）` : '';
      return `- **[${tierLabelMap[item.tier] || '已确认'}]**（${item.date}）${text}${ref}`;
    }),
    '',
    '## 3. 尚未定论 / 仅讨论项（切勿当作已完成）',
    ...(discussedItems.length > 0
      ? discussedItems.map((item) => `- [待定讨论] ${item.statement}`)
      : ['- 无']),
    '',
    '## 4. 当前阻塞点与下一步',
    ...(project.blockers.length > 0 ? project.blockers.map((b) => `- ${b}`) : ['- 暂无阻塞']),
  ];

  return {
    markdown: lines.join('\n')
      .replace(/(?:\+?86[\s-]?)?1[3-9]\d{9}/g,'[手机号]')
      .replace(/(?:sk-[\w-]+|(?:api[_ -]?key|secret|token|密钥|密码|Bearer)\s*[:=：]?\s*\S+)/gi,'[密钥]'),
    strippedSupersededCount: supersededItems.length,
    maskedSensitiveCount: maskedSensitiveCount,
  };
}
export function createNextProjectStep(
  project: ProjectItem,
  payload: {
    resultNote: string;
    nextTitle: string;
    ownerMode: StepOwnerMode;
    contactId?: string;
    contactName?: string;
    followUpTime?: string;
    evidenceLabel?: string;
  }
): ProjectItem {
  const ownerLabels: Record<StepOwnerMode, string> = {
    self: '我来做',
    waiting_other: payload.contactName ? `等别人 · ${payload.contactName}` : '等别人',
    secretary_prep: '让秘书后台先备料',
    check_later: '到时检查',
  };

  const updatedSteps: ProjectStep[] = project.steps.map((s) =>
    s.status === 'current'
      ? {
          ...s,
          status: 'done' as const,
          completedAt: '刚刚',
          resultNote: payload.resultNote.trim() || s.resultNote || '已完成本步',
        }
      : s
  );

  const nextStep: ProjectStep = {
    id: `step-${Date.now()}`,
    index: updatedSteps.length + 1,
    title: payload.nextTitle.trim(),
    status: 'current',
    ownerMode: payload.ownerMode,
    ownerLabel: ownerLabels[payload.ownerMode],
    contactId: payload.contactId,
    contactName: payload.contactName,
    followUpTime: payload.followUpTime || undefined,
    evidences: payload.evidenceLabel
      ? [{ id: `ev-${Date.now()}`, label: payload.evidenceLabel, type: 'doc' }]
      : [],
  };

  const doneCount = updatedSteps.filter((s) => s.status === 'done').length;
  const status = payload.ownerMode === 'waiting_other' ? 'waiting' : 'active';
  const waitingPart =
    payload.ownerMode === 'waiting_other'
      ? ` · 正在等${payload.contactName || '对方'}${payload.followUpTime ? ` ${payload.followUpTime}` : ''}回复`
      : payload.followUpTime
        ? ` · 计划 ${payload.followUpTime} 推进`
        : '';

  return {
    ...project,
    status,
    statusColor: status === 'waiting' ? 'amber' : 'emerald',
    currentNodeTitle: nextStep.title,
    summaryText: `已走过 ${doneCount} 步 · 当前节点：${nextStep.title}${waitingPart}`,
    steps: [...updatedSteps, nextStep],
  };
}

import { dateKey, dayAfter } from '../../shared'

export const crmKeys = ['people','commitments','ledgerEntries','candidatePairs','subscriptions','inventory','contracts','restTray'] as const
export type CRM = Pick<AssistantStateSnapshot,typeof crmKeys[number]>
export type WorkChange = Partial<CRM & Pick<AssistantStateSnapshot,'projects'|'files'|'folders'|'recentProjectIds'|'recentFileIds'>> & {
  removed?: Partial<Record<keyof CRM,string[]>>
}
export function emptyState(): AssistantStateSnapshot {
  return {demo:false, deviceHealth:{connected:false,connectionLabel:'尚未配对',permissions:[]},
    people:[],commitments:[],ledgerEntries:[],candidatePairs:[],subscriptions:[],inventory:[],contracts:[],restTray:[],
    projects:[],files:[],folders:[],todos:[],streamItems:[],decisions:[],recentFileIds:[],recentProjectIds:[]}
}
export function visibleTodos(todos:TodoItem[], tab:string, selected=dateKey(), today=dateKey()) {
  return todos.filter(t=> !t.completed && (tab==='all' || (tab==='today'?
    t.dateStr===selected || (selected===today && !!t.dateStr && t.dateStr<today):
    tab==='unscheduled'?!t.dateStr:t.energy===tab)))
    .sort((a,b)=>(a.dateStr||'9999').localeCompare(b.dateStr||'9999') || (a.eventTime??'').localeCompare(b.eventTime??''))
}
export function decisionsFor(s:AssistantStateSnapshot):DecisionCard[] {
  const cards:DecisionCard[]=[]
  for(const todo of s.todos.filter(t=>!t.completed)) {
    if(todo.forks?.length) {
      const [a,b]=todo.forks
      const option=(f:typeof a)=>({label:f.deviceId,timeStr:new Date(f.eventTimeMs).toLocaleString('zh-CN'),detail:f.opId})
      cards.push({id:todo.id,title:todo.title,kind:'offline_conflict',todoId:todo.id,projectId:todo.projectId??'',projectName:todo.projectName??'',
        phoneActiveSchedule:todo.actual?new Date(todo.actual).toLocaleString('zh-CN'):'未确认',pcOption:option(a),phoneOption:option(b)})
    } else if((todo.deferCount??0)>=3&&!todo.title.startsWith('先做 10 分钟 · ')) cards.push({id:todo.id,kind:'gentle_relief',todoId:todo.id,title:todo.title,deferCount:todo.deferCount!,message:'要拆成小步吗？'})
  }
  for(const p of s.projects) for(const d of p.drafts) if(d.status==='pending') cards.push({id:d.id,kind:'draft_ready',draftId:d.id,title:d.title,summary:d.summary,projectId:p.id,projectName:p.name})
  for(const b of s.candidatePairs) if(b.status==='pending') cards.push({id:b.id,kind:'bill',title:b.merchant+' · ¥'+b.amount})
  for(const c of s.contracts) if(!c.acknowledged && c.daysLeftToNotify<=7) cards.push({id:c.id,kind:'contract',title:c.title+' · '+c.noticeRule})
  for(const sub of s.subscriptions) if(!sub.handled && sub.unusedDays>0 && (sub.renewDate?sub.renewDate<=dayAfter(dateKey(),7):sub.renewInDays<=7))
    cards.push({id:sub.id,kind:'subscription',title:sub.name+' · 已闲置 '+sub.unusedDays+' 天'})
  return cards
}