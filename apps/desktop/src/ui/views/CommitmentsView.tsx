import { useState, useEffect } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FolderKanban,
  Handshake,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { SensitiveValue } from '../components/SensitiveValue';
import { useAssistant } from '../context/AssistantContext';
import {
  CommitmentItem,
  PersonProfile,
  RelationshipCircle,
} from '../types/assistant';

const CIRCLES: RelationshipCircle[] = [
  '工匠与服务',
  '同事与合作',
  '生活与房东',
  '亲友与人情',
];

const CIRCLE_TONE: Record<RelationshipCircle, string> = {
  工匠与服务: 'text-[#9A5B13] bg-[#FDF6E7]',
  同事与合作: 'text-[#35547A] bg-[#EEF3F9]',
  生活与房东: 'text-[#137660] bg-[#EBF5F2]',
  亲友与人情: 'text-[#6A4C7D] bg-[#F5EFF8]',
};

interface PersonDraft {
  name: string;
  role: string;
  circle: RelationshipCircle;
  resources: string;
  contactInfo: string;
  lastContacted: string;
  cadenceHint: string;
  communicationPref: string;
  deliveryPatternHint: string;
  privateNote: string;
}

const EMPTY_PERSON_DRAFT: PersonDraft = {
  name: '',
  role: '',
  circle: '同事与合作',
  resources: '',
  contactInfo: '',
  lastContacted: '今天',
  cadenceHint: '按需联系',
  communicationPref: '',
  deliveryPatternHint: '',
  privateNote: '',
};

