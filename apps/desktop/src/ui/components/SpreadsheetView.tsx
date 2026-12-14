import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowUpDown,
  Bold,
  ChevronDown,
  ChevronUp,
  Columns,
  Download,
  Eraser,
  Filter,
  Grid3x3,
  Italic,
  Layers,
  Maximize2,
  Menu,
  Merge,
  MessageSquarePlus,
  Minimize2,
  Minus,
  PaintBucket,
  Paintbrush,
  Percent,
  Plus,
  PlusCircle,
  Redo2,
  Replace,
  Search,
  SplitSquareHorizontal,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
  WrapText,
  X,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';
import {
  SpreadsheetCellStyle,
  SpreadsheetMerge,
  SpreadsheetSheet,
  WorkspaceFile,
} from '../types/assistant';

/**
 * Decoupled Feishu-Style Local Spreadsheet Workbench (.xlsx)
 * Structured cleanly so Electron can mount Univer / SheetJS engine directly without touching shell code.
 */

interface CellCoord {
  r: number;
  c: number;
}

interface SelectionRange {
  start: CellCoord;
  end: CellCoord;
}

const FILL_SWATCHES = [
  { label: '无填充', value: '' },
  { label: '薄荷表头', value: '#D8F5EE' },
  { label: '翠绿高亮', value: '#5CE1C0' },
  { label: '青柠进度', value: '#B5DA2E' },
  { label: '浅蓝底色', value: '#E5ECFA' },
  { label: '暖黄提示', value: '#FFF4CC' },
  { label: '柔粉提醒', value: '#FDE8E8' },
  { label: '浅灰底色', value: '#F2F3F5' },
  { label: '纯白', value: '#FFFFFF' },
];

const TEXT_SWATCHES = [
  { label: '默认墨黑', value: '#1F2329' },
  { label: '次级灰', value: '#646A73' },
  { label: '飞书蓝', value: '#3370FF' },
  { label: '松石绿', value: '#137660' },
  { label: '暖琥珀', value: '#B45309' },
  { label: '警示红', value: '#DC2626' },
  { label: '纯白', value: '#FFFFFF' },
];

const FONT_FAMILIES = [
  { label: '默认字体', value: '' },
  { label: '微软雅黑', value: '"Microsoft YaHei", sans-serif' },
  { label: '苹方 / 无衬线', value: 'system-ui, -apple-system, sans-serif' },
  { label: '等宽数据体', value: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
];

const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 24];

function nextColLabel(existing: string[]): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < alphabet.length; i++) {
    if (!existing.includes(alphabet[i])) return alphabet[i];
  }
  return `A${alphabet[existing.length % 26]}`;
}

function normalizeRange(sel: SelectionRange) {
  return {
    r1: Math.min(sel.start.r, sel.end.r),
    r2: Math.max(sel.start.r, sel.end.r),
    c1: Math.min(sel.start.c, sel.end.c),
    c2: Math.max(sel.start.c, sel.end.c),
  };
}

function findMergeAt(merges: SpreadsheetMerge[] | undefined, r: number, c: number): SpreadsheetMerge | null {
  if (!merges || merges.length === 0) return null;
  for (const m of merges) {
    if (r >= m.startRow && r <= m.endRow && c >= m.startCol && c <= m.endCol) {
      return m;
    }
  }
  return null;
}

/** Safe formula evaluator supporting =SUM(A1:A5), =AVERAGE(A1:A5), =C2-D2, =C2+D2, =C2*D2, =C2/D2 */
function evaluateCellFormula(raw: string, sheet: SpreadsheetSheet): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('=')) return raw;
  const expr = trimmed.slice(1).trim().toUpperCase();

  const getCellNumber = (colLabel: string, rowNum1Based: number): number => {
    const row = sheet.rows[rowNum1Based - 1];
    if (!row) return 0;
    const val = row.cells[colLabel] ?? '';
    const cleaned = val.replace(/[¥￥,%]/g, '').trim();
    const n = parseFloat(cleaned);
    return Number.isNaN(n) ? 0 : n;
  };

  // SUM / AVERAGE over range e.g. SUM(C2:C6)
  const aggMatch = expr.match(/^(SUM|AVERAGE|AVG|COUNT)\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/);
  if (aggMatch) {
    const [, fn, cStart, rStartStr, cEnd, rEndStr] = aggMatch;
    const cIdx1 = sheet.columns.indexOf(cStart);
    const cIdx2 = sheet.columns.indexOf(cEnd);
    const r1 = parseInt(rStartStr, 10);
    const r2 = parseInt(rEndStr, 10);
    if (cIdx1 !== -1 && cIdx2 !== -1) {
      const nums: number[] = [];
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
        for (let ci = Math.min(cIdx1, cIdx2); ci <= Math.max(cIdx1, cIdx2); ci++) {
          const colKey = sheet.columns[ci];
          const rawCell = sheet.rows[r - 1]?.cells[colKey];
          if (rawCell !== undefined && rawCell !== '') {
            nums.push(getCellNumber(colKey, r));
          }
        }
      }
      if (fn === 'COUNT') return String(nums.length);
      const sum = nums.reduce((a, b) => a + b, 0);
      if (fn === 'SUM') return Number.isInteger(sum) ? String(sum) : sum.toFixed(2);
      if (nums.length === 0) return '0';
      return (sum / nums.length).toFixed(2);
    }
  }

  // Binary arithmetic between two cells or cell & constant e.g. C2-D2, C2*1.1
  const binMatch = expr.match(/^([A-Z]+)(\d+)\s*([+\-*/])\s*([A-Z]+)(\d+)$/);
  if (binMatch) {
    const [, c1, r1, op, c2, r2] = binMatch;
    const a = getCellNumber(c1, parseInt(r1, 10));
    const b = getCellNumber(c2, parseInt(r2, 10));
    let res = 0;
    if (op === '+') res = a + b;
    else if (op === '-') res = a - b;
    else if (op === '*') res = a * b;
    else if (op === '/') res = b === 0 ? 0 : a / b;
    return Number.isInteger(res) ? String(res) : res.toFixed(2);
  }

  return raw;
}

