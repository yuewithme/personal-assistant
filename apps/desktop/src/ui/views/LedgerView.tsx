import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  FileWarning,
  GitMerge,
  PackageSearch,
  Plus,
  ReceiptText,
  Scissors,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SensitiveValue } from '../components/SensitiveValue';
import { useAssistant } from '../context/AssistantContext';
import {
  ContractRadarItem,
  IdleSubscription,
  InventoryItem,
  LedgerEntry,
} from '../types/assistant';

type LedgerSubPage = 'root' | 'reconcile' | 'subscriptions' | 'inventory' | 'contracts';

export function LedgerView() {
  const {
    state,
    highlightId,
    resolveCandidatePair,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    markSubscriptionHandled,
    addInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    addContract,
    updateContract,
    deleteContract,
    acknowledgeContract,
    openContextMenu,
    showToast,
  } = useAssistant();

  const [subPage,setSubPage]=useState<LedgerSubPage>('reconcile')
  useEffect(()=>{
    if(!highlightId)return
    setSubPage(state.inventory.some(x=>x.id===highlightId)?'inventory':'reconcile')
    requestAnimationFrame(()=>document.getElementById(highlightId)?.scrollIntoView({block:'center'}))
  },[highlightId])
  const [invQuery, setInvQuery] = useState('');

  // ---- Ledger Entry CRUD State ----
  const [showAddLedger, setShowAddLedger] = useState(false);
  const [newLedger, setNewLedger] = useState<{
    time: string;
    merchant: string;
    category: string;
    channel: string;
    amount: string;
    type: LedgerEntry['type'];
  }>({
    time: new Date().toTimeString().slice(0,5),
    merchant: '',
    category: '日常餐饮',
    channel: '微信支付',
    amount: '',
    type: 'expense',
  });
  const [editingLedger, setEditingLedger] = useState<LedgerEntry | null>(null);

  // ---- Subscription CRUD State ----
  const [showAddSub, setShowAddSub] = useState(false);
  const [newSub, setNewSub] = useState({
    name: '',
    unusedDays: '60',
    renewInDays: '7',
    amount: '98',
    cycle: '自动续费',
  });
  const [editingSub, setEditingSub] = useState<IdleSubscription | null>(null);

  // ---- Inventory CRUD State ----
  const [showAddInv, setShowAddInv] = useState(false);
  const [newInv, setNewInv] = useState({ name: '', quantity: '', location: '', keywords: '' });
  const [editingInv, setEditingInv] = useState<InventoryItem | null>(null);

  // ---- Contract CRUD State ----
  const [showAddContract, setShowAddContract] = useState(false);
  const [newContract, setNewContract] = useState({
    title: '',
    deadlineDate: new Date().toLocaleDateString('sv-SE'),
    daysLeftToNotify: '15',
    noticeRule: '',
    amountNote: '',
  });
  const [editingContract, setEditingContract] = useState<ContractRadarItem | null>(null);

  const todayExpense = state.ledgerEntries
    .filter((e) => e.type === 'expense')
    .reduce((sum, e) => sum + e.amount, 0);
  const todayRefund = state.ledgerEntries
    .filter((e) => e.type === 'refund')
    .reduce((sum, e) => sum + e.amount, 0);
  const internalExcluded = state.ledgerEntries
    .filter((e) => e.type === 'internal_excluded')
    .reduce((sum, e) => sum + e.amount, 0);
  const pendingPairsCount = state.candidatePairs.filter((p) => p.status === 'pending').length;



  const matchedInventory = useMemo(() => {
    const q = invQuery.trim().toLowerCase();
    if (!q) return state.inventory;
    return state.inventory.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()))
    );
  }, [state.inventory, invQuery]);

  const SubPageBackHeader = ({
    title,
    rightAction,
  }: {
    title: string;
    rightAction?: React.ReactNode;
  }) => (
    <div className="space-y-4">
      <h1 className="text-[22px] font-semibold">账本与契约</h1>
        {/* Top 4 Airy Summary Tiles */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            { label: '今日已识别消费', value: todayExpense, isCurrency: true },
            { label: '今日到账退款', value: todayRefund, isCurrency: true },
            { label: '已排除内部转账', value: internalExcluded, isCurrency: true },
            { label: '待核对候选配对', value: `${pendingPairsCount} 组`, isCurrency: false },
          ].map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => setSubPage('reconcile')}
              className="bg-white rounded-xl border border-[#E5E7E2] hover:border-[#137660]/45 p-4 text-left space-y-1.5 transition-colors cursor-pointer"
            >
              <div className="text-[12px] text-[#6B7670]">{card.label}</div>
              <div className="text-[19px] font-semibold text-[#1C211E] tabular-nums">
                {card.isCurrency ? (
                  <SensitiveValue value={card.value as number} className="text-[17px]" />
                ) : (
                  <span className={pendingPairsCount > 0 ? 'text-[#9A5B13]' : 'text-[#137660]'}>
                    {card.value}
                  </span>
                )}
              </div>
            </button>
          ))}
        </section>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#E5E7E2] pb-2">
      {([['reconcile','收支与核对'],['subscriptions','订阅续费'],['inventory','抽屉库存'],['contracts','契约雷达']] as const).map(([id,name])=>
        <button key={id} className={'chip '+(subPage===id?'chosen':'')} onClick={()=>setSubPage(id)}>{name}</button>)}
      <div className="ml-auto">{rightAction}</div></div>
      <h2 className="text-[14px] font-semibold">{title}</h2>
    </div>
  )
  // =========================================================================
  // NESTED SUB-PAGE 1: Reconcile Dual Evidence & Today's Ledger (Full CRUD)
  // =========================================================================
  if (subPage === 'reconcile') {
    const handleAddLedger = (e: React.FormEvent) => {
      e.preventDefault();
      const amt = parseFloat(newLedger.amount);
      if (!newLedger.merchant.trim() || Number.isNaN(amt)) return;
      addLedgerEntry({
        time: newLedger.time.trim() || '刚刚',
        merchant: newLedger.merchant.trim(),
        category: newLedger.category.trim() || '日常支出',
        channel: newLedger.channel.trim() || '手动补录',
        amount: amt,
        type: newLedger.type,
        verified: true,
      });
      setNewLedger({
        time: new Date().toTimeString().slice(0,5),
        merchant: '',
        category: '日常餐饮',
        channel: '微信支付',
        amount: '',
        type: 'expense',
      });
      setShowAddLedger(false);
    };

    return (
      <div className="h-full overflow-y-auto px-6 py-6">
        <div className="max-w-[880px] mx-auto space-y-5">
          <SubPageBackHeader
            title="今日收支与双证据核对"
            rightAction={
              <button
                type="button"
                onClick={() => setShowAddLedger((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>记一笔</span>
              </button>
            }
          />

          {showAddLedger && (
            <form
              onSubmit={handleAddLedger}
              className="bg-white rounded-xl border border-[#137660]/40 p-4 space-y-3"
            >
              <div className="text-[13px] font-semibold text-[#1C211E]">补录一笔收支账目</div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                <input
                  value={newLedger.time}
                  onChange={(e) => setNewLedger((d) => ({ ...d, time: e.target.value }))}
                  placeholder="时间"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
                <input
                  required
                  value={newLedger.merchant}
                  onChange={(e) => setNewLedger((d) => ({ ...d, merchant: e.target.value }))}
                  placeholder="商户 / 摘要 *"
                  className="col-span-2 h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  value={newLedger.amount}
                  onChange={(e) => setNewLedger((d) => ({ ...d, amount: e.target.value }))}
                  placeholder="金额 *"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
                <input
                  value={newLedger.category}
                  onChange={(e) => setNewLedger((d) => ({ ...d, category: e.target.value }))}
                  placeholder="分类"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <select
                  value={newLedger.type}
                  onChange={(e) =>
                    setNewLedger((d) => ({ ...d, type: e.target.value as LedgerEntry['type'] }))
                  }
                  className="h-9 px-2 rounded-lg border border-[#DCE0D8] text-[12.5px] bg-white"
                >
                  <option value="expense">支出</option>
                  <option value="refund">退款</option>
                  <option value="internal_excluded">内部流转</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  value={newLedger.channel}
                  onChange={(e) => setNewLedger((d) => ({ ...d, channel: e.target.value }))}
                  placeholder="支付渠道（如：招行信用卡 / 支付宝）"
                  className="flex-1 max-w-[280px] h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12px] outline-none focus:border-[#137660]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddLedger(false)}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                  >
                    保存入账
                  </button>
                </div>
              </div>
            </form>
          )}

          {state.candidatePairs.map((pair) => (
            <div
              id={pair.id} key={pair.id}
              className={`rounded-xl border p-5 space-y-4 ${
                pair.status === 'pending'
                  ? 'bg-white border-[#E8D5B0]'
                  : 'bg-[#FAFBF9] border-[#E5E7E2]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-[12px] font-medium text-[#9A5B13]">
                    双原始证据候选配对 · {pair.time}
                  </div>
                  <h2 className="text-[15.5px] font-semibold text-[#1C211E] mt-1 flex flex-wrap items-center gap-1.5">
                    <span>{pair.sourceA.channel}</span>
                    <SensitiveValue value={pair.amount} />
                    <span>与{pair.sourceB.channel}</span>
                    <SensitiveValue value={pair.amount} />
                    <span>（保留双原始记录，合计只算一次）</span>
                  </h2>
                </div>

                {pair.status === 'pending' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => resolveCandidatePair(pair.id, 'merged')}
                      className="px-3.5 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>确认合并计账</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveCandidatePair(pair.id, 'split')}
                      className="px-3.5 py-1.5 rounded-md border border-[#DCE0D8] bg-white hover:border-[#9A5B13] text-[#454E49] text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>拆分为两笔独立消费</span>
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#137660] bg-[#EBF5F2] px-2.5 py-1 rounded">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{pair.status === 'merged' ? '已合并计账' : '已拆分为两笔'}</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px]">
                <div className="p-3 rounded-lg bg-[#F7F8F6] border border-[#E5E7E2]">
                  <div className="flex items-center justify-between text-[11.5px] text-[#6B7670] mb-1">
                    <span className="font-medium text-[#137660]">
                      原始证据 A · {pair.sourceA.channel}
                    </span>
                    <span className="font-mono">{pair.sourceA.time}</span>
                  </div>
                  <div className="text-[#2A312D]">{pair.sourceA.rawText}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F7F8F6] border border-[#E5E7E2]">
                  <div className="flex items-center justify-between text-[11.5px] text-[#6B7670] mb-1">
                    <span className="font-medium text-[#35547A]">
                      原始证据 B · {pair.sourceB.channel}
                    </span>
                    <span className="font-mono">{pair.sourceB.time}</span>
                  </div>
                  <div className="text-[#2A312D]">{pair.sourceB.rawText}</div>
                </div>
              </div>
            </div>
          ))}

          <section className="bg-white rounded-xl border border-[#E5E7E2] overflow-hidden">
            <div className="px-5 py-3 border-b border-[#ECEFE9] text-[13.5px] font-semibold text-[#1C211E]">
              今日收支流水（{state.ledgerEntries.length} 条）
            </div>
            <div className="divide-y divide-[#F0F2EE]">
              {state.ledgerEntries.map((entry) => {
                const isEditing = editingLedger?.id === entry.id;
                if (isEditing && editingLedger) {
                  return (
                    <form
                      id={entry.id} key={entry.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        updateLedgerEntry(editingLedger);
                        setEditingLedger(null);
                      }}
                      className="px-5 py-3 bg-[#FAFBF9] grid grid-cols-2 sm:grid-cols-12 gap-2 items-center"
                    >
                      <input
                        value={editingLedger.time}
                        onChange={(e) =>
                          setEditingLedger({ ...editingLedger, time: e.target.value })
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                      />
                      <input
                        value={editingLedger.merchant}
                        onChange={(e) =>
                          setEditingLedger({ ...editingLedger, merchant: e.target.value })
                        }
                        className="sm:col-span-3 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] bg-white"
                      />
                      <input
                        value={editingLedger.category}
                        onChange={(e) =>
                          setEditingLedger({ ...editingLedger, category: e.target.value })
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] bg-white"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={editingLedger.amount}
                        onChange={(e) =>
                          setEditingLedger({
                            ...editingLedger,
                            amount: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                      />
                      <div className="sm:col-span-3 flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingLedger(null)}
                          className="px-2.5 h-8 rounded border border-[#DCE0D8] text-[12px] text-[#5B6660] bg-white cursor-pointer"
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
                  );
                }

                return (
                  <div
                    id={entry.id} key={entry.id}
                    onContextMenu={(e) =>
                      openContextMenu(
                        e,
                        [
                          {
                            id: 'lg-edit',
                            label: '编辑该笔账目',
                            icon: Edit3,
                            onClick: () => setEditingLedger({ ...entry }),
                          },
                          {
                            id: 'lg-copy',
                            label: '复制商户与时间',
                            icon: Copy,
                            onClick: () => {
                              navigator.clipboard
                                ?.writeText(`${entry.time} ${entry.merchant}`)
                                .catch(() => {});
                              showToast('已复制流水摘要');
                            },
                          },
                          {
                            id: 'lg-del',
                            label: '删除该笔账目',
                            icon: Trash2,
                            danger: true,
                            dividerBefore: true,
                            onClick: () => deleteLedgerEntry(entry.id),
                          },
                        ],
                        entry.merchant
                      )
                    }
                    className="px-5 py-3 flex items-center justify-between gap-2 text-[13px] hover:bg-[#FAFBF9] group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-[12px] text-[#7B857F]">
                          {entry.time}
                        </span>
                        <span className="font-medium text-[#1C211E] truncate">
                          {entry.merchant}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[#7B857F] mt-0.5">
                        {entry.category} · {entry.channel}
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      {entry.type === 'refund' && (
                        <span className="text-[11.5px] text-[#137660]">退款 +</span>
                      )}
                      {entry.type === 'internal_excluded' && (
                        <span className="text-[11.5px] text-[#8E9892]">内部流转不计支出</span>
                      )}
                      <SensitiveValue value={entry.amount} />
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity ml-1">
                        <button
                          type="button"
                          onClick={() => setEditingLedger({ ...entry })}
                          className="p-1 rounded text-[#7B857F] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                          title="编辑账目"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteLedgerEntry(entry.id)}
                          className="p-1 rounded text-[#7B857F] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                          title="删除账目"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // NESTED SUB-PAGE 2: Idle Subscription Renewal Hunter (Full CRUD)
  // =========================================================================
  if (subPage === 'subscriptions') {
    const handleAddSub = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newSub.name.trim()) return;
      addSubscription({
        name: newSub.name.trim(),
        unusedDays: parseInt(newSub.unusedDays, 10) || 0,
        renewInDays: parseInt(newSub.renewInDays, 10) || 1,
        amount: parseFloat(newSub.amount) || 0,
        cycle: newSub.cycle.trim() || '自动续费',
      });
      setNewSub({ name: '', unusedDays: '60', renewInDays: '7', amount: '98', cycle: '自动续费' });
      setShowAddSub(false);
    };

    return (
      <div className="h-full overflow-y-auto px-6 py-6">
        <div className="max-w-[820px] mx-auto space-y-5">
          <SubPageBackHeader
            title="吃灰订阅续费猎手"
            rightAction={
              <button
                type="button"
                onClick={() => setShowAddSub((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增订阅监测</span>
              </button>
            }
          />

          {showAddSub && (
            <form
              onSubmit={handleAddSub}
              className="bg-white rounded-xl border border-[#137660]/40 p-4 space-y-3"
            >
              <div className="text-[13px] font-semibold text-[#1C211E]">添加付费订阅监测</div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <input
                  required
                  value={newSub.name}
                  onChange={(e) => setNewSub((d) => ({ ...d, name: e.target.value }))}
                  placeholder="服务名称 *"
                  className="col-span-2 h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <input
                  type="number"
                  value={newSub.unusedDays}
                  onChange={(e) => setNewSub((d) => ({ ...d, unusedDays: e.target.value }))}
                  placeholder="未用天数"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
                <input
                  type="number"
                  value={newSub.renewInDays}
                  onChange={(e) => setNewSub((d) => ({ ...d, renewInDays: e.target.value }))}
                  placeholder="几天后续费"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
                <input
                  type="number"
                  value={newSub.amount}
                  onChange={(e) => setNewSub((d) => ({ ...d, amount: e.target.value }))}
                  placeholder="金额 ¥"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSub(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                >
                  添加监测
                </button>
              </div>
            </form>
          )}

          <section className="bg-white rounded-xl border border-[#E5E7E2] divide-y divide-[#F0F2EE] overflow-hidden">
            {state.subscriptions.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#86918B]">暂无订阅监测记录</div>
            ) : (
              state.subscriptions.map((sub) => {
                if (editingSub?.id === sub.id) {
                  return (
                    <form
                      key={sub.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        updateSubscription(editingSub);
                        setEditingSub(null);
                      }}
                      className="p-4 bg-[#FAFBF9] grid grid-cols-2 sm:grid-cols-12 gap-2 items-center"
                    >
                      <input
                        value={editingSub.name}
                        onChange={(e) => setEditingSub({ ...editingSub, name: e.target.value })}
                        className="sm:col-span-4 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white"
                      />
                      <input
                        type="number"
                        value={editingSub.unusedDays}
                        onChange={(e) =>
                          setEditingSub({
                            ...editingSub,
                            unusedDays: parseInt(e.target.value, 10) || 0,
                          })
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                        title="未打开天数"
                      />
                      <input
                        type="number"
                        value={editingSub.renewInDays}
                        onChange={(e) =>
                          setEditingSub({
                            ...editingSub,
                            renewInDays: parseInt(e.target.value, 10) || 0,
                          })
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                        title="距续费天数"
                      />
                      <input
                        type="number"
                        value={editingSub.amount}
                        onChange={(e) =>
                          setEditingSub({
                            ...editingSub,
                            amount: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="sm:col-span-2 h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                        title="续费金额"
                      />
                      <div className="sm:col-span-2 flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingSub(null)}
                          className="px-2 h-8 rounded border border-[#DCE0D8] text-[12px] bg-white cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="px-2.5 h-8 rounded bg-[#137660] text-white text-[12px] cursor-pointer"
                        >
                          存
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={sub.id}
                    className="p-5 flex flex-wrap items-center justify-between gap-3 group"
                  >
                    <div className="space-y-1">
                      <div className="text-[15px] font-semibold text-[#1C211E]">{sub.name}</div>
                      <div className="text-[12.5px] text-[#5B6660] flex flex-wrap items-center gap-1.5">
                        <span>连续</span>
                        <strong className="font-mono tabular-nums text-[#9A5B13]">
                          {sub.unusedDays} 天
                        </strong>
                        <span>未打开 ·</span>
                        <strong className="font-mono tabular-nums text-[#1C211E]">
                          {sub.renewInDays} 天后
                        </strong>
                        <span>{sub.cycle}</span>
                        <SensitiveValue value={sub.amount} />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {sub.handled ? (
                        <span className="text-[12.5px] text-[#137660] font-medium">✓ 已标记处理</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => markSubscriptionHandled(sub.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium cursor-pointer"
                        >
                          标记去处理退订
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingSub({ ...sub })}
                        className="p-1.5 rounded text-[#86918B] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                        title="编辑订阅"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSubscription(sub.id)}
                        className="p-1.5 rounded text-[#86918B] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                        title="删除订阅"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // NESTED SUB-PAGE 3: Buy-Before-Check Home Drawer Inventory (Full CRUD)
  // =========================================================================
  if (subPage === 'inventory') {
    const handleAddInv = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newInv.name.trim()) return;
      const kws = newInv.keywords
        .split(/[，,\s]+/)
        .map((k) => k.trim())
        .filter(Boolean);
      addInventoryItem({
        name: newInv.name.trim(),
        quantity: newInv.quantity.trim() || '1 件',
        location: newInv.location.trim() || '待登记存放位置',
        keywords: kws.length > 0 ? kws : [newInv.name.trim()],
        lastChecked: '今天',
      });
      setNewInv({ name: '', quantity: '', location: '', keywords: '' });
      setShowAddInv(false);
    };

    return (
      <div className="h-full overflow-y-auto px-6 py-6">
        <div className="max-w-[820px] mx-auto space-y-5">
          <SubPageBackHeader
            title="买前查重 · 家里抽屉库存"
            rightAction={
              <button
                type="button"
                onClick={() => setShowAddInv((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>录入库存物品</span>
              </button>
            }
          />

          {showAddInv && (
            <form
              onSubmit={handleAddInv}
              className="bg-white rounded-xl border border-[#137660]/40 p-4 space-y-3"
            >
              <div className="text-[13px] font-semibold text-[#1C211E]">新增抽屉常备库存</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  required
                  value={newInv.name}
                  onChange={(e) => setNewInv((d) => ({ ...d, name: e.target.value }))}
                  placeholder="物品名称 *"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <input
                  value={newInv.quantity}
                  onChange={(e) => setNewInv((d) => ({ ...d, quantity: e.target.value }))}
                  placeholder="余量（如：还剩 3 根）"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <input
                  value={newInv.location}
                  onChange={(e) => setNewInv((d) => ({ ...d, location: e.target.value }))}
                  placeholder="存放位置（如：书房左二抽屉）"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  value={newInv.keywords}
                  onChange={(e) => setNewInv((d) => ({ ...d, keywords: e.target.value }))}
                  placeholder="检索关键词（逗号分隔，如：充电线, 线材）"
                  className="flex-1 h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12px] outline-none focus:border-[#137660]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddInv(false)}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                  >
                    入库保存
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-4">
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#DCE0D8] bg-[#FAFBF9] focus-within:border-[#137660]">
              <Search className="w-4 h-4 text-[#7B857F]" />
              <input
                type="text"
                value={invQuery}
                onChange={(e) => setInvQuery(e.target.value)}
                placeholder="搜家里还有没有：杜邦线 / Type-C线 / 理线 / 电池 / 螺丝…"
                className="flex-1 text-[13.5px] bg-transparent outline-none"
              />
              {invQuery && (
                <button
                  type="button"
                  onClick={() => setInvQuery('')}
                  className="text-[12px] text-[#137660] hover:underline cursor-pointer"
                >
                  清空
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#7B857F]">
              <span>快捷查重：</span>
              {['杜邦线', 'Type-C线', '理线', '电池', '螺丝'].map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setInvQuery(kw)}
                  className="px-2.5 py-1 rounded-md bg-[#F2F4F0] hover:bg-[#EBF5F2] hover:text-[#137660] text-[#454E49] cursor-pointer"
                >
                  {kw}
                </button>
              ))}
            </div>

            <div className="divide-y divide-[#F0F2EE] border border-[#ECEFE9] rounded-lg">
              {matchedInventory.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-[#7B857F]">
                  库存表里没有“{invQuery}”，可以放心下单采购。
                </div>
              ) : (
                matchedInventory.map((item) => {
                  if (editingInv?.id === item.id) {
                    return (
                      <form
                        id={item.id} key={item.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          updateInventoryItem(editingInv);
                          setEditingInv(null);
                        }}
                        className="p-3.5 bg-[#FAFBF9] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          value={editingInv.name}
                          onChange={(e) => setEditingInv({ ...editingInv, name: e.target.value })}
                          className="sm:col-span-4 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white"
                        />
                        <input
                          value={editingInv.location}
                          onChange={(e) =>
                            setEditingInv({ ...editingInv, location: e.target.value })
                          }
                          className="sm:col-span-4 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white"
                        />
                        <input
                          value={editingInv.quantity}
                          onChange={(e) =>
                            setEditingInv({ ...editingInv, quantity: e.target.value })
                          }
                          className="sm:col-span-2 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white"
                        />
                        <div className="sm:col-span-2 flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingInv(null)}
                            className="px-2 h-8 rounded border border-[#DCE0D8] text-[12px] bg-white cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            className="px-2.5 h-8 rounded bg-[#137660] text-white text-[12px] cursor-pointer"
                          >
                            存
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      id={item.id} key={item.id}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              id: 'inv-edit',
                              label: '修改余量或位置',
                              icon: Edit3,
                              onClick: () => setEditingInv({ ...item }),
                            },
                            {
                              id: 'inv-copy',
                              label: '复制存放位置',
                              icon: Copy,
                              onClick: () => {
                                navigator.clipboard
                                  ?.writeText(`${item.name}：${item.location}`)
                                  .catch(() => {});
                                showToast('已复制物品存放位置');
                              },
                            },
                            {
                              id: 'inv-del',
                              label: '移出库存表',
                              icon: Trash2,
                              danger: true,
                              dividerBefore: true,
                              onClick: () => deleteInventoryItem(item.id),
                            },
                          ],
                          item.name.slice(0, 14)
                        )
                      }
                      className="p-4 flex items-start justify-between gap-4 hover:bg-[#FAFBF9] group"
                    >
                      <div className="space-y-1">
                        <div className="text-[14px] font-medium text-[#1C211E]">{item.name}</div>
                        <div className="text-[12.5px] text-[#5B6660] flex items-center gap-1.5">
                          <Archive className="w-3.5 h-3.5 text-[#7B857F] shrink-0" />
                          <span>{item.location}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[12.5px] font-medium text-[#137660]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingInv({ ...item })}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#86918B] hover:text-[#137660] cursor-pointer transition-opacity"
                          title="修改余量/位置"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteInventoryItem(item.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#86918B] hover:text-[#A24336] cursor-pointer transition-opacity"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // NESTED SUB-PAGE 4: Contract Advance-Notice Radar (Full CRUD)
  // =========================================================================
  if (subPage === 'contracts') {
    const handleAddContract = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newContract.title.trim()) return;
      addContract({
        title: newContract.title.trim(),
        deadlineDate: newContract.deadlineDate.trim() || '待定',
        daysLeftToNotify: parseInt(newContract.daysLeftToNotify, 10) || 15,
        noticeRule: newContract.noticeRule.trim() || '需按约定提前通知对方确认续约或终止。',
        amountNote: newContract.amountNote.trim() || '暂未记录金额',
      });
      setNewContract({
        title: '',
        deadlineDate: new Date().toLocaleDateString('sv-SE'),
        daysLeftToNotify: '15',
        noticeRule: '',
        amountNote: '',
      });
      setShowAddContract(false);
    };

    return (
      <div className="h-full overflow-y-auto px-6 py-6">
        <div className="max-w-[820px] mx-auto space-y-5">
          <SubPageBackHeader
            title="契约提前通知期雷达"
            rightAction={
              <button
                type="button"
                onClick={() => setShowAddContract((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增契约节点</span>
              </button>
            }
          />

          {showAddContract && (
            <form
              onSubmit={handleAddContract}
              className="bg-white rounded-xl border border-[#137660]/40 p-4 space-y-3"
            >
              <div className="text-[13px] font-semibold text-[#1C211E]">登记合同 / 契约提前通知节点</div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  required
                  value={newContract.title}
                  onChange={(e) => setNewContract((d) => ({ ...d, title: e.target.value }))}
                  placeholder="契约标题 *"
                  className="sm:col-span-2 h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                />
                <input
                  value={newContract.deadlineDate}
                  onChange={(e) => setNewContract((d) => ({ ...d, deadlineDate: e.target.value }))}
                  placeholder="最晚通知日"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
                <input
                  type="number"
                  value={newContract.daysLeftToNotify}
                  onChange={(e) =>
                    setNewContract((d) => ({ ...d, daysLeftToNotify: e.target.value }))
                  }
                  placeholder="剩余天数"
                  className="h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                />
              </div>
              <input
                value={newContract.noticeRule}
                onChange={(e) => setNewContract((d) => ({ ...d, noticeRule: e.target.value }))}
                placeholder="提前通知条款说明（如：到期前 30 天书面通知不续约）"
                className="w-full h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
              />
              <div className="flex items-center justify-between gap-2">
                <input
                  value={newContract.amountNote}
                  onChange={(e) => setNewContract((d) => ({ ...d, amountNote: e.target.value }))}
                  placeholder="涉及金额/押金说明"
                  className="flex-1 h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12px] outline-none focus:border-[#137660]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddContract(false)}
                    className="px-3 py-1.5 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                  >
                    保存节点
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-3.5">
            {state.contracts.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E5E7E2] p-8 text-center text-[13px] text-[#86918B]">
                暂无登记的契约提前通知节点
              </div>
            ) : (
              state.contracts.map((c) => {
                if (editingContract?.id === c.id) {
                  return (
                    <form
                      key={c.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        updateContract(editingContract);
                        setEditingContract(null);
                      }}
                      className="p-5 rounded-xl bg-white border border-[#137660]/40 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          value={editingContract.title}
                          onChange={(e) =>
                            setEditingContract({ ...editingContract, title: e.target.value })
                          }
                          className="sm:col-span-2 h-8 px-2.5 rounded border border-[#DCE0D8] text-[13px]"
                        />
                        <input
                          value={editingContract.deadlineDate}
                          onChange={(e) =>
                            setEditingContract({ ...editingContract, deadlineDate: e.target.value })
                          }
                          className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] font-mono"
                        />
                        <input
                          type="number"
                          value={editingContract.daysLeftToNotify}
                          onChange={(e) =>
                            setEditingContract({
                              ...editingContract,
                              daysLeftToNotify: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] font-mono"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={editingContract.noticeRule}
                        onChange={(e) =>
                          setEditingContract({ ...editingContract, noticeRule: e.target.value })
                        }
                        className="w-full p-2.5 rounded border border-[#DCE0D8] text-[12.5px]"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <input
                          value={editingContract.amountNote}
                          onChange={(e) =>
                            setEditingContract({ ...editingContract, amountNote: e.target.value })
                          }
                          className="flex-1 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingContract(null)}
                            className="px-3 py-1 rounded border border-[#DCE0D8] text-[12px] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            className="px-3.5 py-1 rounded bg-[#137660] text-white text-[12px] cursor-pointer"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={c.id}
                    className={`p-5 rounded-xl border space-y-2.5 ${
                      c.daysLeftToNotify <= 7
                        ? 'bg-white border-[#E8D5B0]'
                        : 'bg-white border-[#E5E7E2]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-[15.5px] font-semibold text-[#1C211E]">{c.title}</h2>
                        <div className="text-[12.5px] text-[#9A5B13] font-medium mt-1 tabular-nums">
                          距最晚提前通知日（{c.deadlineDate}）还剩 {c.daysLeftToNotify} 天
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {c.acknowledged ? (
                          <span className="text-[12.5px] text-[#137660] font-medium">✓ 已重点关注</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => acknowledgeContract(c.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12.5px] font-medium cursor-pointer"
                          >
                            设为重点关注
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingContract({ ...c })}
                          className="p-1.5 rounded text-[#86918B] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                          title="编辑契约"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteContract(c.id)}
                          className="p-1.5 rounded text-[#86918B] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                          title="删除契约"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[13px] text-[#454E49] leading-relaxed">{c.noticeRule}</p>
                    <div className="text-[12px] text-[#737E78] flex items-center gap-1.5">
                      <span>涉及资金：</span>
                      <SensitiveValue value={c.amountNote} kind="note" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }
  return null
}
