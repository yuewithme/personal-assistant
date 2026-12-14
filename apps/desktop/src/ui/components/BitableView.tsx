import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Calendar,
  Edit3,
  FileText,
  Kanban,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';
import { BitableRow, WorkspaceFile } from '../types/assistant';
import { SensitiveValue } from './SensitiveValue';

const STATUS_COLUMNS: BitableRow['status'][] = [
  '待联系',
  '比价中',
  '已付订金',
  '待验收',
  '已确认',
];

function statusStyle(status: BitableRow['status']) {
  switch (status) {
    case '已确认':
    case '已付订金':
      return 'bg-[#EBF5F2] text-[#137660] border-[#C4E0D8]';
    case '比价中':
    case '待验收':
      return 'bg-[#FDF6E7] text-[#9A5B13] border-[#F0D9A8]';
    default:
      return 'bg-[#F2F4F0] text-[#5B6660] border-[#DCE0D8]';
  }
}

export function BitableView({ file }: { file: WorkspaceFile }) {
  const { navigate, updateBitableRow, addBitableRow, deleteBitableRow, openContextMenu } =
    useAssistant();
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'calendar'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BitableRow['status']>('all');
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [addingRow, setAddingRow] = useState(false);

  // Add row form
  const [newTitle, setNewTitle] = useState('');
  const [newVendor, setNewVendor] = useState('');
  const [newAmount, setNewAmount] = useState('0');
  const [newDate, setNewDate] = useState(new Date().toLocaleDateString('sv-SE'));

  const rows = file.bitableRows || [];
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.vendorOrPlace.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const activeRow = rows.find((r) => r.id === selectedRowId) || null;

  const handleAddRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addBitableRow(file.id, {
      title: newTitle.trim(),
      vendorOrPlace: newVendor.trim() || '待补充',
      status: '待联系',
      amount: parseFloat(newAmount) || 0,
      keyDate: newDate,
      evidenceNote: '新增本地台账行',
      notes: '',
    });
    setNewTitle('');
    setNewVendor('');
    setNewAmount('0');
    setAddingRow(false);
  };

  return (
    <div className="h-full flex flex-col bg-[#F7F8F6] relative">
      {/* Toolbar */}
      <div className="px-5 py-3 bg-white border-b border-[#E5E7E2] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-[#F2F4F0] p-1 rounded-lg">
            {[
              { id: 'table' as const, label: '表格视图', icon: Table2 },
              { id: 'kanban' as const, label: '看板视图', icon: Kanban },
              { id: 'calendar' as const, label: '日历视图', icon: Calendar },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] transition-colors cursor-pointer ${
                  viewMode === v.id
                    ? 'bg-white text-[#137660] font-medium shadow-2xs'
                    : 'text-[#5B6660] hover:text-[#1C211E]'
                }`}
              >
                <v.icon className="w-3.5 h-3.5" />
                <span>{v.label}</span>
              </button>
            ))}
          </div>
          <span className="text-[11.5px] text-[#7B857F] hidden md:inline">
            本地多视图 · 已绑定的提醒随日期改期
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#DCE0D8] bg-[#FAFBF9]">
            <Search className="w-3.5 h-3.5 text-[#7B857F]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="筛选台账…"
              className="text-[12px] bg-transparent outline-none w-32"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | BitableRow['status'])}
            className="text-[12px] bg-white border border-[#DCE0D8] rounded-md px-2 py-1 text-[#3F4843] outline-none"
          >
            <option value="all">全部状态</option>
            {STATUS_COLUMNS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setAddingRow((v) => !v)}
            className="px-3 py-1 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增记录</span>
          </button>
        </div>
      </div>

      {/* Inline Add Record Strip */}
      {addingRow && (
        <form
          onSubmit={handleAddRow}
          className="px-5 py-3 bg-[#F4F9F7] border-b border-[#D4E6DF] flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="事项 / 预订名称"
            className="px-2.5 py-1.5 rounded-md bg-white border border-[#DCE0D8] text-[12.5px] flex-1 min-w-[180px] outline-none focus:border-[#137660]"
          />
          <input
            type="text"
            value={newVendor}
            onChange={(e) => setNewVendor(e.target.value)}
            placeholder="商家 / 地点"
            className="px-2.5 py-1.5 rounded-md bg-white border border-[#DCE0D8] text-[12.5px] w-36 outline-none focus:border-[#137660]"
          />
          <input
            type="number"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            placeholder="金额"
            className="px-2.5 py-1.5 rounded-md bg-white border border-[#DCE0D8] text-[12.5px] w-24 font-mono outline-none focus:border-[#137660]"
          />
          <input
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-md bg-white border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-md bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
          >
            添加
          </button>
          <button
            type="button"
            onClick={() => setAddingRow(false)}
            className="px-2.5 py-1.5 rounded-md text-[12px] text-[#6B7670] cursor-pointer"
          >
            取消
          </button>
        </form>
      )}

      {/* Main Content Area */}
      <div className="flex-1 overflow-auto p-5">
        {viewMode === 'table' && (
          <div className="bg-white rounded-xl border border-[#E5E7E2] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[#F6F8F5] text-[#5B6660] border-b border-[#E5E7E2] text-[12px]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">事项 / 标的</th>
                    <th className="py-2.5 px-4 font-medium">商家 / 地点</th>
                    <th className="py-2.5 px-4 font-medium">状态</th>
                    <th className="py-2.5 px-4 font-medium text-right">约定金额</th>
                    <th className="py-2.5 px-4 font-medium">关键交付 / 入住日</th>
                    <th className="py-2.5 px-4 font-medium">关联凭证与提醒</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2EE]">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedRowId(row.id)}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              id: 'bt-edit',
                              label: '打开详情并编辑字段',
                              icon: Edit3,
                              onClick: () => setSelectedRowId(row.id),
                            },
                            {
                              id: 'bt-del',
                              label: '删除该条记录',
                              icon: Trash2,
                              danger: true,
                              dividerBefore: true,
                              onClick: () => {
                                deleteBitableRow(file.id, row.id);
                                if (selectedRowId === row.id) setSelectedRowId(null);
                              },
                            },
                          ],
                          row.title.slice(0, 16)
                        )
                      }
                      className={`hover:bg-[#F7FAF8] transition-colors cursor-pointer ${
                        selectedRowId === row.id ? 'bg-[#EBF5F2]/50' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-[#1C211E]">{row.title}</td>
                      <td className="py-3 px-4 text-[#515B55]">{row.vendorOrPlace}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11.5px] font-medium ${statusStyle(row.status)}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {row.amount > 0 ? (
                          <SensitiveValue value={row.amount} />
                        ) : (
                          <span className="text-[#8E9892] font-mono text-[12px]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[12.5px] text-[#3F4843]">
                        {row.keyDate}
                      </td>
                      <td className="py-3 px-4 text-[12px] text-[#6B7670]">
                        {row.linkedReminderTitle ? (
                          <span className="text-[#137660] inline-flex items-center gap-1">
                            <Bell className="w-3 h-3" />
                            <span className="truncate max-w-[200px]">{row.linkedReminderTitle}</span>
                          </span>
                        ) : (
                          <span>{row.evidenceNote}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {viewMode === 'kanban' && (
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3.5 items-start">
            {STATUS_COLUMNS.map((col) => {
              const colRows = filteredRows.filter((r) => r.status === col);
              return (
                <div
                  key={col}
                  className="bg-[#F0F2EE]/80 rounded-xl border border-[#E5E7E2] p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-[12.5px] font-semibold text-[#3F4843] px-1">
                    <span>{col}</span>
                    <span className="font-mono tabular-nums text-[11px] text-[#7B857F]">
                      {colRows.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {colRows.map((row) => (
                      <div
                        key={row.id}
                        onClick={() => setSelectedRowId(row.id)}
                        className="bg-white rounded-lg border border-[#E2E6DF] p-3 space-y-2 hover:border-[#137660]/50 transition-colors cursor-pointer"
                      >
                        <div className="text-[13px] font-medium text-[#1C211E] leading-snug">
                          {row.title}
                        </div>
                        <div className="text-[11.5px] text-[#737E78] flex items-center justify-between">
                          <span>{row.vendorOrPlace}</span>
                          <span className="font-mono tabular-nums">{row.keyDate}</span>
                        </div>
                        <div className="pt-1.5 border-t border-[#F0F2EE] flex items-center justify-between gap-1">
                          {row.amount > 0 ? (
                            <SensitiveValue value={row.amount} className="text-[11px]" />
                          ) : (
                            <span />
                          )}
                          <select
                            value={row.status}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              updateBitableRow(file.id, {
                                ...row,
                                status: e.target.value as BitableRow['status'],
                              })
                            }
                            className="text-[11px] bg-[#F7F8F6] border border-[#DCE0D8] rounded px-1.5 py-0.5 text-[#3F4843] cursor-pointer"
                          >
                            {STATUS_COLUMNS.map((st) => (
                              <option key={st} value={st}>
                                移至：{st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                    {colRows.length === 0 && (
                      <div className="py-4 text-center text-[11.5px] text-[#94A099]">暂无记录</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {viewMode === 'calendar' && (
          <div className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-3">
            <div className="text-[13px] font-semibold text-[#1C211E]">
              按关键日期（交付 / 入住 / 截止日）排布的时间日历
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {[...filteredRows]
                .sort((a, b) => a.keyDate.localeCompare(b.keyDate))
                .map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSelectedRowId(row.id)}
                    className="p-4 rounded-xl border border-[#E2E6DF] hover:border-[#137660] text-left space-y-2 transition-colors cursor-pointer bg-[#FAFBF9]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono tabular-nums text-[13px] font-semibold text-[#137660]">
                        {row.keyDate}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-medium ${statusStyle(row.status)}`}
                      >
                        {row.status}
                      </span>
                    </div>
                    <div className="text-[13.5px] font-medium text-[#1C211E]">{row.title}</div>
                    <div className="text-[12px] text-[#6B7670]">{row.vendorOrPlace}</div>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Slide-Out Row Detail Drawer */}
      {activeRow && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-[#1C211E]/15"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedRowId(null);
          }}
        >
          <div className="w-[410px] max-w-[92vw] h-full bg-white border-l border-[#E5E7E2] shadow-xl flex flex-col">
            <div className="px-5 py-4 border-b border-[#E5E7E2] flex items-start justify-between gap-2">
              <div>
                <div className="text-[11.5px] text-[#137660] font-medium">台账详情卡</div>
                <h3 className="text-[15.5px] font-semibold text-[#1C211E] mt-0.5">
                  {activeRow.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRowId(null)}
                className="p-1 text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[13px]">
              <div>
                <label className="block text-[11.5px] text-[#737E78] mb-1">事项 / 标的名称</label>
                <input
                  type="text"
                  value={activeRow.title}
                  onChange={(e) =>
                    updateBitableRow(file.id, { ...activeRow, title: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#D5D9D1] bg-white text-[13px] font-medium text-[#1C211E] outline-none focus:border-[#137660]"
                />
              </div>

              <div>
                <label className="block text-[11.5px] text-[#737E78] mb-1">商家 / 地点</label>
                <input
                  type="text"
                  value={activeRow.vendorOrPlace}
                  onChange={(e) =>
                    updateBitableRow(file.id, { ...activeRow, vendorOrPlace: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#D5D9D1] bg-white text-[12.5px] outline-none focus:border-[#137660]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] text-[#737E78] mb-1">当前状态</label>
                  <select
                    value={activeRow.status}
                    onChange={(e) =>
                      updateBitableRow(file.id, {
                        ...activeRow,
                        status: e.target.value as BitableRow['status'],
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#D5D9D1] bg-white text-[12.5px]"
                  >
                    {STATUS_COLUMNS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11.5px] text-[#737E78] mb-1">约定金额（¥）</label>
                  <input
                    type="number"
                    value={activeRow.amount}
                    onChange={(e) =>
                      updateBitableRow(file.id, {
                        ...activeRow,
                        amount: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#D5D9D1] bg-white text-[12.5px] font-mono outline-none focus:border-[#137660]"
                  />
                </div>
              </div>

              {/* Date field with automatic linked reminder sync */}
              <div className="p-3.5 rounded-lg bg-[#F4F9F7] border border-[#CFE4DC] space-y-2">
                <label className="block text-[12px] font-medium text-[#137660]">
                  关键交付 / 入住日期（修改将联动同步关联提醒）
                </label>
                <input
                  type="date"
                  value={activeRow.keyDate}
                  onChange={(e) =>
                    updateBitableRow(file.id, { ...activeRow, keyDate: e.target.value }, true)
                  }
                  className="w-full px-3 py-1.5 rounded-md bg-white border border-[#C4E0D8] font-mono text-[13px] outline-none focus:border-[#137660]"
                />
                {activeRow.linkedReminderTitle && (
                  <div className="text-[11.5px] text-[#455B54] flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-[#137660] shrink-0" />
                    <span>已绑定提醒：{activeRow.linkedReminderTitle}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11.5px] text-[#737E78] mb-1">关联凭证原件说明</label>
                <input
                  type="text"
                  value={activeRow.evidenceNote}
                  onChange={(e) =>
                    updateBitableRow(file.id, { ...activeRow, evidenceNote: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#FAFBF9] border border-[#DCE0D8] text-[12.5px] text-[#2A312D] outline-none focus:border-[#137660] focus:bg-white"
                />
              </div>

              {activeRow.linkedDocId && activeRow.linkedDocTitle && (
                <div>
                  <div className="text-[11.5px] text-[#737E78] mb-1">关联本地文档</div>
                  <button
                    type="button"
                    onClick={() => {
                      navigate({ type: 'file', fileId: activeRow.linkedDocId! });
                      setSelectedRowId(null);
                    }}
                    className="w-full p-2.5 rounded-lg border border-[#DCE0D8] hover:border-[#137660] flex items-center justify-between text-[12.5px] text-[#137660] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>{activeRow.linkedDocTitle}</span>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div>
                <label className="block text-[11.5px] text-[#737E78] mb-1">补充说明</label>
                <textarea
                  rows={3}
                  value={activeRow.notes}
                  onChange={(e) =>
                    updateBitableRow(file.id, { ...activeRow, notes: e.target.value })
                  }
                  placeholder="补充条款、约定或验收细节…"
                  className="w-full p-2.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#454E49] leading-relaxed outline-none focus:border-[#137660]"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-[#FAFBF9] border-t border-[#E5E7E2] flex items-center justify-between">
              <span className="text-[11.5px] text-[#86918B]">改动即时写回本地台账</span>
              <button
                type="button"
                onClick={() => {
                  deleteBitableRow(file.id, activeRow.id);
                  setSelectedRowId(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[12px] text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>删除此记录</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