function formatDisplayValue(raw: string, style?: SpreadsheetCellStyle): string {
  if (!raw) return '';
  if (!style?.numFormat || style.numFormat === 'general') return raw;
  const cleaned = raw.replace(/[¥￥,%]/g, '').trim();
  const num = parseFloat(cleaned);
  if (Number.isNaN(num)) return raw;
  const dec = style.decimals ?? (style.numFormat === 'currency' ? 0 : 1);
  if (style.numFormat === 'currency') {
    return `¥${num.toLocaleString('zh-CN', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
  }
  if (style.numFormat === 'percent') {
    const pct = Math.abs(num) <= 1 ? num * 100 : num;
    return `${pct.toFixed(dec)}%`;
  }
  return raw;
}

export function SpreadsheetView({ file }: { file: WorkspaceFile }) {
  const { saveSpreadsheetSheets, openContextMenu, showToast } = useAssistant();

  const sheets = file.sheets || [];
  const [activeSheetId, setActiveSheetId] = useState(sheets[0]?.id || '');

  // Undo / Redo snapshots per file
  const [undoStack, setUndoStack] = useState<SpreadsheetSheet[][]>([]);
  const [redoStack, setRedoStack] = useState<SpreadsheetSheet[][]>([]);

  // Selection & inline editing state
  const [selection, setSelection] = useState<SelectionRange>({
    start: { r: 0, c: 0 },
    end: { r: 0, c: 0 },
  });
  const [isDraggingSelect, setIsDraggingSelect] = useState(false);
  const [editingCell, setEditingCell] = useState<CellCoord | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const originalValue=useRef('')


  // UI chrome states
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGridlines, setShowGridlines] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [formatPainterStyle, setFormatPainterStyle] = useState<SpreadsheetCellStyle | null>(null);

  // Dropdown / panel states
  const [openDropdown, setOpenDropdown] = useState<
    null | 'menu' | 'insert' | 'fill' | 'text' | 'freeze' | 'sort' | 'sheets' | 'numfmt'
  >(null);
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [filterKeyword, setFilterKeyword] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [commentPopoverOpen, setCommentPopoverOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');

  // Sheet tab inline rename
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameSheetDraft, setRenameSheetDraft] = useState('');

  // Column resizing
  const resizeStateRef = useRef<{ colKey: string; startX: number; startWidth: number } | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);

  // Sync active sheet when file changes
  useEffect(() => {
    const firstId = file.sheets?.[0]?.id || '';
    setActiveSheetId(firstId);
    setSelection({ start: { r: 0, c: 0 }, end: { r: 0, c: 0 } });
    setEditingCell(null);
    setUndoStack([]);
    setRedoStack([]);
    setOpenDropdown(null);
    setFormatPainterStyle(null);
    setCommentPopoverOpen(false);
  }, [file.id]);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!openDropdown) return;
    const onDocClick = () => setOpenDropdown(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [openDropdown]);

  // Global mouseup to end drag selection
  useEffect(() => {
    const onUp = () => setIsDraggingSelect(false);
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

  // Auto-focus inline cell textarea
  useEffect(() => {
    if (editingCell && editTextareaRef.current) {
      editTextareaRef.current.focus();
      const len = editTextareaRef.current.value.length;
      editTextareaRef.current.setSelectionRange(len, len);
    }
  }, [editingCell]);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0],
    [sheets, activeSheetId]
  );

  // Persist helper with undo stack
  const commitSheets = useCallback(
    (nextSheets: SpreadsheetSheet[], skipHistory = false) => {
      if (!skipHistory) {
        setUndoStack((prev) => [...prev.slice(-29), sheets]);
        setRedoStack([]);
      }
      saveSpreadsheetSheets(file.id, nextSheets);
    },
    [file.id, saveSpreadsheetSheets, sheets]
  );

  const updateActiveSheet = useCallback(
    (updater: (sheet: SpreadsheetSheet) => SpreadsheetSheet, skipHistory = false) => {
      if (!activeSheet) return;
      const next = sheets.map((s) => (s.id === activeSheet.id ? updater(s) : s));
      commitSheets(next, skipHistory);
    },
    [activeSheet, sheets, commitSheets]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r.slice(-29), sheets]);
    setUndoStack((u) => u.slice(0, -1));
    saveSpreadsheetSheets(file.id, prev);
    showToast('已撤销上一步操作');
  }, [undoStack, sheets, file.id, saveSpreadsheetSheets, showToast]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u.slice(-29), sheets]);
    setRedoStack((r) => r.slice(0, -1));
    saveSpreadsheetSheets(file.id, next);
    showToast('已重做操作');
  }, [redoStack, sheets, file.id, saveSpreadsheetSheets, showToast]);

  // Column drag resize listeners
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!resizeStateRef.current || !activeSheet) return;
      const { colKey, startX, startWidth } = resizeStateRef.current;
      const nextW = Math.max(60, Math.min(520, startWidth + (e.clientX - startX)));
      const nextSheets = sheets.map((s) =>
        s.id === activeSheet.id
          ? { ...s, colWidths: { ...(s.colWidths || {}), [colKey]: nextW } }
          : s
      );
      saveSpreadsheetSheets(file.id, nextSheets);
    };
    const onMouseUp = () => {
      resizeStateRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [activeSheet, file.id, saveSpreadsheetSheets, sheets]);

  if (!activeSheet) {
    return (
      <div className="flex h-full items-center justify-center bg-white text-[13px] text-[#646A73]">
        暂无工作表数据
      </div>
    );
  }

  const columns = activeSheet.columns;
  const rows = activeSheet.rows;
  const freezeCols = Math.min(activeSheet.freezeCols ?? 0, columns.length);

  // Active cell (resolved to merge origin if inside a merged cell)
  const rawActive = selection.start;
  const activeMerge = findMergeAt(activeSheet.merges, rawActive.r, rawActive.c);
  const activeCoord: CellCoord = activeMerge
    ? { r: activeMerge.startRow, c: activeMerge.startCol }
    : {
        r: Math.min(rawActive.r, Math.max(0, rows.length - 1)),
        c: Math.min(rawActive.c, Math.max(0, columns.length - 1)),
      };
  const activeColKey = columns[activeCoord.c] || 'A';
  const activeRowObj = rows[activeCoord.r];
  const activeCellStyle: SpreadsheetCellStyle = activeRowObj?.styles?.[activeColKey] || {};
  const activeRawValue =
    activeRowObj?.formulas?.[activeColKey] ?? activeRowObj?.cells?.[activeColKey] ?? '';

  const normSel = normalizeRange(selection);
  const isMultiCellSelected = normSel.r1 !== normSel.r2 || normSel.c1 !== normSel.c2;

  const cellRefLabel = useMemo(() => {
    const startLabel = `${columns[activeCoord.c] || 'A'}${activeCoord.r + 1}`;
    if (isMultiCellSelected) {
      const endLabel = `${columns[normSel.c2] || 'A'}${normSel.r2 + 1}`;
      return `${columns[normSel.c1] || 'A'}${normSel.r1 + 1}:${endLabel}`;
    }
    return startLabel;
  }, [columns, activeCoord, isMultiCellSelected, normSel]);

  // Selection statistics (Count & Sum)
  const selectionStats = useMemo(() => {
    let count = 0;
    let sum = 0;
    let numericCount = 0;
    for (let r = normSel.r1; r <= normSel.r2; r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = normSel.c1; c <= normSel.c2; c++) {
        const m = findMergeAt(activeSheet.merges, r, c);
        if (m && (m.startRow !== r || m.startCol !== c)) continue;
        const colKey = columns[c];
        const val = row.cells[colKey] || '';
        if (val.trim() !== '') {
          count++;
          const num = parseFloat(val.replace(/[¥￥,%]/g, ''));
          if (!Number.isNaN(num) && /^[\s¥￥+-]*\d+(\.\d+)?%?$/.test(val.trim())) {
            sum += num;
            numericCount++;
          }
        }
      }
    }
    return { count: Math.max(count, 1), sum, numericCount };
  }, [normSel, rows, columns, activeSheet.merges]);

  // Sticky left offsets for frozen columns
  const ROW_NUM_WIDTH = 42;
  const colWidths = useMemo(() => {
    return columns.map((col) => activeSheet.colWidths?.[col] ?? 128);
  }, [columns, activeSheet.colWidths]);

  const stickyLeftOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = ROW_NUM_WIDTH;
    for (let i = 0; i < columns.length; i++) {
      offsets.push(acc);
      acc += colWidths[i];
    }
    return offsets;
  }, [columns.length, colWidths]);

  // Commit cell value edit
  const setCellValue = useCallback(
    (rIdx: number, cIdx: number, inputVal: string) => {
      const colKey = columns[cIdx];
      if (!colKey) return;
      updateActiveSheet((sh) => {
        const isFormula = inputVal.trim().startsWith('=');
        const updatedRows = sh.rows.map((row, idx) => {
          if (idx !== rIdx) return row;
          const nextCells = { ...row.cells };
          const nextFormulas = { ...(row.formulas || {}) };
          if (isFormula) {
            nextFormulas[colKey] = inputVal.trim();
            nextCells[colKey] = evaluateCellFormula(inputVal, sh);
          } else {
            delete nextFormulas[colKey];
            nextCells[colKey] = inputVal;
          }
          return { ...row, cells: nextCells, formulas: nextFormulas };
        });
        // Re-evaluate all formula cells across sheet so dependent formulas stay live
        const tempSheet = { ...sh, rows: updatedRows };
        const recalcedRows = updatedRows.map((row) => {
          if (!row.formulas || Object.keys(row.formulas).length === 0) return row;
          const nextCells = { ...row.cells };
          for (const [fCol, fExpr] of Object.entries(row.formulas)) {
            nextCells[fCol] = evaluateCellFormula(fExpr, tempSheet);
          }
          return { ...row, cells: nextCells };
        });
        return { ...sh, rows: recalcedRows };
      });
    },
    [columns, updateActiveSheet]
  );

  // Apply style patch to all cells in current selection
  const applyStyleToSelection = useCallback(
    (patch: Partial<SpreadsheetCellStyle> | ((curr: SpreadsheetCellStyle) => SpreadsheetCellStyle)) => {
      updateActiveSheet((sh) => {
        const nextRows = sh.rows.map((row, rIdx) => {
          if (rIdx < normSel.r1 || rIdx > normSel.r2) return row;
          const nextStyles = { ...(row.styles || {}) };
          for (let cIdx = normSel.c1; cIdx <= normSel.c2; cIdx++) {
            const colKey = sh.columns[cIdx];
            if (!colKey) continue;
            const curr = nextStyles[colKey] || {};
            nextStyles[colKey] =
              typeof patch === 'function' ? patch(curr) : { ...curr, ...patch };
          }
          return { ...row, styles: nextStyles };
        });
        return { ...sh, rows: nextRows };
      });
    },
    [normSel, updateActiveSheet]
  );

  const handleClearFormatting = () => {
    applyStyleToSelection(() => ({}));
    showToast('已清除选中区域格式');
  };

  const handleClearValues = () => {
    updateActiveSheet((sh) => ({
      ...sh,
      rows: sh.rows.map((row, rIdx) => {
        if (rIdx < normSel.r1 || rIdx > normSel.r2) return row;
        const nextCells = { ...row.cells };
        const nextFormulas = { ...(row.formulas || {}) };
        for (let cIdx = normSel.c1; cIdx <= normSel.c2; cIdx++) {
          const colKey = sh.columns[cIdx];
          if (colKey) {
            nextCells[colKey] = '';
            delete nextFormulas[colKey];
          }
        }
        return { ...row, cells: nextCells, formulas: nextFormulas };
      }),
    }));
  };

  // Merge or Split cells
  const handleToggleMerge = () => {
    if (activeMerge && !isMultiCellSelected) {
      updateActiveSheet((sh) => ({
        ...sh,
        merges: (sh.merges || []).filter(
          (m) =>
            !(
              m.startRow === activeMerge.startRow &&
              m.endRow === activeMerge.endRow &&
              m.startCol === activeMerge.startCol &&
              m.endCol === activeMerge.endCol
            )
        ),
      }));
      showToast('已拆分合并单元格');
      return;
    }

    if (!isMultiCellSelected) {
      showToast('请先按住鼠标左键拖动选中多个单元格再合并');
      return;
    }

    updateActiveSheet((sh) => {
      // Remove overlapping merges
      const kept = (sh.merges || []).filter(
        (m) =>
          m.endRow < normSel.r1 ||
          m.startRow > normSel.r2 ||
          m.endCol < normSel.c1 ||
          m.startCol > normSel.c2
      );
      // Keep top-left non-empty content
      const originKey = sh.columns[normSel.c1];
      let firstVal = sh.rows[normSel.r1]?.cells[originKey] || '';
      if (!firstVal) {
        for (let r = normSel.r1; r <= normSel.r2 && !firstVal; r++) {
          for (let c = normSel.c1; c <= normSel.c2 && !firstVal; c++) {
            const v = sh.rows[r]?.cells[sh.columns[c]];
            if (v) firstVal = v;
          }
        }
      }
      const nextRows = sh.rows.map((row, rIdx) => {
        if (rIdx < normSel.r1 || rIdx > normSel.r2) return row;
        const nextCells = { ...row.cells };
        for (let cIdx = normSel.c1; cIdx <= normSel.c2; cIdx++) {
          const ck = sh.columns[cIdx];
          if (rIdx === normSel.r1 && cIdx === normSel.c1) {
            nextCells[ck] = firstVal;
          } else {
            nextCells[ck] = '';
          }
        }
        return { ...row, cells: nextCells };
      });
      return {
        ...sh,
        rows: nextRows,
        merges: [
          ...kept,
          {
            startRow: normSel.r1,
            endRow: normSel.r2,
            startCol: normSel.c1,
            endCol: normSel.c2,
          },
        ],
      };
    });
    setSelection({
      start: { r: normSel.r1, c: normSel.c1 },
      end: { r: normSel.r1, c: normSel.c1 },
    });
    showToast('已合并选中单元格');
  };

  // Row / Column insertion & deletion (adjusting merge indices safely)
  const insertRowAt = (targetIdx: number) => {
    updateActiveSheet((sh) => {
      const newRow = { id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, cells: {} };
      const nextRows = [...sh.rows];
      nextRows.splice(targetIdx, 0, newRow);
      const nextMerges = (sh.merges || []).map((m) => {
        if (m.startRow >= targetIdx) {
          return { ...m, startRow: m.startRow + 1, endRow: m.endRow + 1 };
        }
        if (m.endRow >= targetIdx) {
          return { ...m, endRow: m.endRow + 1 };
        }
        return m;
      });
      return { ...sh, rows: nextRows, merges: nextMerges };
    });
    showToast(`已在第 ${targetIdx + 1} 行处插入新行`);
  };

  const deleteRowAt = (targetIdx: number) => {
    if (rows.length <= 1) {
      showToast('至少保留 1 行数据');
      return;
    }
    updateActiveSheet((sh) => {
      const nextRows = sh.rows.filter((_, i) => i !== targetIdx);
      const nextMerges = (sh.merges || [])
        .map((m) => {
          if (m.endRow < targetIdx) return m;
          if (m.startRow > targetIdx) return { ...m, startRow: m.startRow - 1, endRow: m.endRow - 1 };
          // targetIdx is inside merge
          if (m.startRow === m.endRow) return null;
          return { ...m, endRow: m.endRow - 1 };
        })
        .filter((m): m is SpreadsheetMerge => m !== null && (m.startRow !== m.endRow || m.startCol !== m.endCol));
      return { ...sh, rows: nextRows, merges: nextMerges };
    });
    setSelection({
      start: { r: Math.max(0, targetIdx - 1), c: activeCoord.c },
      end: { r: Math.max(0, targetIdx - 1), c: activeCoord.c },
    });
    showToast(`已删除第 ${targetIdx + 1} 行`);
  };

  const insertColAt = (targetIdx: number) => {
    updateActiveSheet((sh) => {
      const label = nextColLabel(sh.columns);
      const nextCols = [...sh.columns];
      nextCols.splice(targetIdx, 0, label);
      const nextMerges = (sh.merges || []).map((m) => {
        if (m.startCol >= targetIdx) {
          return { ...m, startCol: m.startCol + 1, endCol: m.endCol + 1 };
        }
        if (m.endCol >= targetIdx) {
          return { ...m, endCol: m.endCol + 1 };
        }
        return m;
      });
      return {
        ...sh,
        columns: nextCols,
        colWidths: { ...(sh.colWidths || {}), [label]: 128 },
        merges: nextMerges,
      };
    });
    showToast('已插入新列');
  };

  const deleteColAt = (targetIdx: number) => {
    if (columns.length <= 1) {
      showToast('至少保留 1 列');
      return;
    }
    const colKey = columns[targetIdx];
    updateActiveSheet((sh) => {
      const nextCols = sh.columns.filter((_, i) => i !== targetIdx);
      const nextRows = sh.rows.map((row) => {
        const nextCells = { ...row.cells };
        const nextStyles = { ...(row.styles || {}) };
        delete nextCells[colKey];
        delete nextStyles[colKey];
        return { ...row, cells: nextCells, styles: nextStyles };
      });
      const nextMerges = (sh.merges || [])
        .map((m) => {
          if (m.endCol < targetIdx) return m;
          if (m.startCol > targetIdx) return { ...m, startCol: m.startCol - 1, endCol: m.endCol - 1 };
          if (m.startCol === m.endCol) return null;
          return { ...m, endCol: m.endCol - 1 };
        })
        .filter((m): m is SpreadsheetMerge => m !== null && (m.startRow !== m.endRow || m.startCol !== m.endCol));
      return {
        ...sh,
        columns: nextCols,
        rows: nextRows,
        merges: nextMerges,
        freezeCols: Math.min(sh.freezeCols ?? 0, nextCols.length),
      };
    });
    showToast(`已删除 ${colKey} 列`);
  };

  // Sort rows below header rows (preserves merged header rows at top)
  const handleSortColumn = (dir: 'asc' | 'desc') => {
    const headerCount = (activeSheet.merges || []).reduce(
      (maxR, m) => (m.startRow <= 1 ? Math.max(maxR, m.endRow + 1) : maxR),
      1
    );
    updateActiveSheet((sh) => {
      const headerRows = sh.rows.slice(0, headerCount);
      const bodyRows = [...sh.rows.slice(headerCount)];
      bodyRows.sort((a, b) => {
        const va = (a.cells[activeColKey] || '').trim();
        const vb = (b.cells[activeColKey] || '').trim();
        if (!va && !vb) return 0;
        if (!va) return 1;
        if (!vb) return -1;
        const na = parseFloat(va.replace(/[¥￥,%]/g, ''));
        const nb = parseFloat(vb.replace(/[¥￥,%]/g, ''));
        if (!Number.isNaN(na) && !Number.isNaN(nb)) {
          return dir === 'asc' ? na - nb : nb - na;
        }
        return dir === 'asc' ? va.localeCompare(vb, 'zh-CN') : vb.localeCompare(va, 'zh-CN');
      });
      return { ...sh, rows: [...headerRows, ...bodyRows] };
    });
    showToast(`已按 ${activeColKey} 列${dir === 'asc' ? '升序' : '降序'}排列`);
  };

  // Find & Replace
  const handleReplaceAll = () => {
    if (!findQuery.trim()) return;
    let count = 0;
    updateActiveSheet((sh) => ({
      ...sh,
      rows: sh.rows.map((row) => {
        const nextCells = { ...row.cells };
        for (const ck of sh.columns) {
          const val = nextCells[ck];
          if (val && val.includes(findQuery)) {
            count++;
            nextCells[ck] = val.split(findQuery).join(replaceQuery);
          }
        }
        return { ...row, cells: nextCells };
      }),
    }));
    showToast(count > 0 ? `已替换 ${count} 处匹配单元格` : '未找到匹配内容');
  };

  // Export CSV
  const handleExportCsv = () => {
    const csvLines = activeSheet.rows.map((row) =>
      columns
        .map((ck) => {
          const v = (row.cells[ck] || '').replace(/"/g, '""');
          return /[,"\n]/.test(v) ? `"${v}"` : v;
        })
        .join(',')
    );
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${file.name.replace(/\.xlsx$/i, '')}-${activeSheet.name}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出「${activeSheet.name}.csv」`);
  };

  // Sheet tab CRUD
  const handleAddSheet = () => {
    const newId = `sh-${Date.now()}`;
    const newSheet: SpreadsheetSheet = {
      id: newId,
      name: `工作表 ${sheets.length + 1}`,
      columns: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
      colWidths: { A: 140, B: 200, C: 180, D: 120, E: 120, F: 120, G: 120, H: 120 },
      freezeCols: 1,
      merges: [],
      rows: Array.from({ length: 12 }, (_, idx) => {
        const cells: Record<string, string> =
          idx === 0 ? { A: '项目', B: '下一步动作', C: '目前进度' } : {};
        const styles: Record<string, SpreadsheetCellStyle> =
          idx === 0
            ? {
                A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
              }
            : {};
        return {
          id: `nr-${Date.now()}-${idx}`,
          cells,
          styles,
        };
      }),
    };
    commitSheets([...sheets, newSheet]);
    setActiveSheetId(newId);
    setSelection({ start: { r: 0, c: 0 }, end: { r: 0, c: 0 } });
    showToast(`已新建工作表「${newSheet.name}」`);
  };

  const handleDuplicateSheet = (sheetId: string) => {
    const src = sheets.find((s) => s.id === sheetId);
    if (!src) return;
    const copyId = `sh-copy-${Date.now()}`;
    const cloned: SpreadsheetSheet = JSON.parse(JSON.stringify(src));
    cloned.id = copyId;
    cloned.name = `${src.name} 副本`;
    commitSheets([...sheets, cloned]);
    setActiveSheetId(copyId);
    showToast(`已复制工作表「${src.name}」`);
  };

  const handleDeleteSheet = (sheetId: string) => {
    if (sheets.length <= 1) {
      showToast('工作簿至少需要保留 1 个工作表');
      return;
    }
    const next = sheets.filter((s) => s.id !== sheetId);
    commitSheets(next);
    if (activeSheetId === sheetId) {
      setActiveSheetId(next[0].id);
    }
    showToast('已删除该工作表');
  };

  const commitSheetRename = () => {
    if (!renamingSheetId) return;
    const trimmed = renameSheetDraft.trim();
    if (trimmed) {
      commitSheets(sheets.map((s) => (s.id === renamingSheetId ? { ...s, name: trimmed } : s)));
    }
    setRenamingSheetId(null);
  };

  // Comment save
  const activeCommentKey = `${activeCoord.r}:${activeCoord.c}`;
  const activeCommentText = activeSheet.comments?.[activeCommentKey] || '';

  const handleSaveComment = () => {
    updateActiveSheet((sh) => {
      const nextComments = { ...(sh.comments || {}) };
      if (commentDraft.trim()) {
        nextComments[activeCommentKey] = commentDraft.trim();
      } else {
        delete nextComments[activeCommentKey];
      }
      return { ...sh, comments: nextComments };
    });
    setCommentPopoverOpen(false);
    showToast(commentDraft.trim() ? '已保存单元格批注' : '已移除批注');
  };

  // Start inline editing a cell
  const startEditing = (r: number, c: number, initialChar?: string) => {
    const merge = findMergeAt(activeSheet.merges, r, c);
    const rr = merge ? merge.startRow : r;
    const cc = merge ? merge.startCol : c;
    const ck = columns[cc];
    const currentVal = rows[rr]?.formulas?.[ck] ?? rows[rr]?.cells?.[ck] ?? '';
    setEditingCell({ r: rr, c: cc });
    originalValue.current=currentVal
    setEditDraft(initialChar !== undefined ? initialChar : currentVal);
  };

  const commitInlineEdit = (moveDir?: 'down' | 'right') => {
    if (!editingCell) return;
    setCellValue(editingCell.r, editingCell.c, editDraft);
    const { r, c } = editingCell;
    setEditingCell(null);
    if (moveDir === 'down' && r + 1 < rows.length) {
      setSelection({ start: { r: r + 1, c }, end: { r: r + 1, c } });
    } else if (moveDir === 'right' && c + 1 < columns.length) {
      setSelection({ start: { r, c: c + 1 }, end: { r, c: c + 1 } });
    }
  };

  // Keyboard navigation on grid
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingCell) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyStyleToSelection((s) => ({ ...s, bold: !s.bold }));
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setShowFindBar(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextR = Math.min(rows.length - 1, activeCoord.r + (activeMerge ? activeMerge.endRow - activeMerge.startRow + 1 : 1));
      setSelection({ start: { r: nextR, c: activeCoord.c }, end: { r: nextR, c: activeCoord.c } });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextR = Math.max(0, activeCoord.r - 1);
      setSelection({ start: { r: nextR, c: activeCoord.c }, end: { r: nextR, c: activeCoord.c } });
    } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
      e.preventDefault();
      const nextC = Math.min(columns.length - 1, activeCoord.c + (activeMerge ? activeMerge.endCol - activeMerge.startCol + 1 : 1));
      setSelection({ start: { r: activeCoord.r, c: nextC }, end: { r: activeCoord.r, c: nextC } });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextC = Math.max(0, activeCoord.c - 1);
      setSelection({ start: { r: activeCoord.r, c: nextC }, end: { r: activeCoord.r, c: nextC } });
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEditing(activeCoord.r, activeCoord.c);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      handleClearValues();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      startEditing(activeCoord.r, activeCoord.c, e.key);
    }
  };

  // Filtered rows check (keeps header rows 0..1 visible when filtering)
  const isRowHiddenByFilter = (rIdx: number) => {
    if (!showFilterBar || !filterKeyword.trim()) return false;
    if (rIdx <= 1) return false;
    const kw = filterKeyword.trim().toLowerCase();
    const row = rows[rIdx];
    return !columns.some((ck) => (row.cells[ck] || '').toLowerCase().includes(kw));
  };

  // Right-click cell menu
  const handleCellContextMenu = (e: React.MouseEvent, rIdx: number, cIdx: number) => {
    setSelection({ start: { r: rIdx, c: cIdx }, end: { r: rIdx, c: cIdx } });
    const cellMerge = findMergeAt(activeSheet.merges, rIdx, cIdx);
    const ck = columns[cIdx];
    openContextMenu(
      e,
      [
        {
          id: 'cell-edit',
          label: '编辑单元格',
          onClick: () => startEditing(rIdx, cIdx),
        },
        {
          id: 'cell-copy',
          label: '复制单元格文本',
          onClick: () => {
            const txt = rows[rIdx]?.cells[ck] || '';
            navigator.clipboard?.writeText(txt).catch(() => {});
            showToast('已复制单元格内容');
          },
        },
        {
          id: 'cell-merge',
          label: cellMerge ? '拆分合并单元格' : '合并所选单元格',
          onClick: handleToggleMerge,
          dividerBefore: true,
        },
        {
          id: 'cell-comment',
          label: '添加 / 编辑批注',
          onClick: () => {
            setCommentDraft(activeSheet.comments?.[`${rIdx}:${cIdx}`] || '');
            setCommentPopoverOpen(true);
          },
        },
        {
          id: 'row-ins-above',
          label: '在上方插入一行',
          onClick: () => insertRowAt(rIdx),
          dividerBefore: true,
        },
        {
          id: 'row-ins-below',
          label: '在下方插入一行',
          onClick: () => insertRowAt(rIdx + 1),
        },
        {
          id: 'col-ins-left',
          label: '在左侧插入一列',
          onClick: () => insertColAt(cIdx),
        },
        {
          id: 'col-ins-right',
          label: '在右侧插入一列',
          onClick: () => insertColAt(cIdx + 1),
        },
        {
          id: 'cell-clear-val',
          label: '清除内容',
          onClick: handleClearValues,
          dividerBefore: true,
        },
        {
          id: 'cell-clear-fmt',
          label: '清除格式',
          onClick: handleClearFormatting,
        },
        {
          id: 'row-delete',
          label: `删除第 ${rIdx + 1} 行`,
          danger: true,
          dividerBefore: true,
          onClick: () => deleteRowAt(rIdx),
        },
        {
          id: 'col-delete',
          label: `删除 ${ck} 列`,
          danger: true,
          onClick: () => deleteColAt(cIdx),
        },
      ],
      `${ck}${rIdx + 1}`
    );
  };

  return (
    <div
      className={`flex flex-col bg-white text-[#1F2329] select-none ${
        isFullscreen ? 'fixed inset-0 z-50' : 'h-full'
      }`}
    >
      {/* 1. Top Sheet Tabs Bar (Feishu Style) */}
      <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-white px-2.5">
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {/* Sheet Overview Switcher */}
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setOpenDropdown(openDropdown === 'sheets' ? null : 'sheets');
              }}
              title="所有工作表"
              className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#4E5969] hover:bg-[#F2F3F5]"
            >
              <Layers className="h-4 w-4" />
            </button>
            {openDropdown === 'sheets' && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-8 z-50 w-44 rounded-lg border border-[#E5E7EB] bg-white py-1 shadow-lg"
              >
                {sheets.map((sh) => (
                  <button
                    key={sh.id}
                    onClick={() => {
                      setActiveSheetId(sh.id);
                      setSelection({ start: { r: 0, c: 0 }, end: { r: 0, c: 0 } });
                      setOpenDropdown(null);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[12.5px] ${
                      sh.id === activeSheet.id
                        ? 'bg-[#EBF1FF] font-medium text-[#3370FF]'
                        : 'text-[#1F2329] hover:bg-[#F5F6F7]'
                    }`}
                  >
                    <span className="truncate">{sh.name}</span>
                    <span className="text-[11px] text-[#8F959E]">{sh.rows.length}行</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Horizontal Sheet Tabs */}
          <div className="flex items-center">
            {sheets.map((sh, idx) => {
              const isActive = sh.id === activeSheet.id;
              return (
                <div key={sh.id} className="flex items-center">
                  {idx > 0 && <span className="mx-0.5 h-3.5 w-[1px] bg-[#E5E7EB]" />}
                  {renamingSheetId === sh.id ? (
                    <input
                      autoFocus
                      value={renameSheetDraft}
                      onChange={(e) => setRenameSheetDraft(e.target.value)}
                      onBlur={commitSheetRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitSheetRename();
                        if (e.key === 'Escape') setRenamingSheetId(null);
                      }}
                      className="h-7 w-24 rounded-[5px] border border-[#3370FF] bg-white px-2 text-[12.5px] text-[#1F2329] outline-none"
                    />
                  ) : (
                    <button
                      onClick={() => {
                        setActiveSheetId(sh.id);
                        setSelection({ start: { r: 0, c: 0 }, end: { r: 0, c: 0 } });
                        setEditingCell(null);
                      }}
                      onDoubleClick={() => {
                        setRenamingSheetId(sh.id);
                        setRenameSheetDraft(sh.name);
                      }}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              id: 'sheet-rename',
                              label: '重命名工作表',
                              onClick: () => {
                                setRenamingSheetId(sh.id);
                                setRenameSheetDraft(sh.name);
                              },
                            },
                            {
                              id: 'sheet-dup',
                              label: '复制工作表',
                              onClick: () => handleDuplicateSheet(sh.id),
                            },
                            {
                              id: 'sheet-del',
                              label: '删除工作表',
                              danger: true,
                              dividerBefore: true,
                              onClick: () => handleDeleteSheet(sh.id),
                            },
                          ],
                          sh.name
                        )
                      }
                      className={`h-7 rounded-[5px] px-3 text-[13px] transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#EBF1FF] font-medium text-[#3370FF]'
                          : 'text-[#1F2329] hover:bg-[#F2F3F5]'
                      }`}
                    >
                      {sh.name}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={handleAddSheet}
            title="新建工作表"
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-[5px] text-[#4E5969] hover:bg-[#F2F3F5]"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {formatPainterStyle && (
            <button
              onClick={() => setFormatPainterStyle(null)}
              className="flex items-center gap-1 rounded bg-[#EBF1FF] px-2 py-0.5 text-[11.5px] font-medium text-[#3370FF]"
            >
              <Paintbrush className="h-3 w-3" />
              格式刷生效中（点击目标单元格应用）
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? '退出全屏视图' : '展开全屏视图'}
            className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#646A73] hover:bg-[#F2F3F5]"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* 2. Collapsible Two-Row Feishu Ribbon Toolbar */}
      {!ribbonCollapsed && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-y-1 border-b border-[#E5E7EB] bg-white px-2.5 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {/* Group 1: Menu, Undo/Redo, Format Painter, Clear, Insert */}
            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenDropdown(openDropdown === 'menu' ? null : 'menu');
                }}
                className="flex flex-col items-center justify-center rounded-[5px] px-2 py-1 text-[#1F2329] hover:bg-[#F2F3F5]"
              >
                <span className="flex items-center gap-0.5">
                  <Menu className="h-4 w-4 text-[#4E5969]" />
                  <ChevronDown className="h-2.5 w-2.5 text-[#8F959E]" />
                </span>
                <span className="mt-0.5 text-[11px] text-[#4E5969]">菜单</span>
              </button>
              {openDropdown === 'menu' && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-12 z-50 w-44 rounded-lg border border-[#E5E7EB] bg-white py-1 shadow-lg text-[12.5px]"
                >
                  <button
                    onClick={() => {
                      handleExportCsv();
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#646A73]" />
                    导出当前表为 CSV
                  </button>
                  <button
                    onClick={() => {
                      handleDuplicateSheet(activeSheet.id);
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    <Layers className="h-3.5 w-3.5 text-[#646A73]" />
                    复制当前工作表
                  </button>
                  <button
                    onClick={() => {
                      handleClearValues();
                      setOpenDropdown(null);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    清空所选区域内容
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="flex flex-col items-center justify-center rounded-[5px] px-1.5 py-1 hover:bg-[#F2F3F5] disabled:opacity-40"
              title="撤销 (Ctrl+Z)"
            >
              <Undo2 className="h-4 w-4 text-[#4E5969]" />
              <span className="mt-0.5 text-[11px] text-[#4E5969]">撤销</span>
            </button>

            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="flex flex-col items-center justify-center rounded-[5px] px-1.5 py-1 hover:bg-[#F2F3F5] disabled:opacity-40"
              title="重做 (Ctrl+Shift+Z)"
            >
              <Redo2 className="h-4 w-4 text-[#4E5969]" />
              <span className="mt-0.5 text-[11px] text-[#4E5969]">重做</span>
            </button>

            <button
              onClick={() => {
                if (formatPainterStyle) {
                  setFormatPainterStyle(null);
                } else {
                  setFormatPainterStyle({ ...activeCellStyle });
                  showToast('已吸取当前单元格格式，点击任意单元格即可应用');
                }
              }}
              className={`flex flex-col items-center justify-center rounded-[5px] px-2 py-1 ${
                formatPainterStyle
                  ? 'bg-[#EBF1FF] text-[#3370FF]'
                  : 'text-[#4E5969] hover:bg-[#F2F3F5]'
              }`}
            >
              <Paintbrush className="h-4 w-4" />
              <span className="mt-0.5 text-[11px]">格式刷</span>
            </button>

            <button
              onClick={handleClearFormatting}
              className="flex flex-col items-center justify-center rounded-[5px] px-2 py-1 text-[#4E5969] hover:bg-[#F2F3F5]"
            >
              <Eraser className="h-4 w-4" />
              <span className="mt-0.5 text-[11px]">清除格式</span>
            </button>

            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenDropdown(openDropdown === 'insert' ? null : 'insert');
                }}
                className="flex flex-col items-center justify-center rounded-[5px] px-2 py-1 text-[#4E5969] hover:bg-[#F2F3F5]"
              >
                <span className="flex items-center gap-0.5">
                  <PlusCircle className="h-4 w-4" />
                  <ChevronDown className="h-2.5 w-2.5 text-[#8F959E]" />
                </span>
                <span className="mt-0.5 text-[11px]">插入</span>
              </button>
              {openDropdown === 'insert' && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-12 z-50 w-40 rounded-lg border border-[#E5E7EB] bg-white py-1 shadow-lg text-[12.5px]"
                >
                  <button
                    onClick={() => {
                      insertRowAt(activeCoord.r);
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    在上方插入一行
                  </button>
                  <button
                    onClick={() => {
                      insertRowAt(activeCoord.r + 1);
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    在下方插入一行
                  </button>
                  <button
                    onClick={() => {
                      insertColAt(activeCoord.c);
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    在左侧插入一列
                  </button>
                  <button
                    onClick={() => {
                      insertColAt(activeCoord.c + 1);
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    在右侧插入一列
                  </button>
                  <div className="my-1 border-t border-[#E5E7EB]" />
                  <button
                    onClick={() => {
                      deleteRowAt(activeCoord.r);
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    删除当前行
                  </button>
                  <button
                    onClick={() => {
                      deleteColAt(activeCoord.c);
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    删除当前列
                  </button>
                </div>
              )}
            </div>

            <div className="mx-1 h-9 w-[1px] bg-[#E5E7EB]" />

            {/* Group 2: Two-row Typography & Colors */}
            <div className="flex flex-col gap-0.5">
              {/* Top sub-row: Font family, Font size, Grid borders */}
              <div className="flex items-center gap-1">
                <select
                  value={activeCellStyle.fontFamily || ''}
                  onChange={(e) => applyStyleToSelection({ fontFamily: e.target.value })}
                  className="h-6 rounded px-1.5 text-[12px] text-[#1F2329] hover:bg-[#F2F3F5] focus:outline-none"
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f.label} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <select
                  value={activeCellStyle.fontSize || 13}
                  onChange={(e) => applyStyleToSelection({ fontSize: Number(e.target.value) })}
                  className="h-6 w-12 rounded px-1 text-[12px] text-[#1F2329] hover:bg-[#F2F3F5] focus:outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setShowGridlines((v) => !v)}
                  title="显示/隐藏网格边框"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    showGridlines ? 'text-[#1F2329] hover:bg-[#F2F3F5]' : 'text-[#8F959E] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <Grid3x3 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Bottom sub-row: B, S, I, U, Text Color, Fill Color */}
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => applyStyleToSelection((s) => ({ ...s, bold: !s.bold }))}
                  title="加粗 (Ctrl+B)"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.bold
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#1F2329] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection((s) => ({ ...s, strike: !s.strike }))}
                  title="删除线"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.strike
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#1F2329] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <Strikethrough className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection((s) => ({ ...s, italic: !s.italic }))}
                  title="斜体"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.italic
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#1F2329] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection((s) => ({ ...s, underline: !s.underline }))}
                  title="下划线"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.underline
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#1F2329] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <Underline className="h-3.5 w-3.5" />
                </button>

                {/* Text Color Picker */}
                <div className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenDropdown(openDropdown === 'text' ? null : 'text');
                    }}
                    title="字体颜色"
                    className="flex h-6 items-center gap-0.5 rounded px-1 hover:bg-[#F2F3F5]"
                  >
                    <span className="flex flex-col items-center leading-none">
                      <span className="text-[12px] font-semibold">A</span>
                      <span
                        className="mt-0.5 h-[2.5px] w-3.5 rounded-full"
                        style={{ backgroundColor: activeCellStyle.color || '#DC2626' }}
                      />
                    </span>
                    <ChevronDown className="h-2.5 w-2.5 text-[#8F959E]" />
                  </button>
                  {openDropdown === 'text' && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute left-0 top-7 z-50 w-44 rounded-lg border border-[#E5E7EB] bg-white p-2 shadow-lg"
                    >
                      <div className="mb-1.5 text-[11px] text-[#646A73]">文字颜色</div>
                      <div className="grid grid-cols-7 gap-1.5">
                        {TEXT_SWATCHES.map((sw) => (
                          <button
                            key={sw.label}
                            title={sw.label}
                            onClick={() => {
                              applyStyleToSelection({ color: sw.value });
                              setOpenDropdown(null);
                            }}
                            className="h-5 w-5 rounded border border-[#D0D3D6]"
                            style={{ backgroundColor: sw.value }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Fill Color Picker */}
                <div className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenDropdown(openDropdown === 'fill' ? null : 'fill');
                    }}
                    title="单元格填充颜色"
                    className="flex h-6 items-center gap-0.5 rounded px-1 hover:bg-[#F2F3F5]"
                  >
                    <span className="flex flex-col items-center leading-none">
                      <PaintBucket className="h-3.5 w-3.5 text-[#4E5969]" />
                      <span
                        className="mt-0.5 h-[2.5px] w-3.5 rounded-full"
                        style={{ backgroundColor: activeCellStyle.bg || '#B5DA2E' }}
                      />
                    </span>
                    <ChevronDown className="h-2.5 w-2.5 text-[#8F959E]" />
                  </button>
                  {openDropdown === 'fill' && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute left-0 top-7 z-50 w-52 rounded-lg border border-[#E5E7EB] bg-white p-2.5 shadow-lg"
                    >
                      <div className="mb-2 text-[11px] font-medium text-[#646A73]">背景填充色</div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {FILL_SWATCHES.map((sw) => (
                          <button
                            key={sw.label}
                            title={sw.label}
                            onClick={() => {
                              applyStyleToSelection({ bg: sw.value });
                              setOpenDropdown(null);
                            }}
                            className="flex h-6 w-8 items-center justify-center rounded border border-[#D0D3D6] text-[10px] hover:scale-105 transition-transform"
                            style={{ backgroundColor: sw.value || '#FFFFFF' }}
                          >
                            {!sw.value && <span className="text-[#8F959E]">无</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="mx-1 h-9 w-[1px] bg-[#E5E7EB]" />

            {/* Group 3: Vertical & Horizontal Alignment */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => applyStyleToSelection({ vAlign: 'top' })}
                  title="顶端对齐"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.vAlign === 'top'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <AlignVerticalJustifyStart className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection({ vAlign: 'middle' })}
                  title="垂直居中"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    (activeCellStyle.vAlign || 'middle') === 'middle'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <AlignVerticalJustifyCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection({ vAlign: 'bottom' })}
                  title="底端对齐"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.vAlign === 'bottom'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <AlignVerticalJustifyEnd className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => applyStyleToSelection({ align: 'left' })}
                  title="左对齐"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.align === 'left'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection({ align: 'center' })}
                  title="水平居中"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    (activeCellStyle.align || 'center') === 'center'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => applyStyleToSelection({ align: 'right' })}
                  title="右对齐"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.align === 'right'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mx-1 h-9 w-[1px] bg-[#E5E7EB]" />

            {/* Group 4: Text Wrap & Merge / Split Cells */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => applyStyleToSelection((s) => ({ ...s, wrap: s.wrap === false ? true : false }))}
                  title="自动换行"
                  className={`flex h-6 items-center gap-1 rounded px-1.5 text-[11.5px] ${
                    activeCellStyle.wrap !== false
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <WrapText className="h-3.5 w-3.5" />
                  <span>自动换行</span>
                </button>
              </div>
              <div className="flex items-center">
                <button
                  onClick={handleToggleMerge}
                  className={`flex h-6 items-center gap-1 rounded px-1.5 text-[11.5px] font-medium transition-colors ${
                    activeMerge && !isMultiCellSelected
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  {activeMerge && !isMultiCellSelected ? (
                    <>
                      <SplitSquareHorizontal className="h-3.5 w-3.5" />
                      <span>拆分单元格</span>
                    </>
                  ) : (
                    <>
                      <Merge className="h-3.5 w-3.5" />
                      <span>合并单元格</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mx-1 h-9 w-[1px] bg-[#E5E7EB]" />

            {/* Group 5: Number Format */}
            <div className="flex flex-col gap-0.5">
              <div className="relative">
                <select
                  value={activeCellStyle.numFormat || 'general'}
                  onChange={(e) =>
                    applyStyleToSelection({
                      numFormat: e.target.value as 'general' | 'currency' | 'percent',
                    })
                  }
                  className="h-6 rounded px-1.5 text-[12px] text-[#1F2329] hover:bg-[#F2F3F5] focus:outline-none"
                >
                  <option value="general">常规</option>
                  <option value="currency">货币 (¥)</option>
                  <option value="percent">百分比 (%)</option>
                </select>
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => applyStyleToSelection({ numFormat: 'currency', decimals: 0 })}
                  title="设为货币格式"
                  className={`flex h-6 w-6 items-center justify-center rounded text-[12px] font-medium ${
                    activeCellStyle.numFormat === 'currency'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  ¥
                </button>
                <button
                  onClick={() => applyStyleToSelection({ numFormat: 'percent', decimals: 1 })}
                  title="设为百分比格式"
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    activeCellStyle.numFormat === 'percent'
                      ? 'bg-[#EBF1FF] text-[#3370FF]'
                      : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                  }`}
                >
                  <Percent className="h-3 w-3" />
                </button>
                <button
                  onClick={() =>
                    applyStyleToSelection((s) => ({
                      ...s,
                      decimals: Math.min(4, (s.decimals ?? 0) + 1),
                    }))
                  }
                  title="增加小数位"
                  className="flex h-6 px-1 items-center justify-center rounded text-[11px] font-mono text-[#4E5969] hover:bg-[#F2F3F5]"
                >
                  .00
                </button>
                <button
                  onClick={() =>
                    applyStyleToSelection((s) => ({
                      ...s,
                      decimals: Math.max(0, (s.decimals ?? 1) - 1),
                    }))
                  }
                  title="减少小数位"
                  className="flex h-6 px-1 items-center justify-center rounded text-[11px] font-mono text-[#4E5969] hover:bg-[#F2F3F5]"
                >
                  .0
                </button>
              </div>
            </div>

            <div className="mx-1 h-9 w-[1px] bg-[#E5E7EB]" />

            {/* Group 6: Freeze, Filter, Sort, Find & Replace, Comment */}
            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenDropdown(openDropdown === 'freeze' ? null : 'freeze');
                }}
                className={`flex flex-col items-center justify-center rounded-[5px] px-2 py-1 ${
                  freezeCols > 0 ? 'bg-[#EBF1FF] text-[#3370FF]' : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                }`}
              >
                <span className="flex items-center gap-0.5">
                  <Columns className="h-4 w-4" />
                  <ChevronDown className="h-2.5 w-2.5" />
                </span>
                <span className="mt-0.5 text-[11px]">冻结</span>
              </button>
              {openDropdown === 'freeze' && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-12 z-50 w-44 rounded-lg border border-[#E5E7EB] bg-white py-1 shadow-lg text-[12.5px]"
                >
                  <button
                    onClick={() => {
                      updateActiveSheet((s) => ({ ...s, freezeCols: activeCoord.c + 1 }));
                      setOpenDropdown(null);
                      showToast(`已冻结前 ${activeCoord.c + 1} 列（至 ${activeColKey} 列）`);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    冻结至当前列 ({activeColKey})
                  </button>
                  <button
                    onClick={() => {
                      updateActiveSheet((s) => ({ ...s, freezeCols: Math.min(3, s.columns.length) }));
                      setOpenDropdown(null);
                      showToast('已冻结前 3 列（A–C）');
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    冻结前 3 列 (A–C)
                  </button>
                  <button
                    onClick={() => {
                      updateActiveSheet((s) => ({ ...s, freezeCols: 0 }));
                      setOpenDropdown(null);
                      showToast('已取消列冻结');
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#646A73] hover:bg-[#F5F6F7]"
                  >
                    取消冻结
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => {
                setShowFilterBar((v) => !v);
                if (showFilterBar) setFilterKeyword('');
              }}
              className={`flex flex-col items-center justify-center rounded-[5px] px-2 py-1 ${
                showFilterBar ? 'bg-[#EBF1FF] text-[#3370FF]' : 'text-[#4E5969] hover:bg-[#F2F3F5]'
              }`}
            >
              <Filter className="h-4 w-4" />
              <span className="mt-0.5 text-[11px]">筛选</span>
            </button>

            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenDropdown(openDropdown === 'sort' ? null : 'sort');
                }}
                className="flex flex-col items-center justify-center rounded-[5px] px-2 py-1 text-[#4E5969] hover:bg-[#F2F3F5]"
              >
                <span className="flex items-center gap-0.5">
                  <ArrowUpDown className="h-4 w-4" />
                  <ChevronDown className="h-2.5 w-2.5 text-[#8F959E]" />
                </span>
                <span className="mt-0.5 text-[11px]">排序</span>
              </button>
              {openDropdown === 'sort' && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-12 z-50 w-40 rounded-lg border border-[#E5E7EB] bg-white py-1 shadow-lg text-[12.5px]"
                >
                  <button
                    onClick={() => {
                      handleSortColumn('asc');
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    按 {activeColKey} 列升序 (A→Z)
                  </button>
                  <button
                    onClick={() => {
                      handleSortColumn('desc');
                      setOpenDropdown(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7]"
                  >
                    按 {activeColKey} 列降序 (Z→A)
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => setShowFindBar((v) => !v)}
              className={`flex flex-col items-center justify-center rounded-[5px] px-2 py-1 ${
                showFindBar ? 'bg-[#EBF1FF] text-[#3370FF]' : 'text-[#4E5969] hover:bg-[#F2F3F5]'
              }`}
            >
              <Replace className="h-4 w-4" />
              <span className="mt-0.5 text-[11px]">查找替换</span>
            </button>

            <div className="relative">
              <button
                onClick={() => {
                  setCommentDraft(activeCommentText);
                  setCommentPopoverOpen((v) => !v);
                }}
                className={`flex flex-col items-center justify-center rounded-[5px] px-2 py-1 ${
                  commentPopoverOpen || activeCommentText
                    ? 'bg-[#EBF1FF] text-[#3370FF]'
                    : 'text-[#4E5969] hover:bg-[#F2F3F5]'
                }`}
              >
                <MessageSquarePlus className="h-4 w-4" />
                <span className="mt-0.5 text-[11px]">批注</span>
              </button>
              {commentPopoverOpen && (
                <div className="absolute right-0 top-12 z-50 w-64 rounded-lg border border-[#E5E7EB] bg-white p-3 shadow-xl">
                  <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-[#1F2329]">
                    <span>单元格 {cellRefLabel} 批注</span>
                    <button
                      onClick={() => setCommentPopoverOpen(false)}
                      className="text-[#8F959E] hover:text-[#1F2329]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder="输入批注备忘…"
                    className="w-full rounded border border-[#D0D3D6] p-2 text-[12px] text-[#1F2329] focus:border-[#3370FF] focus:outline-none"
                  />
                  <div className="mt-2 flex justify-end gap-1.5">
                    {activeCommentText && (
                      <button
                        onClick={() => {
                          setCommentDraft('');
                          updateActiveSheet((sh) => {
                            const nc = { ...(sh.comments || {}) };
                            delete nc[activeCommentKey];
                            return { ...sh, comments: nc };
                          });
                          setCommentPopoverOpen(false);
                          showToast('已删除批注');
                        }}
                        className="rounded px-2 py-1 text-[11.5px] text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        删除
                      </button>
                    )}
                    <button
                      onClick={handleSaveComment}
                      className="rounded bg-[#3370FF] px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-[#245BDB]"
                    >
                      保存批注
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={() => setRibbonCollapsed(true)}
            title="折叠工具栏"
            className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#646A73] hover:bg-[#F2F3F5]"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Optional Filter / Find & Replace Inline Bars */}
      {(showFilterBar || showFindBar) && (
        <div className="flex flex-wrap items-center gap-3 border-b border-[#E5E7EB] bg-[#F8F9FA] px-3 py-1.5 text-[12px]">
          {showFilterBar && (
            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-[#3370FF]" />
              <span className="text-[#4E5969]">筛选行：</span>
              <input
                value={filterKeyword}
                onChange={(e) => setFilterKeyword(e.target.value)}
                placeholder="输入关键词即时过滤…"
                className="h-6 w-44 rounded border border-[#D0D3D6] bg-white px-2 text-[12px] focus:border-[#3370FF] focus:outline-none"
              />
              {filterKeyword && (
                <button
                  onClick={() => setFilterKeyword('')}
                  className="text-[#8F959E] hover:text-[#1F2329]"
                >
                  清空
                </button>
              )}
            </div>
          )}
          {showFindBar && (
            <div className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 text-[#3370FF]" />
              <input
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="查找内容…"
                className="h-6 w-32 rounded border border-[#D0D3D6] bg-white px-2 text-[12px] focus:border-[#3370FF] focus:outline-none"
              />
              <input
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder="替换为…"
                className="h-6 w-32 rounded border border-[#D0D3D6] bg-white px-2 text-[12px] focus:border-[#3370FF] focus:outline-none"
              />
              <button
                onClick={handleReplaceAll}
                className="h-6 rounded bg-[#3370FF] px-2.5 text-[11.5px] font-medium text-white hover:bg-[#245BDB]"
              >
                全部替换
              </button>
              <button
                onClick={() => setShowFindBar(false)}
                className="ml-1 text-[#8F959E] hover:text-[#1F2329]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. Formula Bar (Exact Feishu `A1 | 内容`) */}
      <div className="flex h-[30px] shrink-0 items-center border-b border-[#E5E7EB] bg-white text-[12.5px]">
        <div className="flex h-full w-[64px] shrink-0 items-center justify-center border-r border-[#E5E7EB] font-mono text-[12px] text-[#4E5969]">
          {cellRefLabel}
        </div>
        <input
          value={editingCell ? editDraft : activeRawValue}
          onChange={(e) => {
            if (editingCell) {
              setEditDraft(e.target.value);
            } else {
              setCellValue(activeCoord.r, activeCoord.c, e.target.value);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (editingCell) commitInlineEdit('down');
              else (e.target as HTMLInputElement).blur();
            }
          }}
          placeholder="输入内容或公式（如 =SUM(C2:C5) 或 =C2-D2）"
          className="h-full flex-1 bg-transparent px-3 text-[12.5px] text-[#1F2329] outline-none placeholder:text-[#BBBFCA]"
        />
        {ribbonCollapsed && (
          <button
            onClick={() => setRibbonCollapsed(false)}
            title="展开工具栏"
            className="mr-2 flex h-6 w-6 items-center justify-center rounded text-[#646A73] hover:bg-[#F2F3F5]"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* 4. Interactive Feishu Grid Canvas */}
      <div
        ref={gridContainerRef}
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        className="relative flex-1 overflow-auto bg-[#F5F6F7] outline-none"
      >
        <div
          style={{
            transform: zoom === 100 ? undefined : `scale(${zoom / 100})`,
            transformOrigin: 'top left',
            width: zoom === 100 ? 'fit-content' : `${(100 / zoom) * 100}%`,
          }}
          className="min-w-full bg-white"
        >
          <table className="border-collapse table-fixed bg-white">
            <colgroup>
              <col style={{ width: `${ROW_NUM_WIDTH}px` }} />
              {columns.map((col, idx) => (
                <col key={col} style={{ width: `${colWidths[idx]}px` }} />
              ))}
            </colgroup>

            {/* Column Headers (A, B, C, F, G...) */}
            <thead>
              <tr className="h-[26px]">
                {/* Top-left corner select-all cell */}
                <th
                  onClick={() =>
                    setSelection({
                      start: { r: 0, c: 0 },
                      end: { r: rows.length - 1, c: columns.length - 1 },
                    })
                  }
                  className="sticky left-0 top-0 z-40 border-b border-r border-[#DEE0E3] bg-[#F5F6F7] hover:bg-[#EAECEF] cursor-pointer"
                >
                  <div className="mx-auto h-0 w-0 border-b-[8px] border-l-[8px] border-b-[#C2C8D0] border-l-transparent" />
                </th>

                {columns.map((col, cIdx) => {
                  const isFrozen = cIdx < freezeCols;
                  const isLastFrozen = cIdx === freezeCols - 1 && freezeCols > 0;
                  const isColSelected = cIdx >= normSel.c1 && cIdx <= normSel.c2;

                  return (
                    <th
                      key={col}
                      onClick={() =>
                        setSelection({
                          start: { r: 0, c: cIdx },
                          end: { r: rows.length - 1, c: cIdx },
                        })
                      }
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            { id: 'col-ins-l', label: '在左侧插入一列', onClick: () => insertColAt(cIdx) },
                            { id: 'col-ins-r', label: '在右侧插入一列', onClick: () => insertColAt(cIdx + 1) },
                            {
                              id: 'col-freeze',
                              label: `冻结至 ${col} 列`,
                              dividerBefore: true,
                              onClick: () => updateActiveSheet((s) => ({ ...s, freezeCols: cIdx + 1 })),
                            },
                            {
                              id: 'col-del',
                              label: `删除 ${col} 列`,
                              danger: true,
                              dividerBefore: true,
                              onClick: () => deleteColAt(cIdx),
                            },
                          ],
                          `${col} 列`
                        )
                      }
                      style={
                        isFrozen
                          ? { left: `${stickyLeftOffsets[cIdx]}px` }
                          : undefined
                      }
                      className={`sticky top-0 select-none border-b border-r border-[#DEE0E3] text-center text-[12px] font-normal cursor-pointer transition-colors ${
                        isFrozen ? 'z-30' : 'z-20'
                      } ${
                        isColSelected
                          ? 'bg-[#EBF1FF] font-medium text-[#3370FF]'
                          : 'bg-[#F5F6F7] text-[#646A73] hover:bg-[#ECEEF1]'
                      } ${isLastFrozen ? 'border-r-2 border-r-[#B8BEC7]' : ''}`}
                    >
                      <div className="relative flex h-full w-full items-center justify-center">
                        <span>{col}</span>
                        {/* Feishu Freeze Divider Icon ◀|▶ at freeze boundary */}
                        {isLastFrozen && (
                          <span
                            title="已冻结左侧列（点击工具栏「冻结」可调整）"
                            className="pointer-events-none absolute -right-[9px] top-1/2 z-40 -translate-y-1/2 flex items-center gap-[3px] text-[8px] leading-none text-[#4E5969]"
                          >
                            <span>◀</span>
                            <span>▶</span>
                          </span>
                        )}
                        {/* Column Resize Handle */}
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            resizeStateRef.current = {
                              colKey: col,
                              startX: e.clientX,
                              startWidth: colWidths[cIdx],
                            };
                          }}
                          className="absolute right-0 top-0 h-full w-[5px] cursor-col-resize hover:bg-[#3370FF]/60"
                        />
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            {/* Grid Body Rows */}
            <tbody>
              {rows.map((row, rIdx) => {
                if (isRowHiddenByFilter(rIdx)) return null;
                const isRowSelected = rIdx >= normSel.r1 && rIdx <= normSel.r2;

                return (
                  <tr key={row.id} style={row.height ? { height: `${row.height}px` } : undefined}>
                    {/* Sticky Row Number */}
                    <td
                      onClick={() =>
                        setSelection({
                          start: { r: rIdx, c: 0 },
                          end: { r: rIdx, c: columns.length - 1 },
                        })
                      }
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            { id: 'row-ins-u', label: '在上方插入一行', onClick: () => insertRowAt(rIdx) },
                            { id: 'row-ins-d', label: '在下方插入一行', onClick: () => insertRowAt(rIdx + 1) },
                            {
                              id: 'row-del',
                              label: `删除第 ${rIdx + 1} 行`,
                              danger: true,
                              dividerBefore: true,
                              onClick: () => deleteRowAt(rIdx),
                            },
                          ],
                          `第 ${rIdx + 1} 行`
                        )
                      }
                      className={`sticky left-0 z-20 border-b border-r border-[#DEE0E3] text-center text-[12px] cursor-pointer ${
                        isRowSelected
                          ? 'bg-[#EBF1FF] font-medium text-[#3370FF]'
                          : 'bg-[#F5F6F7] text-[#646A73] hover:bg-[#ECEEF1]'
                      }`}
                    >
                      {rIdx + 1}
                    </td>

                    {/* Data Cells */}
                    {columns.map((col, cIdx) => {
                      const merge = findMergeAt(activeSheet.merges, rIdx, cIdx);
                      if (merge && (merge.startRow !== rIdx || merge.startCol !== cIdx)) {
                        return null;
                      }

                      const rowSpan = merge ? merge.endRow - merge.startRow + 1 : 1;
                      const colSpan = merge ? merge.endCol - merge.startCol + 1 : 1;

                      const isFrozen = cIdx < freezeCols;
                      const isLastFrozen =
                        freezeCols > 0 && cIdx + colSpan - 1 === freezeCols - 1;

                      const isActiveOrigin = activeCoord.r === rIdx && activeCoord.c === cIdx;
                      const isInSelection =
                        rIdx >= normSel.r1 &&
                        rIdx <= normSel.r2 &&
                        cIdx >= normSel.c1 &&
                        cIdx <= normSel.c2;
                      const isEditing =
                        editingCell?.r === rIdx && editingCell?.c === cIdx;

                      const style = row.styles?.[col] || {};
                      const rawVal = row.cells[col] || '';
                      const displayVal = formatDisplayValue(rawVal, style);
                      const cellComment = activeSheet.comments?.[`${rIdx}:${cIdx}`];
                      const matchesFind =
                        showFindBar &&
                        findQuery.trim().length > 0 &&
                        rawVal.toLowerCase().includes(findQuery.trim().toLowerCase());

                      const alignClass =
                        style.align === 'left'
                          ? 'text-left'
                          : style.align === 'right'
                            ? 'text-right'
                            : 'text-center';

                      const vAlignVal =
                        style.vAlign === 'top'
                          ? 'top'
                          : style.vAlign === 'bottom'
                            ? 'bottom'
                            : 'middle';

                      return (
                        <td
                          key={col}
                          rowSpan={rowSpan}
                          colSpan={colSpan}
                          title={cellComment ? `批注：${cellComment}` : undefined}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            if (editingCell) commitInlineEdit();
                            if (formatPainterStyle) {
                              updateActiveSheet((sh) => ({
                                ...sh,
                                rows: sh.rows.map((rw, idx) =>
                                  idx === rIdx
                                    ? {
                                        ...rw,
                                        styles: {
                                          ...(rw.styles || {}),
                                          [col]: { ...formatPainterStyle },
                                        },
                                      }
                                    : rw
                                ),
                              }));
                              setFormatPainterStyle(null);
                              showToast('已应用格式刷');
                            }
                            if (e.shiftKey) {
                              setSelection((prev) => ({
                                ...prev,
                                end: { r: rIdx, c: cIdx },
                              }));
                            } else {
                              setSelection({
                                start: { r: rIdx, c: cIdx },
                                end: { r: rIdx, c: cIdx },
                              });
                              setIsDraggingSelect(true);
                            }
                            gridContainerRef.current?.focus();
                          }}
                          onMouseEnter={() => {
                            if (isDraggingSelect) {
                              setSelection((prev) => ({
                                ...prev,
                                end: { r: rIdx, c: cIdx },
                              }));
                            }
                          }}
                          onDoubleClick={() => startEditing(rIdx, cIdx)}
                          onContextMenu={(e) => handleCellContextMenu(e, rIdx, cIdx)}
                          style={{
                            left: isFrozen ? `${stickyLeftOffsets[cIdx]}px` : undefined,
                            backgroundColor: style.bg || '#FFFFFF',
                            color: style.color || '#1F2329',
                            fontSize: `${style.fontSize || 13}px`,
                            fontFamily: style.fontFamily || undefined,
                            fontWeight: style.bold ? 600 : 400,
                            fontStyle: style.italic ? 'italic' : undefined,
                            textDecoration: [
                              style.underline ? 'underline' : '',
                              style.strike ? 'line-through' : '',
                            ]
                              .filter(Boolean)
                              .join(' ') || undefined,
                            verticalAlign: vAlignVal,
                          }}
                          className={`relative px-2 py-1.5 leading-[1.45] cursor-cell ${
                            isFrozen ? 'sticky z-10' : ''
                          } ${
                            showGridlines
                              ? 'border-b border-r border-[#DEE0E3]'
                              : 'border-b border-r border-transparent'
                          } ${isLastFrozen ? 'border-r-2 border-r-[#B8BEC7]' : ''} ${alignClass}`}
                        >
                          {isEditing ? (
                            <textarea
                              ref={editTextareaRef}
                              value={editDraft}
                              onChange={e=>{setEditDraft(e.target.value);if(editingCell)setCellValue(editingCell.r,editingCell.c,e.target.value)}}
                              onBlur={() => commitInlineEdit()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.altKey && !e.shiftKey) {
                                  e.preventDefault();
                                  commitInlineEdit('down');
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  commitInlineEdit('right');
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  if(editingCell)setCellValue(editingCell.r,editingCell.c,originalValue.current)
                                  setEditingCell(null);
                                }
                              }}
                              rows={Math.max(2, editDraft.split('\n').length)}
                              className="w-full min-h-[28px] resize-none bg-white/95 p-0.5 text-left text-[13px] font-normal text-[#1F2329] outline-none"
                            />
                          ) : (
                            <div
                              className={
                                style.wrap === false
                                  ? 'truncate whitespace-nowrap'
                                  : 'whitespace-pre-wrap break-words'
                              }
                            >
                              {displayVal || '\u00A0'}
                            </div>
                          )}

                          {/* Multi-cell Selection Tint */}
                          {isInSelection && !isActiveOrigin && (
                            <div className="pointer-events-none absolute inset-0 bg-[#3370FF]/12" />
                          )}

                          {/* Find Match Highlight */}
                          {matchesFind && (
                            <div className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[#F59E0B] bg-[#FEF3C7]/40" />
                          )}

                          {/* Comment Orange Corner Marker */}
                          {cellComment && (
                            <div
                              className="pointer-events-none absolute right-0 top-0 h-0 w-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-[#F59E0B]"
                            />
                          )}

                          {/* Active Cell Feishu Blue Outline + Bottom-Right Fill Handle Dot */}
                          {isActiveOrigin && !isEditing && (
                            <>
                              <div className="pointer-events-none absolute inset-[-1px] z-20 border-2 border-[#3370FF]" />
                              <div
                                title="选中锚点"
                                className="pointer-events-none absolute -bottom-[5px] -right-[5px] z-30 h-[10px] w-[10px] rounded-full border-2 border-white bg-[#3370FF] shadow-sm"
                              />
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Quick Add Row Footer Bar */}
          <div className="flex items-center gap-2 border-t border-[#E5E7EB] bg-[#FAFBFB] px-3 py-1.5 text-[12px] text-[#646A73]">
            <button
              onClick={() => insertRowAt(rows.length)}
              className="flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[#EAECEF] hover:text-[#1F2329]"
            >
              <Plus className="h-3.5 w-3.5" />
              添加新行
            </button>
            <button
              onClick={() => insertColAt(columns.length)}
              className="flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[#EAECEF] hover:text-[#1F2329]"
            >
              <Plus className="h-3.5 w-3.5" />
              添加新列
            </button>
          </div>
        </div>
      </div>

      {/* 5. Bottom Status Bar (Exact Feishu Style: Count / Grid / Zoom) */}
      <div className="flex h-[28px] shrink-0 items-center justify-between border-t border-[#E5E7EB] bg-[#F5F6F7] px-3 text-[11.5px] text-[#646A73]">
        <div className="flex items-center gap-3">
          <span>本地工作簿 · {file.name}</span>
          {freezeCols > 0 && (
            <span className="text-[#3370FF]">已冻结前 {freezeCols} 列</span>
          )}
          {showFilterBar && filterKeyword && (
            <span className="text-[#3370FF]">筛选关键词：{filterKeyword}</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span>计数: {selectionStats.count}</span>
          {selectionStats.numericCount > 0 && (
            <span>
              求和: {selectionStats.sum.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}
            </span>
          )}
          <span className="h-3 w-[1px] bg-[#D0D3D6]" />
          <button
            onClick={() => setShowGridlines((v) => !v)}
            title="切换网格线"
            className={`rounded p-0.5 hover:bg-[#E5E7EB] ${
              showGridlines ? 'text-[#1F2329]' : 'text-[#8F959E]'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setZoom((z) => Math.max(70, z - 10))}
              title="缩小"
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-[#E5E7EB]"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              onClick={() => setZoom(100)}
              title="重置为 100%"
              className="w-10 text-center font-mono text-[11.5px] hover:text-[#1F2329]"
            >
              {zoom}%
            </button>
            <button
              onClick={() => setZoom((z) => Math.min(150, z + 10))}
              title="放大"
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-[#E5E7EB]"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
