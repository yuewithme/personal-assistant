import { useState } from 'react';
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
export function ContactDrawer(){
  const {activeContactId:drawerPersonId,closeContactDrawer,state,navigate,updatePerson,toggleCommitmentDone}=useAssistant()
  const setDrawerPersonId=(_:null)=>closeContactDrawer()
  const openEditPersonModal=(p:PersonProfile)=>{closeContactDrawer();navigate({type:'commitments'},'edit:'+p.id)}
  const openCreateInteraction=(id:string)=>navigate({type:'commitments'},'new:'+id)
  // Inline sub-item states inside right-side drawer
  const [addingLent, setAddingLent] = useState(false);
  const [lentDraft, setLentDraft] = useState<{
    direction: 'lent' | 'borrowed';
    item: string;
    note: string;
  }>({ direction: 'lent', item: '', note: '' });

  const [addingFinance, setAddingFinance] = useState(false);
  const [financeDraft, setFinanceDraft] = useState({
    date: new Date().toLocaleDateString('sv-SE'),
    desc: '',
    amount: '',
  });

  const [addingHook, setAddingHook] = useState(false);
  const [hookText, setHookText] = useState('');

  const drawerPerson = drawerPersonId
    ? state.people.find((p) => p.id === drawerPersonId) ?? null
    : null;
  return <>
      {drawerPerson && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-[#1C211E]/20"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setDrawerPersonId(null);
              setAddingLent(false);
              setAddingFinance(false);
              setAddingHook(false);
            }
          }}
        >
          <div className="w-[460px] max-w-[94vw] h-full bg-white border-l border-[#E5E7E2] shadow-xl flex flex-col">
            <div className="px-5 py-4 border-b border-[#E5E7E2] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded ${CIRCLE_TONE[drawerPerson.circle]}`}
                  >
                    {drawerPerson.circle}
                  </span>
                  <span className="text-[11.5px] text-[#86918B] font-mono">
                    最近联系：{drawerPerson.lastContacted}
                  </span>
                </div>
                <h2 className="text-[18px] font-semibold text-[#1C211E] mt-1.5">
                  {drawerPerson.name}
                </h2>
                <p className="text-[12.5px] text-[#6B7670] mt-0.5">{drawerPerson.role}</p>
                <p className="text-[11.5px] text-[#86918B] font-mono mt-1 flex items-center gap-1.5">
                  <Phone className="w-3 h-3" />
                  <span>{drawerPerson.contactInfo}</span>
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditPersonModal(drawerPerson)}
                  className="px-2.5 py-1 rounded-md border border-[#DCE0D8] text-[12px] text-[#454E49] hover:border-[#137660] hover:text-[#137660] cursor-pointer"
                >
                  编辑档案
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerPersonId(null)}
                  className="p-1.5 rounded-md text-[#7B857F] hover:bg-[#F1F3EF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 人脉资源 */}
              <section>
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C211E] mb-2">
                  <Briefcase className="w-3.5 h-3.5 text-[#137660]" />
                  <span>人脉资源</span>
                </div>
                <div className="p-3 rounded-lg bg-[#F4F8F6] border border-[#D4E6DF] text-[13px] text-[#1C211E] leading-relaxed">
                  {drawerPerson.resources || '暂未填写，点击右上角「编辑档案」补充。'}
                </div>
              </section>

              {/* 沟通偏好与私密备注 */}
              <section>
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C211E] mb-2">
                  <MessageSquare className="w-3.5 h-3.5 text-[#137660]" />
                  <span>沟通偏好与相处备注</span>
                </div>
                <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E5E7E2] text-[13px] text-[#2A312D] leading-relaxed space-y-2.5">
                  <p>{drawerPerson.communicationPref}</p>
                  {drawerPerson.deliveryPatternHint && (
                    <div className="text-[12px] text-[#9A5B13] bg-[#FDF6E7] px-2.5 py-1.5 rounded border border-[#F0D9A8]">
                      履约节奏提示：{drawerPerson.deliveryPatternHint}
                    </div>
                  )}
                  <div className="pt-2 border-t border-[#ECEFE9] flex items-start gap-2 text-[12px]">
                    <span className="text-[#7B857F] shrink-0">私密备注：</span>
                    <SensitiveValue value={drawerPerson.privateNote} kind="note" />
                  </div>
                </div>
              </section>

              {/* 该联系人的关系往来 */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C211E]">
                    <Handshake className="w-3.5 h-3.5 text-[#137660]" />
                    <span>关系往来</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerPersonId(null);
                      openCreateInteraction(drawerPerson.id);
                    }}
                    className="text-[11.5px] text-[#137660] hover:underline cursor-pointer"
                  >
                    + 记一笔
                  </button>
                </div>
                {state.commitments.filter((c) => c.personId === drawerPerson.id).length === 0 ? (
                  <p className="text-[12.5px] text-[#8E9892]">暂无未了结往来</p>
                ) : (
                  <div className="space-y-2">
                    {state.commitments
                      .filter((c) => c.personId === drawerPerson.id)
                      .map((c) => (
                        <div
                          key={c.id}
                          className="p-3 rounded-lg border border-[#E5E7E2] flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] text-[#737E78]">
                              {c.direction === 'i_owe' ? '我答应对方' : '我在等别人'} · {c.dueLabel}
                            </div>
                            <div
                              className={`text-[13px] font-medium mt-0.5 ${
                                c.status === 'done'
                                  ? 'line-through text-[#8E9892]'
                                  : 'text-[#1C211E]'
                              }`}
                            >
                              {c.title}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleCommitmentDone(c.id)}
                            className="text-[11.5px] px-2 py-1 rounded border border-[#DCE0D8] text-[#515B55] hover:border-[#137660] hover:text-[#137660] cursor-pointer shrink-0"
                          >
                            <CheckCircle2 className="w-3 h-3 inline mr-1" />
                            {c.status === 'done' ? '已了结' : '了结'}
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </section>

              {/* 借还物品 */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C211E]">
                    <Package className="w-3.5 h-3.5 text-[#9A5B13]" />
                    <span>借还物品</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingLent((v) => !v)}
                    className="text-[11.5px] text-[#137660] hover:underline cursor-pointer"
                  >
                    {addingLent ? '收起' : '+ 登记'}
                  </button>
                </div>

                {addingLent && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!lentDraft.item.trim()) return;
                      updatePerson({
                        ...drawerPerson,
                        lentOrBorrowed: [
                          ...drawerPerson.lentOrBorrowed,
                          {
                            direction: lentDraft.direction,
                            item: lentDraft.item.trim(),
                            note: lentDraft.note.trim() || '已登记',
                          },
                        ],
                      });
                      setLentDraft({ direction: 'lent', item: '', note: '' });
                      setAddingLent(false);
                    }}
                    className="mb-2.5 p-3 rounded-lg bg-[#FAFBF9] border border-[#DCE0D8] space-y-2"
                  >
                    <div className="flex gap-2">
                      <select
                        value={lentDraft.direction}
                        onChange={(e) =>
                          setLentDraft((d) => ({
                            ...d,
                            direction: e.target.value as 'lent' | 'borrowed',
                          }))
                        }
                        className="h-8 px-2 rounded border border-[#DCE0D8] text-[12px] bg-white"
                      >
                        <option value="lent">借出给对方</option>
                        <option value="borrowed">向对方借入</option>
                      </select>
                      <input
                        required
                        value={lentDraft.item}
                        onChange={(e) => setLentDraft((d) => ({ ...d, item: e.target.value }))}
                        placeholder="物品名称"
                        className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white outline-none focus:border-[#137660]"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={lentDraft.note}
                        onChange={(e) => setLentDraft((d) => ({ ...d, note: e.target.value }))}
                        placeholder="备注（如借出日期）"
                        className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white outline-none focus:border-[#137660]"
                      />
                      <button
                        type="submit"
                        className="px-3 h-8 rounded bg-[#137660] text-white text-[12px] cursor-pointer"
                      >
                        添加
                      </button>
                    </div>
                  </form>
                )}

                {drawerPerson.lentOrBorrowed.length === 0 ? (
                  <p className="text-[12.5px] text-[#8E9892]">暂无借还记录</p>
                ) : (
                  <div className="space-y-1.5">
                    {drawerPerson.lentOrBorrowed.map((item, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 rounded-lg bg-[#FDF6E7]/60 border border-[#F0D9A8] flex items-center justify-between gap-2 text-[12.5px] group"
                      >
                        <div>
                          <div className="font-medium text-[#1C211E]">
                            {item.direction === 'lent' ? '借出：' : '借入：'}
                            {item.item}
                          </div>
                          <div className="text-[11.5px] text-[#8A5A1A]">{item.note}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updatePerson({
                              ...drawerPerson,
                              lentOrBorrowed: drawerPerson.lentOrBorrowed.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="opacity-0 group-hover:opacity-100 p-1 text-[#9A5B13] hover:text-[#A24336] cursor-pointer"
                          title="已归还并移除"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 往来账目 */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C211E]">
                    <Wallet className="w-3.5 h-3.5 text-[#35547A]" />
                    <span>往来账目</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingFinance((v) => !v)}
                    className="text-[11.5px] text-[#137660] hover:underline cursor-pointer"
                  >
                    {addingFinance ? '收起' : '+ 记一笔'}
                  </button>
                </div>

                {addingFinance && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const amt = parseFloat(financeDraft.amount);
                      if (!financeDraft.desc.trim() || Number.isNaN(amt)) return;
                      updatePerson({
                        ...drawerPerson,
                        financialHistory: [
                          {
                            date: financeDraft.date,
                            desc: financeDraft.desc.trim(),
                            amount: amt,
                          },
                          ...drawerPerson.financialHistory,
                        ],
                      });
                      setFinanceDraft({ date: new Date().toLocaleDateString('sv-SE'), desc: '', amount: '' });
                      setAddingFinance(false);
                    }}
                    className="mb-2.5 p-3 rounded-lg bg-[#FAFBF9] border border-[#DCE0D8] space-y-2"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={financeDraft.date}
                        onChange={(e) =>
                          setFinanceDraft((d) => ({ ...d, date: e.target.value }))
                        }
                        className="h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                      />
                      <input
                        required
                        type="number"
                        step="0.01"
                        value={financeDraft.amount}
                        onChange={(e) =>
                          setFinanceDraft((d) => ({ ...d, amount: e.target.value }))
                        }
                        placeholder="金额（元）"
                        className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white outline-none focus:border-[#137660]"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        required
                        value={financeDraft.desc}
                        onChange={(e) =>
                          setFinanceDraft((d) => ({ ...d, desc: e.target.value }))
                        }
                        placeholder="事由说明"
                        className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white outline-none focus:border-[#137660]"
                      />
                      <button
                        type="submit"
                        className="px-3 h-8 rounded bg-[#137660] text-white text-[12px] cursor-pointer"
                      >
                        记录
                      </button>
                    </div>
                  </form>
                )}

                {drawerPerson.financialHistory.length === 0 ? (
                  <p className="text-[12.5px] text-[#8E9892]">暂无往来账目</p>
                ) : (
                  <div className="divide-y divide-[#ECEFE9] border border-[#E5E7E2] rounded-lg">
                    {drawerPerson.financialHistory.map((fh, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-[12.5px] group"
                      >
                        <div>
                          <div className="text-[#1C211E]">{fh.desc}</div>
                          <div className="text-[11px] font-mono tabular-nums text-[#8E9892]">
                            {fh.date}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <SensitiveValue
                            value={fh.amount}
                            kind="currency"
                            className="font-medium"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updatePerson({
                                ...drawerPerson,
                                financialHistory: drawerPerson.financialHistory.filter(
                                  (_, i) => i !== idx
                                ),
                              })
                            }
                            className="opacity-0 group-hover:opacity-100 text-[#9AA49E] hover:text-[#A24336] cursor-pointer"
                            title="删除"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 近况伏笔 */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C211E]">
                    <Sparkles className="w-3.5 h-3.5 text-[#137660]" />
                    <span>近况伏笔与礼貌备忘</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddingHook((v) => !v)}
                    className="text-[11.5px] text-[#137660] hover:underline cursor-pointer"
                  >
                    {addingHook ? '收起' : '+ 补充'}
                  </button>
                </div>

                {addingHook && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!hookText.trim()) return;
                      updatePerson({
                        ...drawerPerson,
                        lifeHooks: [hookText.trim(), ...drawerPerson.lifeHooks],
                      });
                      setHookText('');
                      setAddingHook(false);
                    }}
                    className="mb-2 flex gap-2"
                  >
                    <input
                      required
                      value={hookText}
                      onChange={(e) => setHookText(e.target.value)}
                      placeholder="例如：对方孩子刚升学，下次可顺口问候"
                      className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white outline-none focus:border-[#137660]"
                    />
                    <button
                      type="submit"
                      className="px-3 h-8 rounded bg-[#137660] text-white text-[12px] cursor-pointer"
                    >
                      保存
                    </button>
                  </form>
                )}

                {drawerPerson.lifeHooks.length === 0 ? (
                  <p className="text-[12.5px] text-[#8E9892]">暂无近况备忘</p>
                ) : (
                  <ul className="space-y-1.5">
                    {drawerPerson.lifeHooks.map((hook, idx) => (
                      <li
                        key={idx}
                        className="text-[12.5px] text-[#3F4843] bg-[#F7F8F6] border border-[#E5E7E2] rounded-lg px-3 py-2 flex items-start justify-between gap-2 group"
                      >
                        <span>{hook}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updatePerson({
                              ...drawerPerson,
                              lifeHooks: drawerPerson.lifeHooks.filter((_, i) => i !== idx),
                            })
                          }
                          className="opacity-0 group-hover:opacity-100 text-[#9AA49E] hover:text-[#A24336] cursor-pointer shrink-0"
                          title="删除"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
  </>
}