export function CommitmentsView() {
  const {
    state,
    navigate,
    openContextMenu,
    showToast,
    addPerson,
    updatePerson,
    deletePerson,
    addCommitment,
    updateCommitment,
    deleteCommitment,
    toggleCommitmentDone,
  } = useAssistant();

  const [circleFilter, setCircleFilter] = useState<'all' | RelationshipCircle>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [interactionFilter, setInteractionFilter] = useState<'all' | 'i_owe' | 'waiting_on'>('all');
  const {activeContactId:drawerPersonId,openContactDrawer,closeContactDrawer,highlightId}=useAssistant()
  const setDrawerPersonId=(id:string|null)=>id?openContactDrawer(id):closeContactDrawer()
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create / Edit Person modal
  const [personModalMode, setPersonModalMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [personDraft, setPersonDraft] = useState<PersonDraft>(EMPTY_PERSON_DRAFT);

  // Inline create / edit 关系往来
  const [showAddInteraction, setShowAddInteraction] = useState(false);
  const [interactionDraft, setInteractionDraft] = useState<{
    direction: 'i_owe' | 'waiting_on';
    personId: string;
    title: string;
    dueLabel: string;
    contextNote: string;
    followUpDraft: string;
    projectId: string;
  }>({
    direction: 'i_owe',
    personId: state.people[0]?.id ?? '',
    title: '',
    dueLabel: '',
    contextNote: '',
    followUpDraft: '',
    projectId: '',
  });
  const [editingInteraction, setEditingInteraction] = useState<CommitmentItem | null>(null);

  const handleCopyDraft = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    showToast('已复制温和跟进话术，可直接粘贴发送');
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const openCreatePersonModal = () => {
    setEditingPersonId(null);
    setPersonDraft(EMPTY_PERSON_DRAFT);
    setPersonModalMode('create');
  };

  const openEditPersonModal = (p: PersonProfile) => {
    setEditingPersonId(p.id);
    setPersonDraft({
      name: p.name,
      role: p.role,
      circle: p.circle,
      resources: p.resources ?? '',
      contactInfo: p.contactInfo ?? '',
      lastContacted: p.lastContacted ?? '最近',
      cadenceHint: p.cadenceHint ?? '',
      communicationPref: p.communicationPref,
      deliveryPatternHint: p.deliveryPatternHint ?? '',
      privateNote: p.privateNote,
    });
    setPersonModalMode('edit');
  };

  const handleSavePersonModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personDraft.name.trim()) return;

    if (personModalMode === 'create') {
      const newId = addPerson({
        name: personDraft.name.trim(),
        role: personDraft.role.trim() || '联系人',
        circle: personDraft.circle,
        resources: personDraft.resources.trim() || '待补充可协同资源',
        contactInfo: personDraft.contactInfo.trim() || '待补充联系方式',
        lastContacted: personDraft.lastContacted.trim() || '今天',
        cadenceHint: personDraft.cadenceHint.trim() || '按需联系',
        communicationPref: personDraft.communicationPref.trim() || '待补充沟通偏好',
        deliveryPatternHint: personDraft.deliveryPatternHint.trim() || undefined,
        privateNote: personDraft.privateNote.trim() || '暂无私密备注',
        lentOrBorrowed: [],
        financialHistory: [],
        lifeHooks: [],
      });
      setPersonModalMode('closed');
      setDrawerPersonId(newId);
    } else if (personModalMode === 'edit' && editingPersonId) {
      const existing = state.people.find((p) => p.id === editingPersonId);
      if (existing) {
        updatePerson({
          ...existing,
          name: personDraft.name.trim(),
          role: personDraft.role.trim() || existing.role,
          circle: personDraft.circle,
          resources: personDraft.resources.trim() || '待补充可协同资源',
          contactInfo: personDraft.contactInfo.trim() || existing.contactInfo,
          lastContacted: personDraft.lastContacted.trim() || existing.lastContacted,
          cadenceHint: personDraft.cadenceHint.trim() || existing.cadenceHint,
          communicationPref: personDraft.communicationPref.trim() || existing.communicationPref,
          deliveryPatternHint: personDraft.deliveryPatternHint.trim() || undefined,
          privateNote: personDraft.privateNote.trim() || existing.privateNote,
        });
      }
      setPersonModalMode('closed');
    }
  };

  const openCreateInteraction = (presetPersonId?: string) => {
    setInteractionDraft({
      direction: interactionFilter === 'waiting_on' ? 'waiting_on' : 'i_owe',
      personId: presetPersonId ?? state.people[0]?.id ?? '',
      title: '',
      dueLabel: '',
      contextNote: '',
      followUpDraft: '',
      projectId: '',
    });
    setShowAddInteraction(true);
  };

  const handleCreateInteraction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!interactionDraft.title.trim()) return;
    const person = state.people.find((p) => p.id === interactionDraft.personId);
    const project = state.projects.find((p) => p.id === interactionDraft.projectId);
    addCommitment({
      direction: interactionDraft.direction,
      personId: person?.id ?? 'unknown',
      personName: person?.name ?? '未指定对象',
      title: interactionDraft.title.trim(),
      dueLabel: interactionDraft.dueLabel.trim() || '待定',
      contextNote: interactionDraft.contextNote.trim() || '手动记录的关系往来',
      followUpDraft: interactionDraft.followUpDraft.trim() || undefined,
      projectId: project?.id,
      projectName: project?.name,
    });
    setShowAddInteraction(false);
  };

  const filteredPeople = state.people.filter((p) => {
    if (circleFilter !== 'all' && p.circle !== circleFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        (p.resources || '').toLowerCase().includes(q) ||
        p.contactInfo.toLowerCase().includes(q) ||
        p.communicationPref.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openIOweCount = state.commitments.filter(
    (c) => c.direction === 'i_owe' && c.status === 'open'
  ).length;
  const openWaitingCount = state.commitments.filter(
    (c) => c.direction === 'waiting_on' && c.status === 'open'
  ).length;

  const filteredInteractions = state.commitments.filter((c) => {
    if (interactionFilter === 'all') return true;
    return c.direction === interactionFilter;
  });

  useEffect(()=>{
    if(!highlightId) return
    const [action,id]=highlightId.split(':')
    const p=state.people.find(x=>x.id===id)
    if(p && action==='edit') openEditPersonModal(p)
    else if(p && action==='new') openCreateInteraction(id)
    else document.getElementById(highlightId)?.scrollIntoView({block:'center'})
  },[highlightId])

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <div className="max-w-[1160px] mx-auto space-y-6">
        {/* Clean Single-Page Header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold tracking-tight text-[#1C211E]">
              人脉关系表
            </h1>
            <p className="text-[13px] text-[#6B7670] mt-1">
              共 {state.people.length} 位联系人 · 记录对方人脉资源、沟通偏好与未了结的关系往来
            </p>
          </div>

          <button
            type="button"
            onClick={openCreatePersonModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium cursor-pointer transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>新增联系人</span>
          </button>
        </header>

        {/* SECTION 1: Main Unified Relationships Table */}
        <section className="space-y-3">
          {/* Filter + Search Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', ...CIRCLES] as const).map((c) => {
                const count =
                  c === 'all'
                    ? state.people.length
                    : state.people.filter((p) => p.circle === c).length;
                const active = circleFilter === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCircleFilter(c)}
                    className={`px-2.5 py-1 rounded-md text-[12px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#137660] text-white font-medium'
                        : 'bg-white border border-[#E2E6DF] text-[#5B6660] hover:border-[#137660]/40 hover:text-[#1C211E]'
                    }`}
                  >
                    {c === 'all' ? '全部圈层' : c}{' '}
                    <span className={`font-mono text-[11px] ${active ? 'text-white/80' : 'text-[#86918B]'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-[270px]">
              <Search className="w-3.5 h-3.5 text-[#86918B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜姓名、身份或人脉资源…"
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-white border border-[#DCE0D8] text-[12.5px] text-[#1C211E] placeholder:text-[#8E9892] outline-none focus:border-[#137660]"
              />
            </div>
          </div>

          {/* Structured Table with dedicated 「人脉资源」 column */}
          <div className="bg-white rounded-xl border border-[#E5E7E2] overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[840px]">
              <thead>
                <tr className="border-b border-[#ECEFE9] bg-[#FAFBF9] text-[11.5px] font-medium text-[#737E78]">
                  <th className="py-2.5 pl-4 pr-3 w-[195px]">姓名与身份</th>
                  <th className="py-2.5 px-3 w-[108px]">关系圈层</th>
                  <th className="py-2.5 px-3">人脉资源</th>
                  <th className="py-2.5 px-3 w-[135px]">关系往来</th>
                  <th className="py-2.5 px-3 w-[210px]">联络与偏好</th>
                  <th className="py-2.5 pl-3 pr-4 text-right w-[92px]">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2EE] text-[13px]">
                {filteredPeople.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#7B857F]">
                      没有匹配的联系人，可以点击右上角「新增联系人」建立档案。
                    </td>
                  </tr>
                ) : (
                  filteredPeople.map((person) => {
                    const openComs = state.commitments.filter(
                      (c) => c.personId === person.id && c.status === 'open'
                    );
                    const lentCount = person.lentOrBorrowed.length;
                    const isSelected = drawerPersonId === person.id;

                    return (
                      <tr
                        key={person.id}
                        onClick={() => setDrawerPersonId(person.id)}
                        onContextMenu={(e) =>
                          openContextMenu(
                            e,
                            [
                              {
                                id: 'p-open',
                                label: '查看完整底牌详情',
                                icon: Briefcase,
                                onClick: () => setDrawerPersonId(person.id),
                              },
                              {
                                id: 'p-edit',
                                label: '编辑联系人信息',
                                icon: Edit3,
                                onClick: () => openEditPersonModal(person),
                              },
                              {
                                id: 'p-add-com',
                                label: `记一笔与 ${person.name} 的往来`,
                                icon: Handshake,
                                onClick: () => openCreateInteraction(person.id),
                              },
                              {
                                id: 'p-del',
                                label: '删除该联系人',
                                icon: Trash2,
                                danger: true,
                                dividerBefore: true,
                                onClick: () => {
                                  if (drawerPersonId === person.id) setDrawerPersonId(null);
                                  deletePerson(person.id);
                                },
                              },
                            ],
                            person.name
                          )
                        }
                        className={`transition-colors cursor-pointer group ${
                          isSelected ? 'bg-[#F2F8F5]' : 'hover:bg-[#FAFBF9]'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-3 align-top">
                          <div className="flex items-start gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-[#EBF5F2] text-[#137660] text-[12px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                              {person.name.slice(0, 1)}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-[#1C211E] group-hover:text-[#137660] truncate">
                                {person.name}
                              </div>
                              <div className="text-[11.5px] text-[#737E78] truncate mt-0.5">
                                {person.role}
                              </div>
                              <div className="text-[11px] text-[#8E9892] font-mono truncate mt-0.5">
                                {person.contactInfo}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <span
                            className={`inline-block text-[11.5px] px-2 py-0.5 rounded font-medium ${CIRCLE_TONE[person.circle]}`}
                          >
                            {person.circle}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="text-[12.5px] text-[#1C211E] leading-relaxed">
                            {person.resources || (
                              <span className="text-[#9AA49E]">暂未填写人脉资源</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="space-y-1 text-[12px]">
                            {openComs.length > 0 ? (
                              <div className="text-[#9A5B13] font-medium">
                                {openComs.length} 项待办往来
                              </div>
                            ) : (
                              <div className="text-[#86918B]">暂无待办往来</div>
                            )}
                            {lentCount > 0 && (
                              <div className="text-[11.5px] text-[#5B6660]">
                                借还物品 {lentCount} 件
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="text-[12px] text-[#515B55] line-clamp-2 leading-relaxed">
                            {person.communicationPref}
                          </div>
                          <div className="text-[11px] text-[#86918B] mt-1 font-mono tabular-nums">
                            最近联系：{person.lastContacted}
                          </div>
                        </td>

                        <td
                          className="py-3.5 pl-3 pr-4 align-top text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditPersonModal(person)}
                              title="编辑联系人"
                              className="p-1.5 rounded-md text-[#7B857F] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (drawerPersonId === person.id) setDrawerPersonId(null);
                                deletePerson(person.id);
                              }}
                              title="删除联系人"
                              className="p-1.5 rounded-md text-[#7B857F] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* SECTION 2: 关系往来 (Placed calmly directly below the main table) */}
        <section className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[15px] font-semibold text-[#1C211E] flex items-center gap-2">
                <Handshake className="w-4 h-4 text-[#137660]" />
                <span>关系往来</span>
              </h2>

              <div className="flex items-center gap-1 bg-[#ECEFE9] p-0.5 rounded-lg">
                {[
                  {
                    id: 'all' as const,
                    label: `全部 (${openIOweCount + openWaitingCount} 未结)`,
                  },
                  { id: 'i_owe' as const, label: `我答应对方 (${openIOweCount})` },
                  { id: 'waiting_on' as const, label: `我在等别人 (${openWaitingCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInteractionFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[12px] transition-colors cursor-pointer ${
                      interactionFilter === tab.id
                        ? 'bg-white text-[#137660] font-medium shadow-2xs'
                        : 'text-[#5B6660] hover:text-[#1C211E]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => openCreateInteraction()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#DCE0D8] hover:border-[#137660] text-[12px] text-[#3F4843] hover:text-[#137660] font-medium cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>记一笔关系往来</span>
            </button>
          </div>

          {/* Inline Create 关系往来 Form */}
          {showAddInteraction && (
            <form
              onSubmit={handleCreateInteraction}
              className="bg-white rounded-xl border border-[#137660]/45 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#137660]">新增关系往来</span>
                <button
                  type="button"
                  onClick={() => setShowAddInteraction(false)}
                  className="text-[12px] text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
                >
                  取消
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  value={interactionDraft.direction}
                  onChange={(e) =>
                    setInteractionDraft((d) => ({
                      ...d,
                      direction: e.target.value as 'i_owe' | 'waiting_on',
                    }))
                  }
                  className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] bg-white"
                >
                  <option value="i_owe">我答应对方</option>
                  <option value="waiting_on">我在等别人</option>
                </select>
                <select
                  value={interactionDraft.personId}
                  onChange={(e) =>
                    setInteractionDraft((d) => ({ ...d, personId: e.target.value }))
                  }
                  className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] bg-white"
                >
                  {state.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}（{p.role}）
                    </option>
                  ))}
                </select>
                <input
                  value={interactionDraft.dueLabel}
                  onChange={(e) =>
                    setInteractionDraft((d) => ({ ...d, dueLabel: e.target.value }))
                  }
                  placeholder="兑现/提醒时间（如 周三 15:00）"
                  className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <select
                  value={interactionDraft.projectId}
                  onChange={(e) =>
                    setInteractionDraft((d) => ({ ...d, projectId: e.target.value }))
                  }
                  className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] bg-white"
                >
                  <option value="">不关联项目</option>
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  value={interactionDraft.title}
                  onChange={(e) =>
                    setInteractionDraft((d) => ({ ...d, title: e.target.value }))
                  }
                  placeholder="往来事项内容 *"
                  className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <input
                  value={interactionDraft.followUpDraft}
                  onChange={(e) =>
                    setInteractionDraft((d) => ({ ...d, followUpDraft: e.target.value }))
                  }
                  placeholder="备用温和跟进话术（选填）"
                  className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddInteraction(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
                >
                  保存往来
                </button>
              </div>
            </form>
          )}

          {/* 关系往来 List (All interactions handled in-place, zero sub-pages!) */}
          <div className="bg-white rounded-xl border border-[#E5E7E2] divide-y divide-[#F0F2EE] overflow-hidden">
            {filteredInteractions.length === 0 ? (
              <div className="px-6 py-8 text-center text-[13px] text-[#7B857F]">
                当前筛选下暂无关系往来记录。
              </div>
            ) : (
              filteredInteractions.map((c) => {
                const isEditing = editingInteraction?.id === c.id;

                if (isEditing && editingInteraction) {
                  return (
                    <form
                      id={c.id} key={c.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editingInteraction.title.trim()) return;
                        updateCommitment(editingInteraction);
                        setEditingInteraction(null);
                      }}
                      className="p-4 bg-[#FAFBF9] space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={editingInteraction.direction}
                          onChange={(e) =>
                            setEditingInteraction({
                              ...editingInteraction,
                              direction: e.target.value as 'i_owe' | 'waiting_on',
                            })
                          }
                          className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white"
                        >
                          <option value="i_owe">我答应对方</option>
                          <option value="waiting_on">我在等别人</option>
                        </select>
                        <input
                          required
                          value={editingInteraction.title}
                          onChange={(e) =>
                            setEditingInteraction({ ...editingInteraction, title: e.target.value })
                          }
                          className="sm:col-span-2 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white outline-none focus:border-[#137660]"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          value={editingInteraction.dueLabel}
                          onChange={(e) =>
                            setEditingInteraction({
                              ...editingInteraction,
                              dueLabel: e.target.value,
                            })
                          }
                          placeholder="时间节点"
                          className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white outline-none focus:border-[#137660]"
                        />
                        <input
                          value={editingInteraction.followUpDraft ?? ''}
                          onChange={(e) =>
                            setEditingInteraction({
                              ...editingInteraction,
                              followUpDraft: e.target.value || undefined,
                            })
                          }
                          placeholder="跟进话术（选填）"
                          className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white outline-none focus:border-[#137660]"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingInteraction(null)}
                          className="px-2.5 py-1 rounded border border-[#DCE0D8] text-[12px] text-[#5B6660] bg-white cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1 rounded bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                        >
                          保存修改
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    id={c.id} key={c.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFBF9] transition-colors group"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleCommitmentDone(c.id)}
                        title={c.status === 'done' ? '恢复为待办' : '标为了结'}
                        className={`w-[18px] h-[18px] mt-0.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          c.status === 'done'
                            ? 'bg-[#137660] border-[#137660] text-white'
                            : 'border-[#C6CDC4] hover:border-[#137660] bg-white'
                        }`}
                      >
                        {c.status === 'done' && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[12px]">
                          <span
                            className={`font-medium ${
                              c.direction === 'i_owe' ? 'text-[#137660]' : 'text-[#9A5B13]'
                            }`}
                          >
                            {c.direction === 'i_owe' ? '我答应对方' : '我在等别人'}
                          </span>
                          <span className="text-[#D2D8D0]">·</span>
                          <button
                            type="button"
                            onClick={() => setDrawerPersonId(c.personId)}
                            className="font-semibold text-[#1C211E] hover:text-[#137660] cursor-pointer"
                          >
                            {c.personName}
                          </button>
                          <span className="text-[#D2D8D0]">·</span>
                          <span className="text-[#737E78]">{c.dueLabel}</span>
                          {c.projectId && c.projectName && (
                            <>
                              <span className="text-[#D2D8D0]">·</span>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate({ type: 'project', projectId: c.projectId! })
                                }
                                className="inline-flex items-center gap-1 text-[#5B6660] hover:text-[#137660] cursor-pointer"
                              >
                                <FolderKanban className="w-3 h-3" />
                                <span>{c.projectName}</span>
                              </button>
                            </>
                          )}
                        </div>
                        <div
                          className={`text-[13.5px] font-medium mt-0.5 ${
                            c.status === 'done'
                              ? 'line-through text-[#94A099]'
                              : 'text-[#1C211E]'
                          }`}
                        >
                          {c.title}
                        </div>
                        {c.contextNote && (
                          <div className="text-[12px] text-[#7B857F] mt-0.5">{c.contextNote}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {c.followUpDraft && (
                        <button
                          type="button"
                          onClick={() => handleCopyDraft(c.id, c.followUpDraft!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DCE0D8] bg-white hover:border-[#137660] text-[11.5px] text-[#454E49] hover:text-[#137660] cursor-pointer"
                        >
                          {copiedId === c.id ? (
                            <Check className="w-3 h-3 text-[#137660]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === c.id ? '已复制' : '复制话术'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingInteraction({ ...c })}
                        title="编辑往来"
                        className="p-1.5 rounded-md text-[#86918B] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCommitment(c.id)}
                        title="删除往来"
                        className="p-1.5 rounded-md text-[#86918B] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Create / Edit Person Modal */}
      {personModalMode !== 'closed' && (
        <div
          className="fixed inset-0 z-50 bg-[#1C211E]/35 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPersonModalMode('closed');
          }}
        >
          <form
            onSubmit={handleSavePersonModal}
            className="w-full max-w-[560px] bg-white rounded-xl border border-[#DCE0D8] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E5E7E2] flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-[#1C211E]">
                {personModalMode === 'create' ? '新增人脉联系人' : '编辑人脉档案'}
              </h3>
              <button
                type="button"
                onClick={() => setPersonModalMode('closed')}
                className="p-1 text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] text-[#515B55] mb-1">姓名 / 称呼 *</label>
                  <input
                    required
                    value={personDraft.name}
                    onChange={(e) => setPersonDraft((d) => ({ ...d, name: e.target.value }))}
                    placeholder="如：林总 / 张师傅"
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-[#515B55] mb-1">关系圈层</label>
                  <select
                    value={personDraft.circle}
                    onChange={(e) =>
                      setPersonDraft((d) => ({
                        ...d,
                        circle: e.target.value as RelationshipCircle,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE0D8] text-[13px] bg-white"
                  >
                    {CIRCLES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] text-[#515B55] mb-1">身份 / 职业</label>
                  <input
                    value={personDraft.role}
                    onChange={(e) => setPersonDraft((d) => ({ ...d, role: e.target.value }))}
                    placeholder="如：独立摄影师 / 木作工坊负责人"
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-[#515B55] mb-1">联系方式</label>
                  <input
                    value={personDraft.contactInfo}
                    onChange={(e) =>
                      setPersonDraft((d) => ({ ...d, contactInfo: e.target.value }))
                    }
                    placeholder="微信号 / 手机号"
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] text-[#515B55] mb-1">
                  人脉资源（擅长领域、渠道或可互助方向）
                </label>
                <textarea
                  rows={2}
                  value={personDraft.resources}
                  onChange={(e) => setPersonDraft((d) => ({ ...d, resources: e.target.value }))}
                  placeholder="例如：熟悉本地装修供应链、二手摄影器材渠道、或某行业专家资源"
                  className="w-full p-2.5 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#515B55] mb-1">沟通偏好与作息习惯</label>
                <textarea
                  rows={2}
                  value={personDraft.communicationPref}
                  onChange={(e) =>
                    setPersonDraft((d) => ({ ...d, communicationPref: e.target.value }))
                  }
                  placeholder="例如：喜欢微信直接发文字要点，下午 14:00 后方便通电话"
                  className="w-full p-2.5 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#515B55] mb-1">
                  私密备注
                </label>
                <input
                  value={personDraft.privateNote}
                  onChange={(e) => setPersonDraft((d) => ({ ...d, privateNote: e.target.value }))}
                  placeholder="合作注意事项、人情往来提醒等"
                  className="w-full h-9 px-3 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAFBF9] border-t border-[#E5E7E2] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPersonModalMode('closed')}
                className="px-3.5 py-1.5 rounded-lg border border-[#DCE0D8] text-[12.5px] text-[#515B55] bg-white cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium cursor-pointer"
              >
                {personModalMode === 'create' ? '保存联系人' : '保存修改'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
