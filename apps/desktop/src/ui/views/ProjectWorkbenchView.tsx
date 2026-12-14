import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FileCheck2,
  FileText,
  FolderArchive,
  GitBranch,
  Link2,
  PackageCheck,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { SensitiveValue } from '../components/SensitiveValue';
import { useAssistant } from '../context/AssistantContext';
import { buildDesensitizedBaselineMarkdown } from '../services/assistantService';
import { EvidenceTier, ProjectStep, StepOwnerMode } from '../types/assistant';

const EVIDENCE_TIER_LABELS: Record<EvidenceTier, string> = {
  E5_ACCEPTED: '已验收',
  E4_EXECUTED: '已执行',
  E3_ARTIFACT_VERIFIED: '凭证核验',
  E2_DECIDED: '已拍板',
  E1_DISCUSSED: '待定讨论',
  SUPERSEDED: '已作废',
};

function EvidenceTierBadge({ tier }: { tier: EvidenceTier }) {
  const styles: Record<EvidenceTier, string> = {
    E5_ACCEPTED: 'bg-[#EBF5F2] text-[#137660] border-[#B8DCD1]',
    E4_EXECUTED: 'bg-[#EEF3F9] text-[#35547A] border-[#C9D9EC]',
    E3_ARTIFACT_VERIFIED: 'bg-[#F0F7F4] text-[#1A6B58] border-[#CBE3DA]',
    E2_DECIDED: 'bg-[#F4F6F2] text-[#3F4843] border-[#D8DDD5]',
    E1_DISCUSSED: 'bg-[#FDF6E7] text-[#9A5B13] border-[#F0D9A8]',
    SUPERSEDED: 'bg-[#F2F3F1] text-[#7B857F] border-[#E0E3DD]',
  };
  return (
    <span
      className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${styles[tier]}`}
    >
      {EVIDENCE_TIER_LABELS[tier]}
    </span>
  );
}

export function ProjectWorkbenchView({ projectId }: { projectId: string }) {
  const {
    state,
    navigate,
    openContactDrawer,openQuickCreate,saveEvidence,flush,setProcurement,highlightId,
    advanceProjectStep,
    updateProjectStep,
    deleteProjectStep,
    addBriefEvidence,
    supersedeBriefEvidence,
    deleteBriefEvidence,
    addProjectBlocker,
    deleteProjectBlocker,
    pauseProjectNextStep,
    completeProject,
    adoptDraftToProject,
    archiveDraft,
    showToast,
  } = useAssistant();

  const project = state.projects.find((p) => p.id === projectId);
  const [activeTab, setActiveTab] = useState<'timeline' | 'brief' | 'drafts' | 'materials'>('timeline');
  const [expandingStepId, setExpandingStepId] = useState<string | null>(null);
  const [editingStep, setEditingStep] = useState<ProjectStep | null>(null);
  const [supersededExpanded, setSupersededExpanded] = useState(false);
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [copiedPack, setCopiedPack] = useState(false);

  // Add Brief Evidence & Blocker inline forms
  const [showAddEvidence, setShowAddEvidence] = useState(false);
  const [evDraft, setEvDraft] = useState<{
    tier: EvidenceTier;
    statement: string;
    artifactRef: string;
  }>({ tier: 'E2_DECIDED', statement: '', artifactRef: '' });
  const [newBlockerText, setNewBlockerText] = useState('');

  // Inline "接上下一步" form state
  const [resultNote, setResultNote] = useState('');
  const [nextTitle, setNextTitle] = useState('');
  const [ownerMode, setOwnerMode] = useState<StepOwnerMode>('self');
  const [contactId,setContactId]=useState('')
  const [followUpTime,setFollowUpTime]=useState('')
  const [editingCosts,costs]=useState(false)
  useEffect(()=>{
    if(highlightId&&highlightId!==projectId)setActiveTab('brief')
  },[highlightId])
  const materials=state.files.filter(f=>f.projectId===projectId)
  const records=state.streamItems.filter(r=>r.projectId===projectId)
  useEffect(()=>{
    const paste=(e:ClipboardEvent)=>{
      const step=project?.steps.find(s=>s.id===expandingStepId)??project?.steps.find(s=>s.status==='current')
      if(step && e.clipboardData?.files.length) {
        e.preventDefault()
        for(const file of Array.from(e.clipboardData.files)) void saveEvidence(projectId,step.id,file)
      }
    }
    document.addEventListener('paste',paste)
    return ()=>document.removeEventListener('paste',paste)
  },[project,expandingStepId])
  const [evidenceLabel, setEvidenceLabel] = useState('');
  const nextInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setExpandingStepId(null);
    setActiveTab('timeline');
  }, [projectId]);

  useEffect(() => {
    if (expandingStepId) {
      window.setTimeout(() => nextInputRef.current?.focus(), 60);
    }
  }, [expandingStepId]);

  if (!project) {
    return (
      <div className="p-8 text-center text-[14px] text-[#7B857F]">
        未找到该项目，请从左侧项目列表选择。
      </div>
    );
  }

  const selectedContact = state.people.find((p) => p.id === contactId);
  const validBrief = project.briefItems.filter(
    (b) => b.tier !== 'E1_DISCUSSED' && b.tier !== 'SUPERSEDED'
  );
  const discussedBrief = project.briefItems.filter((b) => b.tier === 'E1_DISCUSSED');
  const supersededBrief = project.briefItems.filter((b) => b.tier === 'SUPERSEDED');
  const pendingDraftsCount = project.drafts.filter((d) => d.status === 'pending').length;

  const packed = packModalOpen ? buildDesensitizedBaselineMarkdown(project):null;

  const handleSaveNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nextTitle.trim()) return;
    if(ownerMode==='waiting_other'&&(!contactId||!followUpTime.trim()))return showToast('请选择联系人并填写跟进时间')
    advanceProjectStep(project.id, {
      resultNote,
      nextTitle,
      ownerMode,
      contactId: ownerMode === 'waiting_other' ? contactId : undefined,
      contactName: ownerMode === 'waiting_other' ? selectedContact?.name : undefined,
      followUpTime,
      evidenceLabel: evidenceLabel.trim() || undefined,
    });
    setExpandingStepId(null);
    setResultNote('');
    setNextTitle('');setContactId('');setFollowUpTime('');
    setEvidenceLabel('');
  };

  const handleCopyBaseline = async () => {
    await flush();await window.assistant.copyBaseline(project.id)
    setCopiedPack(true);
    showToast('已复制脱敏事实基线，可直接粘贴发给新对话或协作者');
    window.setTimeout(() => setCopiedPack(false), 2000);
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="max-w-[1060px] mx-auto space-y-5">
        {/* Project Header (NO fake percentage bar!) */}
        <section className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[12px] text-[#6B7670]">
                <span>动态项目工作台</span>
                <span>·</span>
                <span>
                  {project.status === 'completed'
                    ? '已结项归档'
                    : project.status === 'waiting'
                      ? '等待外部回复中'
                      : '自主推进中'}
                </span>
              </div>
              <h1 className="text-[20px] font-semibold tracking-tight text-[#1C211E] mt-1">
                {project.name}
              </h1>
              <p className="text-[13.5px] text-[#3F4843] mt-1.5 leading-relaxed">
                {project.summaryText}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPackModalOpen(true)}
              className="px-3.5 py-2 rounded-lg border border-[#C4E0D8] bg-[#EBF5F2] hover:bg-[#DFEFEA] text-[#137660] text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>一键打包脱敏事实基线</span>
            </button>
          </div>

          {project.status!=='completed'&&<button className="chip" onClick={()=>costs(!editingCosts)}>{project.procurement?'调整采购金额':'＋ 记录采购金额'}</button>}
          {editingCosts&&<form className="flex flex-wrap gap-3 text-xs" onSubmit={e=>{
            e.preventDefault()
            const data=new FormData(e.currentTarget)
            const total=Number(data.get('total')),paid=Number(data.get('paid'))
            if(paid>total)return showToast('订金不能高于报价')
            setProcurement(project.id,total,paid);costs(false)
          }}>
            <label>约定报价 <input required type="number" name="total" step="0.01" min="0" className="field" defaultValue={project.procurement?.totalQuote}/></label>
            <label>已付订金 <input required type="number" name="paid" step="0.01" min="0" className="field" defaultValue={project.procurement?.paidDeposit??0}/></label>
            <button className="chip">保存金额</button>
          </form>}
          {project.procurement && (
            <div className="pt-3.5 border-t border-[#ECEFE9] flex flex-wrap items-center justify-between gap-3 bg-[#FAFBF9] -mx-5 -mb-5 px-5 py-3 rounded-b-xl text-[12.5px]">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#737E78]">约定总报价</span>
                  <SensitiveValue value={project.procurement.totalQuote} className="font-semibold" />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#737E78]">已付订金</span>
                  <SensitiveValue value={project.procurement.paidDeposit} className="font-semibold" />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#737E78]">待付尾款</span>
                  <SensitiveValue value={project.procurement.remainingBalance} className="font-semibold" />
                </div>
              </div>
              <span className="text-[12px] text-[#137660] font-medium">
                [{project.procurement.balanceTriggerNote}]
              </span>
            </div>
          )}
        </section>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-1 border-b border-[#E5E7E2]">
          {[
            { id: 'timeline' as const, label: '动态流程轴', icon: GitBranch, count: project.steps.length },
            { id: 'brief' as const, label: '活交接单', icon: FileCheck2, count: validBrief.length },
            { id: 'drafts' as const, label: '备料草稿舱', icon: FolderArchive, count: pendingDraftsCount },
            {id:'materials' as const,label:'项目资料',icon:FolderArchive,count:materials.length+records.length},
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-[13px] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#137660] text-[#137660] font-semibold'
                    : 'border-transparent text-[#636E68] hover:text-[#1C211E]'
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className="font-mono tabular-nums text-[11px] text-[#7B857F]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Dynamic Step Timeline */}
        {activeTab==='materials'&&<section className="paper">
          <div className="mb-3">{(['md','bitable','xlsx'] as const).map((k,i)=><button className="chip" key={k} onClick={()=>openQuickCreate(k)}>＋ {['文档','多维表格','电子表格'][i]}</button>)}</div>
          {materials.map(f=><button className="entry" key={f.id} onClick={()=>navigate({type:'file',fileId:f.id})}>{f.name} · {f.folderName}</button>)}
          {records.map(r=><button className="entry" key={r.id} onClick={()=>navigate({type:'stream'},r.id)}>{r.sourceLabel} · {r.spokenNote||r.ocrText||r.timestamp}</button>)}
          {!materials.length&&!records.length&&<span>可将资料拖到左侧项目名称上</span>}
        </section>}
        {activeTab === 'timeline' && (
          <div className="space-y-3">
            {project.steps.map((step) => {
              const resume=step===project.steps.at(-1)&&project.status!=='completed'&&!project.steps.some(s=>s.status==='current')
              const isCurrent = step.status === 'current'||resume;
              const isExpanded = expandingStepId === step.id;

              return (
                <div
                  key={step.id} onDragOver={e=>e.preventDefault()} onDrop={e=>{
                    e.preventDefault()
                    for(const file of Array.from(e.dataTransfer.files)) void saveEvidence(projectId,step.id,file)
                  }}
                  className={`bg-white rounded-xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-[#137660]/45 shadow-[0_2px_8px_rgba(19,118,96,0.06)]'
                      : 'border-[#E5E7E2]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className={`w-6 h-6 rounded-full text-[11.5px] font-mono tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${
                          step.status === 'done'
                            ? 'bg-[#EBF5F2] text-[#137660]'
                            : isCurrent
                              ? 'bg-[#137660] text-white font-semibold'
                              : 'bg-[#F0F2EE] text-[#6B7670]'
                        }`}
                      >
                        {step.status === 'done' ? <Check className="w-3.5 h-3.5" /> : step.index}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#737E78]">
                          <span className={isCurrent ? 'text-[#137660] font-medium' : ''}>
                            {isCurrent
                              ? '当前推进节点'
                              : step.status === 'done'
                                ? `已完成 · ${step.completedAt || ''}`
                                : '待接力节点'}
                          </span>
                          <span>·</span>
                          <span>{step.ownerLabel}</span>
                          {step.followUpTime && (
                            <>
                              <span>·</span>
                              <span className="text-[#9A5B13] font-medium">
                                跟进点：{step.followUpTime}
                              </span>
                            </>
                          )}
                          {step.contactId && step.contactName && (
                            <>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => openContactDrawer(step.contactId!)}
                                className="text-[#137660] hover:underline cursor-pointer"
                              >
                                查看{step.contactName}底牌
                              </button>
                            </>
                          )}
                        </div>

                        <h3 className="text-[14.5px] font-semibold text-[#1C211E] mt-1">
                          {step.title}
                        </h3>

                        {step.resultNote && (
                          <p className="text-[13px] text-[#515B55] mt-1.5 leading-relaxed">
                            {step.resultNote}
                          </p>
                        )}

                        {step.evidences.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            {step.evidences.map((ev) => (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => {
                                  if (ev.targetFileId) {
                                    navigate({ type: 'file', fileId: ev.targetFileId });
                                  } else if(ev.targetStreamId) navigate({type:'stream'},ev.targetStreamId)
                                  else {
                                    showToast(`凭证已留档：${ev.label}`);
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F6F8F5] border border-[#E2E6DF] text-[11.5px] text-[#3F4843] hover:border-[#137660]/50 hover:text-[#137660] transition-colors cursor-pointer"
                              >
                                <Link2 className="w-3 h-3 shrink-0" />
                                <span>{ev.label}</span>
                                {ev.hash && (
                                  <span className="text-[10.5px] text-[#8E9892]">· 已留证</span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingStep(editingStep?.id === step.id ? null : { ...step })
                        }
                        className="p-1.5 rounded-md text-[#86918B] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                        title="编辑此步骤"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => deleteProjectStep(project.id, step.id)}
                          className="p-1.5 rounded-md text-[#86918B] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                          title="删除此步骤"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isCurrent && !isExpanded && (
                        <button
                          type="button"
                          onClick={() => setExpandingStepId(step.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{resume?'接上下一步':'✓ 完成本步'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Edit Step Form */}
                  {editingStep?.id === step.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editingStep.title.trim()) return;
                        updateProjectStep(project.id, step.id, {
                          title: editingStep.title.trim(),
                          resultNote: editingStep.resultNote || undefined,
                          followUpTime: editingStep.followUpTime || undefined,
                        });
                        setEditingStep(null);
                      }}
                      className="mt-3 pt-3 border-t border-[#ECEFE9] space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          value={editingStep.title}
                          onChange={(e) =>
                            setEditingStep({ ...editingStep, title: e.target.value })
                          }
                          placeholder="步骤标题"
                          className="sm:col-span-2 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                        />
                        <input
                          value={editingStep.followUpTime ?? ''}
                          onChange={(e) =>
                            setEditingStep({ ...editingStep, followUpTime: e.target.value })
                          }
                          placeholder="跟进时间（可选）"
                          className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={editingStep.resultNote ?? ''}
                          onChange={(e) =>
                            setEditingStep({ ...editingStep, resultNote: e.target.value })
                          }
                          placeholder="结果备注（可选）"
                          className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingStep(null)}
                          className="px-2.5 h-8 rounded border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="px-3 h-8 rounded bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                        >
                          保存
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Smooth Expand: "接上下一步" Form */}
                  {isCurrent && isExpanded && (
                    <form
                      onSubmit={handleSaveNext}
                      className="mt-4 pt-4 border-t border-[#E2EAE6] bg-[#F7FAF8] -mx-4 -mb-4 px-5 py-4 rounded-b-xl space-y-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-semibold text-[#137660]">
                          完成本步，就地接上下一步
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandingStepId(null)}
                          className="text-[12px] text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
                        >
                          取消
                        </button>
                      </div>

                      <div>
                        <label className="block text-[12px] text-[#515B55] mb-1">
                          这一步的结果（选填）
                        </label>
                        <input
                          type="text"
                          value={resultNote}
                          onChange={(e) => setResultNote(e.target.value)}
                          placeholder="例如：师傅答应周三给改图，已确认背板留插座检修孔"
                          className="w-full px-3 py-1.5 rounded-md bg-white border border-[#D5D9D1] text-[13px] outline-none focus:border-[#137660]"
                        />
                      </div>

                      <div>
                        <label className="block text-[12px] text-[#515B55] mb-1">
                          下一步做什么（必填）
                        </label>
                        <input
                          ref={nextInputRef}
                          type="text"
                          value={nextTitle}
                          onChange={(e) => setNextTitle(e.target.value)}
                          placeholder="输入下一步推进动作…"
                          className="w-full px-3 py-1.5 rounded-md bg-white border border-[#137660]/60 text-[13.5px] outline-none focus:border-[#137660]"
                        />
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                          <span className="text-[#7B857F]">秘书建议：</span>
                          {[
                            '确认交付时间',
                            '核对方案和报价',
                            '安排验收',
                          ].map((sugg) => (
                            <button
                              key={sugg}
                              type="button"
                              onClick={() => setNextTitle(sugg)}
                              className="px-2 py-0.5 rounded bg-white border border-[#DCE0D8] text-[#454E49] hover:border-[#137660] hover:text-[#137660] cursor-pointer"
                            >
                              {sugg}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 4-Way Owner Selector */}
                      <div className="space-y-2">
                        <label className="block text-[12px] text-[#515B55]">谁来推进</label>
                        <div className="flex flex-wrap items-center gap-2">
                          {[
                            { id: 'self' as const, label: '我来做' },
                            { id: 'waiting_other' as const, label: '等别人' },
                            { id: 'secretary_prep' as const, label: '让秘书后台先备料' },
                            { id: 'check_later' as const, label: '到时检查' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setOwnerMode(opt.id)}
                              className={`px-3 py-1.5 rounded-md border text-[12.5px] transition-colors cursor-pointer ${
                                ownerMode === opt.id
                                  ? 'bg-[#137660] border-[#137660] text-white font-medium'
                                  : 'bg-white border-[#DCE0D8] text-[#454E49] hover:border-[#137660]/50'
                              }`}
                            >
                              {ownerMode === opt.id ? '● ' : ''}
                              {opt.label}
                            </button>
                          ))}

                          {ownerMode === 'waiting_other' && (
                            <select
                              value={contactId}
                              onChange={(e) => setContactId(e.target.value)}
                              className="px-2.5 py-1.5 rounded-md bg-white border border-[#D5D9D1] text-[12.5px] outline-none focus:border-[#137660]"
                            >
                <option value="">请选择联系人</option>
                              {state.people.map((person) => (
                                <option key={person.id} value={person.id}>
                                  关联人物：{person.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        {/* Zhang Shifu Delivery Pattern Insight */}
                        {ownerMode === 'waiting_other' && selectedContact?.deliveryPatternHint && (
                          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[#FDF6E7] border border-[#F0D9A8] text-[12px] text-[#9A5B13]">
                            <UserCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              {selectedContact.deliveryPatternHint}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[12px] text-[#515B55] mb-1">
                            跟进提醒时间
                          </label>
                          <input
                            type="text"
                            value={followUpTime}
                            onChange={(e) => setFollowUpTime(e.target.value)}
                            placeholder="例如：周三 11:00"
                            className="w-full px-3 py-1.5 rounded-md bg-white border border-[#D5D9D1] text-[12.5px] outline-none focus:border-[#137660]"
                          />
                        </div>
                        <div>
                          <label className="block text-[12px] text-[#515B55] mb-1">
                            随附资料标签（选填）
                          </label>
                          <input
                            type="text"
                            value={evidenceLabel}
                            onChange={(e) => setEvidenceLabel(e.target.value)}
                            placeholder="例如：第三版改图确认件"
                            className="w-full px-3 py-1.5 rounded-md bg-white border border-[#D5D9D1] text-[12.5px] outline-none focus:border-[#137660]"
                          />
                        </div>
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={!nextTitle.trim()}
                            className="px-4 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] disabled:bg-[#C6D5D0] text-white text-[12.5px] font-medium cursor-pointer"
                          >
                            保存下一步
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              pauseProjectNextStep(project.id, resultNote);
                              setExpandingStepId(null);
                            }}
                            className="px-3 py-1.5 rounded-md bg-white border border-[#DCE0D8] text-[12.5px] text-[#454E49] hover:border-[#BFC6BC] cursor-pointer"
                          >
                            先收起（保留“待补下一步”状态）
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            completeProject(project.id);
                            setExpandingStepId(null);
                          }}
                          className="px-3 py-1.5 rounded-md bg-white border border-[#C4E0D8] text-[12.5px] text-[#137660] hover:bg-[#EBF5F2] cursor-pointer flex items-center gap-1"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>整个项目完成结项</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: Live Handoff Brief (PROJECT_BRIEF.md) */}
        {activeTab === 'brief' && (
          <div className="space-y-4">
            {/* Valid Conclusions (E2 - E5) */}
            <section className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#1C211E]">
                  当前有效结论与核验依据
                </h2>
                <div className="flex items-center gap-3">
                  <span className="text-[11.5px] text-[#7B857F] hidden sm:inline">
                    绑定本地原件留证，换新对话不丢上下文
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddEvidence((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>写入结论 / 证据</span>
                  </button>
                </div>
              </div>

              {showAddEvidence && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!evDraft.statement.trim()) return;
                    addBriefEvidence(project.id, {
                      tier: evDraft.tier,
                      statement: evDraft.statement.trim(),
                      date:new Date().toLocaleDateString('sv-SE'),
                      artifactRef: evDraft.artifactRef.trim() || undefined,
                    });
                    setEvDraft({ tier: 'E2_DECIDED', statement: '', artifactRef: '' });
                    setShowAddEvidence(false);
                  }}
                  className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#137660]/40 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={evDraft.tier}
                      onChange={(e) =>
                        setEvDraft((d) => ({ ...d, tier: e.target.value as EvidenceTier }))
                      }
                      className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white"
                    >
                      <option value="E5_ACCEPTED">已验收（现场确认）</option>
                      <option value="E4_EXECUTED">已执行（已付款或发单）</option>
                      <option value="E3_ARTIFACT_VERIFIED">凭证核验（图纸或合同）</option>
                      <option value="E2_DECIDED">已拍板（明确决定）</option>
                      <option value="E1_DISCUSSED">待定讨论（暂未定论）</option>
                    </select>
                    <input
                      value={evDraft.artifactRef}
                      onChange={(e) => setEvDraft((d) => ({ ...d, artifactRef: e.target.value }))}
                      placeholder="来源凭证（如：合同第 3 条 / 聊天截图）"
                      className="sm:col-span-2 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white outline-none focus:border-[#137660]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      required
                      value={evDraft.statement}
                      onChange={(e) => setEvDraft((d) => ({ ...d, statement: e.target.value }))}
                      placeholder="结论或事实陈述 *"
                      className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white outline-none focus:border-[#137660]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAddEvidence(false)}
                      className="px-2.5 h-8 rounded border border-[#DCE0D8] text-[12px] text-[#5B6660] bg-white cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="px-3 h-8 rounded bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                    >
                      写入
                    </button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-[#F0F2EE]">
                {validBrief.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 first:pt-1 last:pb-0 flex items-start gap-3 group"
                  >
                    <EvidenceTierBadge tier={item.tier} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] text-[#1C211E] leading-relaxed">
                        {item.statement}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[#7B857F]">
                        <span className="font-mono tabular-nums">{item.date}</span>
                        {item.artifactRef && (
                          <>
                            <span>·</span>
                            <span>凭证：{item.artifactRef}</span>
                          </>
                        )}
                        {item.fileHash && (
                          <>
                            <span>·</span>
                            <span>原件已校验</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          supersedeBriefEvidence(project.id, item.id, '已被最新拍板决定替代')
                        }
                        className="p-1 rounded text-[#86918B] hover:text-[#9A5B13] hover:bg-[#FDF6E7] cursor-pointer"
                        title="标为已作废（保留溯源）"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBriefEvidence(project.id, item.id)}
                        className="p-1 rounded text-[#86918B] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                        title="删除此记录"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Discussed Only (E1_DISCUSSED) */}
            <section className="bg-[#FDFBF6] rounded-xl border border-[#EFE2C3] p-5 space-y-2.5">
              <h2 className="text-[13.5px] font-semibold text-[#9A5B13]">
                仅讨论过或待复核（暂不计入已完成进度）
              </h2>
              {discussedBrief.length === 0 ? (
                <p className="text-[12.5px] text-[#8E9892]">暂无未定论讨论项</p>
              ) : (
                <div className="space-y-2">
                  {discussedBrief.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2.5 text-[13px] text-[#454E49] group"
                    >
                      <div className="flex items-start gap-2.5">
                        <EvidenceTierBadge tier={item.tier} />
                        <span>{item.statement}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteBriefEvidence(project.id, item.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-[#9AA49E] hover:text-[#A24336] cursor-pointer"
                        title="删除"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Current Blockers */}
            <section className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-3">
              <h2 className="text-[13.5px] font-semibold text-[#1C211E] flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-[#9A5B13]" />
                <span>当前阻塞点与待办</span>
              </h2>
              <ul className="space-y-1.5 text-[13px] text-[#3F4843]">
                {project.blockers.map((b, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 group">
                    <div className="flex items-start gap-2">
                      <span className="text-[#9A5B13] mt-0.5">•</span>
                      <span>{b}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteProjectBlocker(project.id, i)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-[#9AA49E] hover:text-[#A24336] cursor-pointer"
                      title="消除阻塞点"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newBlockerText.trim()) return;
                  addProjectBlocker(project.id, newBlockerText);
                  setNewBlockerText('');
                }}
                className="flex gap-2 pt-1"
              >
                <input
                  value={newBlockerText}
                  onChange={(e) => setNewBlockerText(e.target.value)}
                  placeholder="补充新的阻塞点或外部依赖…"
                  className="flex-1 h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <button
                  type="submit"
                  className="px-3 h-8 rounded-lg bg-[#F4F6F2] hover:bg-[#EBF5F2] hover:text-[#137660] text-[12px] text-[#454E49] font-medium cursor-pointer"
                >
                  + 登记阻塞
                </button>
              </form>
            </section>

            {/* Default-Collapsed SUPERSEDED History */}
            {supersededBrief.length > 0 && (
              <section className="bg-[#F6F8F5] rounded-xl border border-[#E2E6DF] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSupersededExpanded((v) => !v)}
                  className="w-full px-5 py-3 flex items-center justify-between text-[12.5px] text-[#5B6660] hover:bg-[#EFF2EC] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {supersededExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                    <span>已被推翻的旧决定溯源（{supersededBrief.length} 条）</span>
                  </span>
                  <span className="text-[11.5px] text-[#7B857F]">
                    导出脱敏基线时自动剔除
                  </span>
                </button>
                {supersededExpanded && (
                  <div className="px-5 pb-4 pt-1 space-y-2.5 border-t border-[#E5E7E2]">
                    {supersededBrief.map((item) => (
                      <div key={item.id} className="text-[12.5px] space-y-0.5">
                        <div className="flex items-center gap-2">
                          <EvidenceTierBadge tier="SUPERSEDED" />
                          <span className="line-through text-[#7B857F]">{item.statement}</span>
                        </div>
                        {item.supersededBy && (
                          <div className="pl-[86px] text-[11.5px] text-[#5B6660]">
                            → {item.supersededBy}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 3: Isolated Inbox Drafts */}
        {activeTab === 'drafts' && (
          <div className="space-y-4">
            <div className="text-[12.5px] text-[#5B6660] bg-[#F4F6F2] border border-[#E5E7E2] rounded-lg px-4 py-2.5">
              物理隔离原则：秘书后台整理的对比表与候选方案全部存放在「备料草稿舱」，在您点击「采纳」前绝不写入项目正式正文与结论。
            </div>

            {project.drafts.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E5E7E2] p-10 text-center text-[13px] text-[#7B857F]">
                当前项目草稿舱为空。
              </div>
            ) : (
              project.drafts.map((draft) => (
                <div
                  key={draft.id}
                  className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-[11.5px] text-[#7B857F]">
                        {draft.createdAt} · {draft.sourceNote}
                      </div>
                      <h3 className="text-[15px] font-semibold text-[#1C211E] mt-1">
                        {draft.title}
                      </h3>
                      <p className="text-[13px] text-[#454E49] mt-1">{draft.summary}</p>
                    </div>

                    {draft.status === 'pending' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => archiveDraft(project.id, draft.id)}
                          className="px-3 py-1.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#636E68] hover:text-[#1C211E] cursor-pointer"
                        >
                          暂存忽略
                        </button>
                        <button
                          type="button"
                          onClick={() => adoptDraftToProject(project.id, draft.id)}
                          className="px-3.5 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium cursor-pointer"
                        >
                          采纳并转入项目节点
                        </button>
                      </div>
                    ) : (
                      <span className="text-[12px] font-medium text-[#137660] bg-[#EBF5F2] px-2.5 py-1 rounded">
                        {draft.status === 'adopted' ? '已采纳入正式项目' : '已暂存归档'}
                      </span>
                    )}
                  </div>

                  <div className="overflow-x-auto border border-[#E5E7E2] rounded-lg">
                    <table className="w-full text-left text-[12.5px]">
                      <thead className="bg-[#F6F8F5] text-[#5B6660] border-b border-[#E5E7E2]">
                        <tr>
                          <th className="py-2 px-3 font-medium">候选方案</th>
                          <th className="py-2 px-3 font-medium">价格</th>
                          <th className="py-2 px-3 font-medium">参数</th>
                          <th className="py-2 px-3 font-medium">库存/周期</th>
                          <th className="py-2 px-3 font-medium">评估结论</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECEFE9]">
                        {draft.candidates.map((c) => (
                          <tr key={c.name}>
                            <td className="py-2.5 px-3 font-medium text-[#1C211E]">{c.name}</td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#9A5B13]">
                              {c.price}
                            </td>
                            <td className="py-2.5 px-3 text-[#515B55]">
                              {c.voltage} · {c.current}
                            </td>
                            <td className="py-2.5 px-3 text-[#515B55]">{c.stock}</td>
                            <td className="py-2.5 px-3 text-[#2A312D]">{c.verdict}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Desensitized Context Baseline Pack Modal */}
      {packModalOpen && packed && (
        <div
          className="fixed inset-0 z-50 bg-[#1C211E]/35 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPackModalOpen(false);
          }}
        >
          <div className="w-full max-w-[680px] bg-white rounded-xl border border-[#DCE0D8] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-5 py-4 border-b border-[#E5E7E2] flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-[#1C211E] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#137660]" />
                  <span>脱敏事实基线预览</span>
                </h3>
                <p className="text-[12px] text-[#137660] mt-0.5">
                  已自动剔除 {packed.strippedSupersededCount} 条作废旧讨论与 {packed.maskedSensitiveCount} 处手机号/密钥敏感信息
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPackModalOpen(false)}
                className="p-1 text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 bg-[#FAFBF9]">
              <pre className="text-[12.5px] font-mono text-[#242B27] whitespace-pre-wrap leading-relaxed bg-white border border-[#E5E7E2] rounded-lg p-4">
                {packed.markdown}
              </pre>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-[#E5E7E2] flex items-center justify-between">
              <span className="text-[12px] text-[#7B857F]">
                可直接粘贴给新对话或协作者，不含作废旧记录
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPackModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#515B55] cursor-pointer"
                >
                  关闭
                </button>
                <button
                  type="button"
                  onClick={handleCopyBaseline}
                  className="px-4 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedPack ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPack ? '已复制基线' : '一键复制脱敏基线'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
