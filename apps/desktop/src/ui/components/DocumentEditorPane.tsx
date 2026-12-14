import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  Bold,
  Check,
  CheckSquare,
  Code,
  Code2,
  Eye,
  GitCompare,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  ListTree,
  Minus,
  Plus,
  Quote,
  Save,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Type,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';
import { WorkspaceFile } from '../types/assistant';

/**
 * Decoupled Live WYSIWYG Markdown Document Editor
 * - Directly edits compiled formatted blocks (Typora / Feishu Docs style)
 * - Supports live Markdown typing shortcuts (# , ## , ### , - , 1. , [] , > , --- , ``` , /)
 * - Supports keyboard shortcuts (Ctrl+B / Ctrl+I / Ctrl+E / Ctrl+1/2/3 / Ctrl+S)
 * - Serializes back to clean standard .md text
 */

import {type BlockType,type DocBlock,parseMarkdownToBlocks,serializeBlocksToMarkdown,nextBlockId} from '../services/markdown'
function renderCompiledInline(text: string) {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|~~[^~]+~~)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1C211E]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#2A312D]">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[0.88em] px-1.5 py-0.5 rounded bg-[#EFF2EC] text-[#137660]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={idx} className="line-through text-[#8E9892]">
          {part.slice(2, -2)}
        </del>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function LocalImage({text,path}:{text:string,path:string}){
  const src=/^!\[([^\]]*)\]\(([^)]+)\)/.exec(text)
  if(!src)return <p>{text}</p>
  const rel=src[2].replace(/^\.?\/?assets\//,'/assets/')
  const url=new URL(rel,'vault-media://local/'+path.split('/').map(encodeURIComponent).join('/'))
  if(url.protocol!=='vault-media:'||url.host!=='local'||!url.pathname.startsWith('/assets/'))return <p>{text}</p>
  return <figure><img className="max-w-full rounded-xl my-3" src={url.href} alt={src[1]}/><figcaption>{src[1]}</figcaption></figure>
}

interface SlashOption {
  type: BlockType;
  label: string;
  shortcut: string;
  icon: typeof Type;
}

const SLASH_OPTIONS: SlashOption[] = [
  { type: 'h1', label: '一级标题', shortcut: '# + 空格', icon: Heading1 },
  { type: 'h2', label: '二级标题', shortcut: '## + 空格', icon: Heading2 },
  { type: 'h3', label: '三级标题', shortcut: '### + 空格', icon: Heading3 },
  { type: 'bullet', label: '无序列表', shortcut: '- + 空格', icon: List },
  { type: 'ordered', label: '有序列表', shortcut: '1. + 空格', icon: ListOrdered },
  { type: 'todo', label: '待办勾选框', shortcut: '[] + 空格', icon: CheckSquare },
  { type: 'quote', label: '引用块', shortcut: '> + 空格', icon: Quote },
  { type: 'callout', label: '重点高亮框', shortcut: '高亮提示', icon: Sparkles },
  { type: 'table', label: '插入表格', shortcut: '3×2 表格', icon: TableIcon },
  { type: 'code', label: '代码块', shortcut: '``` + 空格', icon: Code2 },
  { type: 'divider', label: '分割线', shortcut: '---', icon: Minus },
];

export function DocumentEditorPane({ file }: { file: WorkspaceFile }) {
  const { navigate, flush,setDocumentVersion, saveDocumentMarkdown, createAnchoredTodoFromDoc, showToast } = useAssistant();

  const [blocks, setBlocks] = useState<DocBlock[]>(() =>
    parseMarkdownToBlocks(file.markdownContent || '')
  );
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [slashBlockId, setSlashBlockId] = useState<string | null>(null);
  const [sourceMode, setSourceMode] = useState(false);
  const [rawSource, setRawSource] = useState(file.markdownContent || '');
  const [outlineOpen, setOutlineOpen] = useState(true);
  const conflict=file.externalDiskContent!==undefined
  const [selectedQuote, setSelectedQuote] = useState('');
  const [isDirty, setIsDirty] = useState(false);

  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  // Sync when switching files
  const latest=useRef(file.markdownContent??'')
  useEffect(()=>{
    if(latest.current!==(file.markdownContent??'')){
      latest.current=file.markdownContent??''
      setBlocks(parseMarkdownToBlocks(latest.current));setRawSource(latest.current)
    }
    if(file.updatedAt!=='刚刚')setIsDirty(false)
  },[file.markdownContent,file.updatedAt])
  function stage(md:string) {
    latest.current=md
    setIsDirty(true)
    saveDocumentMarkdown(file.id,md)
  }
  async function attach(files:File[]) {
    const links=[]
    for(const f of files) {
      const item=await window.assistant.attach(f.name,new Uint8Array(await f.arrayBuffer()),file.projectId,file.path)
      links.push((f.type.startsWith('image/')?'!':'')+'['+f.name.replace(/[\[\]]/g,'')+'](vault-media://local/'+item.path+')')
    }
    const md=latest.current+'\n\n'+links.join('\n\n')+'\n'
    setRawSource(md);setBlocks(parseMarkdownToBlocks(md));stage(md)
  }
  useEffect(()=>{
    const paste=(e:ClipboardEvent)=>{if(e.clipboardData?.files.length){e.preventDefault();void attach(Array.from(e.clipboardData.files))}}
    window.addEventListener('paste',paste);return ()=>window.removeEventListener('paste',paste)
  },[file.id])

  // Auto-resize focused textarea smoothly
  const autoSizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 26)}px`;
  };

  useEffect(() => {
    if (focusedBlockId) {
      const el = inputRefs.current[focusedBlockId];
      if (el) {
        autoSizeTextarea(el);
      }
    }
  }, [focusedBlockId, blocks]);

  const commitBlocks = (next: DocBlock[]) => {
    setBlocks(next);
    stage(serializeBlocksToMarkdown(next))
  };

  const handleSaveNow = () => {
    const md = sourceMode ? rawSource : serializeBlocksToMarkdown(blocks);
    if (sourceMode) {
      setBlocks(parseMarkdownToBlocks(rawSource));
    } else {
      setRawSource(md);
    }
    stage(md);void flush()
  };

  const focusBlock = (id: string, cursorAtEnd = true) => {
    setFocusedBlockId(id);
    window.setTimeout(() => {
      const el = inputRefs.current[id];
      if (el) {
        el.focus();
        autoSizeTextarea(el);
        const pos = cursorAtEnd ? el.value.length : 0;
        el.setSelectionRange(pos, pos);
      }
    }, 10);
  };

  // Apply inline markdown wrapper (Ctrl+B, Ctrl+I, Ctrl+E)
  const applyInlineWrap = (wrapper: string) => {
    if (!focusedBlockId) {
      showToast('请先点击任意段落，再使用加粗/斜体/代码格式');
      return;
    }
    const el = inputRefs.current[focusedBlockId];
    const blk = blocks.find((b) => b.id === focusedBlockId);
    if (!el || !blk) return;

    const start = el.selectionStart ?? blk.text.length;
    const end = el.selectionEnd ?? blk.text.length;
    const selected = blk.text.slice(start, end) || '文本';
    const nextText =
      blk.text.slice(0, start) + `${wrapper}${selected}${wrapper}` + blk.text.slice(end);
    commitBlocks(blocks.map((b) => (b.id === focusedBlockId ? { ...b, text: nextText } : b)));
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + wrapper.length, start + wrapper.length + selected.length);
    }, 10);
  };

  // Convert currently focused block type (or insert new block if none focused)
  const applyBlockType = (targetType: BlockType, specificBlockId?: string) => {
    const activeId = specificBlockId || focusedBlockId;
    setSlashBlockId(null);

    if (targetType === 'table') {
      const newTable: DocBlock = {
        id: nextBlockId(),
        type: 'table',
        text: '',
        tableData: {
          headers: ['项目 / 条目', '状态', '说明'],
          rows: [
            ['示例项一', '进行中', '点击单元格可直接修改'],
            ['示例项二', '待确认', '支持新增行与列'],
          ],
        },
      };
      const idx = activeId ? blocks.findIndex((b) => b.id === activeId) : blocks.length - 1;
      const copy = [...blocks];
      if (activeId && copy[idx] && copy[idx].text.trim() === '/') {
        copy.splice(idx, 1, newTable);
      } else {
        copy.splice(idx + 1, 0, newTable);
      }
      commitBlocks(copy);
      return;
    }

    if (targetType === 'divider') {
      const divBlock: DocBlock = { id: nextBlockId(), type: 'divider', text: '' };
      const afterPara: DocBlock = { id: nextBlockId(), type: 'paragraph', text: '' };
      const idx = activeId ? blocks.findIndex((b) => b.id === activeId) : blocks.length - 1;
      const copy = [...blocks];
      if (activeId && copy[idx] && (copy[idx].text.trim() === '/' || copy[idx].text.trim() === '')) {
        copy.splice(idx, 1, divBlock, afterPara);
      } else {
        copy.splice(idx + 1, 0, divBlock, afterPara);
      }
      commitBlocks(copy);
      focusBlock(afterPara.id, false);
      return;
    }

    if (!activeId) {
      const created: DocBlock = { id: nextBlockId(), type: targetType, text: '' };
      commitBlocks([...blocks, created]);
      focusBlock(created.id, false);
      return;
    }

    commitBlocks(
      blocks.map((b) => {
        if (b.id !== activeId) return b;
        const cleanedText = b.text === '/' ? '' : b.text;
        return {
          ...b,
          type: targetType,
          text: cleanedText,
          checked: targetType === 'todo' ? Boolean(b.checked) : undefined,
        };
      })
    );
    focusBlock(activeId, true);
  };

  // Live Markdown shortcut detection on input change!
  const handleBlockTextChange = (block: DocBlock, nextVal: string) => {
    // Open slash menu when typing single "/"
    if (nextVal === '/') {
      setSlashBlockId(block.id);
    } else if (slashBlockId === block.id) {
      setSlashBlockId(null);
    }

    // Live Markdown Prefix Compilation (only on paragraph / standard text lines)
    if (block.type === 'paragraph') {
      if (nextVal.startsWith('# ')) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id ? { ...b, type: 'h1', text: nextVal.slice(2) } : b
          )
        );
        return;
      }
      if (nextVal.startsWith('## ')) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id ? { ...b, type: 'h2', text: nextVal.slice(3) } : b
          )
        );
        return;
      }
      if (nextVal.startsWith('### ')) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id ? { ...b, type: 'h3', text: nextVal.slice(4) } : b
          )
        );
        return;
      }
      if (nextVal.startsWith('- ') || nextVal.startsWith('* ')) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id ? { ...b, type: 'bullet', text: nextVal.slice(2) } : b
          )
        );
        return;
      }
      if (/^1\.\s/.test(nextVal)) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id ? { ...b, type: 'ordered', text: nextVal.replace(/^1\.\s/, '') } : b
          )
        );
        return;
      }
      if (nextVal.startsWith('[] ') || nextVal.startsWith('[ ] ')) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id
              ? { ...b, type: 'todo', checked: false, text: nextVal.replace(/^\[ ?\]\s/, '') }
              : b
          )
        );
        return;
      }
      if (nextVal.startsWith('> ') || nextVal.startsWith('》 ')) {
        commitBlocks(
          blocks.map((b) =>
            b.id === block.id ? { ...b, type: 'quote', text: nextVal.slice(2) } : b
          )
        );
        return;
      }
      if (nextVal === '---' || nextVal === '———') {
        const idx = blocks.findIndex((b) => b.id === block.id);
        const divBlock: DocBlock = { id: nextBlockId(), type: 'divider', text: '' };
        const nextPara: DocBlock = { id: nextBlockId(), type: 'paragraph', text: '' };
        const copy = [...blocks];
        copy.splice(idx, 1, divBlock, nextPara);
        commitBlocks(copy);
        focusBlock(nextPara.id, false);
        return;
      }
      if (nextVal === '``` ' || nextVal === '```') {
        commitBlocks(
          blocks.map((b) => (b.id === block.id ? { ...b, type: 'code', text: '' } : b))
        );
        return;
      }
    }

    commitBlocks(blocks.map((b) => (b.id === block.id ? { ...b, text: nextVal } : b)));
  };

  // Keyboard navigation & block splitting / merging
  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    block: DocBlock,
    idx: number
  ) => {
    const el = e.currentTarget;

    // Save shortcut Ctrl+S
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleSaveNow();
      return;
    }
    // Inline shortcuts Ctrl+B / Ctrl+I / Ctrl+E
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyInlineWrap('**');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyInlineWrap('*');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      applyInlineWrap('`');
      return;
    }
    // Heading shortcuts Ctrl+1/2/3/0
    if ((e.ctrlKey || e.metaKey) && ['1', '2', '3', '0'].includes(e.key)) {
      e.preventDefault();
      const map: Record<string, BlockType> = {
        '1': 'h1',
        '2': 'h2',
        '3': 'h3',
        '0': 'paragraph',
      };
      applyBlockType(map[e.key], block.id);
      return;
    }

    if (e.key === 'Escape' && slashBlockId) {
      e.preventDefault();
      setSlashBlockId(null);
      return;
    }

    // Enter: split block (unless Shift+Enter or inside code/callout block)
    if (e.key === 'Enter' && !e.shiftKey && block.type !== 'code' && block.type !== 'callout') {
      e.preventDefault();
      setSlashBlockId(null);

      // Pressing Enter on an empty list/quote item exits the list cleanly back to paragraph
      if (
        !block.text.trim() &&
        (block.type === 'bullet' ||
          block.type === 'ordered' ||
          block.type === 'todo' ||
          block.type === 'quote')
      ) {
        commitBlocks(blocks.map((b) => (b.id === block.id ? { ...b, type: 'paragraph' } : b)));
        return;
      }

      const start = el.selectionStart ?? block.text.length;
      const end = el.selectionEnd ?? block.text.length;
      const before = block.text.slice(0, start);
      const after = block.text.slice(end);

      const nextType: BlockType =
        block.type === 'bullet' || block.type === 'ordered' || block.type === 'todo'
          ? block.type
          : 'paragraph';

      const newBlock: DocBlock = {
        id: nextBlockId(),
        type: nextType,
        text: after,
        checked: nextType === 'todo' ? false : undefined,
      };

      const copy = [...blocks];
      copy[idx] = { ...block, text: before };
      copy.splice(idx + 1, 0, newBlock);
      commitBlocks(copy);
      focusBlock(newBlock.id, false);
      return;
    }

    // Backspace at cursor position 0
    if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (block.type !== 'paragraph') {
        e.preventDefault();
        commitBlocks(blocks.map((b) => (b.id === block.id ? { ...b, type: 'paragraph' } : b)));
        return;
      }
      if (idx > 0) {
        const prev = blocks[idx - 1];
        if (prev.type !== 'table' && prev.type !== 'divider' && prev.type !== 'diagram') {
          e.preventDefault();
          const prevLen = prev.text.length;
          const mergedText = prev.text + block.text;
          const copy = blocks.filter((b) => b.id !== block.id);
          copy[idx - 1] = { ...prev, text: mergedText };
          commitBlocks(copy);
          setFocusedBlockId(prev.id);
          window.setTimeout(() => {
            const prevEl = inputRefs.current[prev.id];
            if (prevEl) {
              prevEl.focus();
              autoSizeTextarea(prevEl);
              prevEl.setSelectionRange(prevLen, prevLen);
            }
          }, 10);
        } else if (!block.text) {
          e.preventDefault();
          commitBlocks(blocks.filter((b) => b.id !== block.id));
        }
      }
      return;
    }

    // ArrowUp / ArrowDown navigation between blocks
    if (e.key === 'ArrowUp' && el.selectionStart === 0 && idx > 0) {
      for (let j = idx - 1; j >= 0; j--) {
        const target = blocks[j];
        if (target.type !== 'table' && target.type !== 'divider' && target.type !== 'diagram') {
          e.preventDefault();
          focusBlock(target.id, true);
          break;
        }
      }
    } else if (e.key === 'ArrowDown' && el.selectionStart === block.text.length && idx < blocks.length - 1) {
      for (let j = idx + 1; j < blocks.length; j++) {
        const target = blocks[j];
        if (target.type !== 'table' && target.type !== 'divider' && target.type !== 'diagram') {
          e.preventDefault();
          focusBlock(target.id, false);
          break;
        }
      }
    }
  };

  // Live outline headings
  const headings = useMemo(() => {
    return blocks
      .filter((b) => b.type === 'h1' || b.type === 'h2' || b.type === 'h3')
      .map((b) => ({
        id: b.id,
        level: b.type === 'h1' ? 1 : b.type === 'h2' ? 2 : 3,
        text: b.text || '未命名标题',
      }));
  }, [blocks]);

  const handleMouseUpSelection = () => {
    const sel = window.getSelection()?.toString().trim() || '';
    if (sel.length >= 4 && sel.length <= 120) {
      setSelectedQuote(sel);
    }
  };

  const handleCreateAnchoredTodo = () => {
    if(!selectedQuote)return showToast('请先选中要建待办的文字')
    const quote=selectedQuote
    createAnchoredTodoFromDoc(file.id, quote);
    setSelectedQuote('');
  };

  const currentMarkdown = useMemo(
    () => (sourceMode ? rawSource : serializeBlocksToMarkdown(blocks)),
    [sourceMode, rawSource, blocks]
  );

  const diskExternal=file.externalDiskContent??''

  // Compute sequential ordered list indices
  let runningOrder = 0;

  return (
    <div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void attach(Array.from(e.dataTransfer.files))}} className="h-full flex flex-col bg-[#F7F8F6]">
      {/* Row 1: Document Info & Actions Bar */}
      <div className="px-5 py-2 bg-white border-b border-[#E5E7E2] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-[12px] text-[#6B7670]">
          <span className="font-medium text-[#35547A]">本地文档 (.md)</span>
          <span>·</span>
          <span>{isDirty ? '有未保存更改' : `已保存 · ${file.updatedAt}`}</span>
          {file.projectId && file.projectName && (
            <>
              <span>·</span>
              <button
                type="button"
                onClick={() => navigate({ type: 'project', projectId: file.projectId! })}
                className="text-[#137660] hover:underline cursor-pointer"
              >
                所属项目：{file.projectName}
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateAnchoredTodo}
            className={`px-2.5 py-1 rounded-md border text-[12px] flex items-center gap-1.5 transition-colors cursor-pointer ${
              selectedQuote
                ? 'bg-[#137660] border-[#137660] text-white font-medium'
                : 'bg-white border-[#DCE0D8] text-[#454E49] hover:border-[#137660] hover:text-[#137660]'
            }`}
          >
            <BellPlus className="w-3.5 h-3.5" />
            <span>{selectedQuote ? '将选中段落建为待办' : '划词建待办'}</span>
          </button>

          {!conflict && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (sourceMode) {
                    setBlocks(parseMarkdownToBlocks(rawSource));
                    setSourceMode(false);
                  } else {
                    setRawSource(serializeBlocksToMarkdown(blocks));
                    setSourceMode(true);
                  }
                }}
                className={`px-2.5 py-1 rounded-md border text-[12px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                  sourceMode
                    ? 'bg-[#EBF5F2] border-[#C4E0D8] text-[#137660] font-medium'
                    : 'bg-white border-[#DCE0D8] text-[#454E49] hover:border-[#C7CEC2]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{sourceMode ? '返回实时编译视图' : '查看源码'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveNow}
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isDirty
                    ? 'bg-[#137660] hover:bg-[#0F6250] text-white'
                    : 'bg-[#F2F4F0] text-[#454E49] hover:bg-[#E6EAE3]'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isDirty ? '保存修改' : '已保存'}</span>
              </button>

              <button
                type="button"
                onClick={() => setOutlineOpen((v) => !v)}
                title="切换右侧标题大纲"
                className={`p-1.5 rounded-md border text-[12px] cursor-pointer ${
                  outlineOpen
                    ? 'bg-[#EBF5F2] border-[#C4E0D8] text-[#137660]'
                    : 'bg-white border-[#DCE0D8] text-[#6B7670]'
                }`}
              >
                <ListTree className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Row 2: Live WYSIWYG Formatting Toolbar */}
      {!conflict && !sourceMode && (
        <div className="px-5 py-1.5 bg-[#FAFBF9] border-b border-[#E5E7E2] flex flex-wrap items-center justify-between gap-2 shrink-0 select-none">
          <div className="flex flex-wrap items-center gap-0.5">
            {[
              { label: '正文', icon: Type, action: () => applyBlockType('paragraph'), tip: '正文 (Ctrl+0)' },
              { label: 'H1', icon: Heading1, action: () => applyBlockType('h1'), tip: '一级标题 (# + 空格 / Ctrl+1)' },
              { label: 'H2', icon: Heading2, action: () => applyBlockType('h2'), tip: '二级标题 (## + 空格 / Ctrl+2)' },
              { label: 'H3', icon: Heading3, action: () => applyBlockType('h3'), tip: '三级标题 (### + 空格 / Ctrl+3)' },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  btn.action();
                }}
                title={btn.tip}
                className="px-2 py-1 rounded text-[12px] text-[#454E49] hover:bg-[#EBF5F2] hover:text-[#137660] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <btn.icon className="w-3.5 h-3.5" />
              </button>
            ))}

            <span className="w-px h-4 bg-[#DCE0D8] mx-1.5" />

            {[
              { icon: Bold, action: () => applyInlineWrap('**'), tip: '加粗 (Ctrl+B)' },
              { icon: Italic, action: () => applyInlineWrap('*'), tip: '斜体 (Ctrl+I)' },
              { icon: Code, action: () => applyInlineWrap('`'), tip: '行内代码 (Ctrl+E)' },
            ].map((btn, i) => (
              <button
                key={i}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  btn.action();
                }}
                title={btn.tip}
                className="p-1.5 rounded text-[#454E49] hover:bg-[#EBF5F2] hover:text-[#137660] cursor-pointer transition-colors"
              >
                <btn.icon className="w-3.5 h-3.5" />
              </button>
            ))}

            <span className="w-px h-4 bg-[#DCE0D8] mx-1.5" />

            {[
              { icon: List, action: () => applyBlockType('bullet'), tip: '无序列表 (- + 空格)' },
              { icon: ListOrdered, action: () => applyBlockType('ordered'), tip: '有序列表 (1. + 空格)' },
              { icon: CheckSquare, action: () => applyBlockType('todo'), tip: '待办清单 ([] + 空格)' },
              { icon: Quote, action: () => applyBlockType('quote'), tip: '引用块 (> + 空格)' },
              { icon: Sparkles, action: () => applyBlockType('callout'), tip: '重点高亮框' },
              { icon: TableIcon, action: () => applyBlockType('table'), tip: '插入表格' },
              { icon: Code2, action: () => applyBlockType('code'), tip: '代码块 (```)' },
              { icon: Minus, action: () => applyBlockType('divider'), tip: '分割线 (---)' },
            ].map((btn, i) => (
              <button
                key={i}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  btn.action();
                }}
                title={btn.tip}
                className="p-1.5 rounded text-[#454E49] hover:bg-[#EBF5F2] hover:text-[#137660] cursor-pointer transition-colors"
              >
                <btn.icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>

          <span className="text-[11px] text-[#86918B] hidden md:inline">
            支持实时快捷键：<code className="font-mono text-[#137660]">## </code>二级标题 ·{' '}
            <code className="font-mono text-[#137660]">- </code>列表 ·{' '}
            <code className="font-mono text-[#137660]">[] </code>待办 ·{' '}
            <code className="font-mono text-[#137660]">/</code>快捷插入
          </span>
        </div>
      )}

      {/* External Conflict Side-by-Side Diff View */}
      {conflict ? (
        <div className="flex-1 overflow-y-auto p-5">
          <div className="max-w-[1160px] mx-auto space-y-4">
            <div className="bg-[#FDF6E7] border border-[#F0D9A8] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[13px] text-[#8A5110]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  <strong>检测到外部修改，绝不静默覆盖：</strong>
                  磁盘文件刚刚被外部编辑器更新，请比对后决定保留哪一版。
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setBlocks(parseMarkdownToBlocks(diskExternal));
                    setRawSource(diskExternal);
                    setDocumentVersion(file.id,true)
                    setIsDirty(false);
                    showToast('已采用磁盘外部新版本，冲突已消解');
                  }}
                  className="px-3 py-1.5 rounded-md bg-white border border-[#E6C687] text-[12px] font-medium text-[#8A5110] hover:bg-[#FAF0D7] cursor-pointer"
                >
                  采用磁盘版本
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocumentVersion(file.id,false)
                    showToast('已保留当前草稿并写回磁盘');
                  }}
                  className="px-3 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>保留我的草稿并保存</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-[#DCE0D8] overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#F4F8F6] border-b border-[#DCE6E1] flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#137660]">左栏 · 当前编辑版本</span>
                  <span className="text-[#737E78]">实时缓冲</span>
                </div>
                <pre className="p-4 text-[12.5px] font-mono text-[#2A312D] whitespace-pre-wrap leading-relaxed overflow-auto max-h-[60vh]">
                  {currentMarkdown}
                </pre>
              </div>

              <div className="bg-white rounded-xl border border-[#E8D5B0] overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#FDF6E7] border-b border-[#F0D9A8] flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#9A5B13]">右栏 · 磁盘外部新版本</span>
                  <span className="text-[#9A5B13]/80">磁盘监听变更</span>
                </div>
                <pre className="p-4 text-[12.5px] font-mono text-[#2A312D] whitespace-pre-wrap leading-relaxed overflow-auto max-h-[60vh]">
                  {diskExternal}
                </pre>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Live WYSIWYG Document Canvas + Right Outline TOC */
        <div className="flex-1 overflow-hidden flex">
          <div
            className="flex-1 overflow-y-auto px-6 py-6"
            onMouseUp={handleMouseUpSelection}
          >
            <div className="max-w-[840px] mx-auto bg-white rounded-xl border border-[#E5E7E2] px-9 py-8 shadow-[0_1px_2px_rgba(28,33,30,0.02)] min-h-[620px]">
              {selectedQuote && (
                <div className="mb-4 px-3.5 py-2 rounded-lg bg-[#EBF5F2] border border-[#C4E0D8] flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[#137660] truncate">已划选：“{selectedQuote}”</span>
                  <button
                    type="button"
                    onClick={handleCreateAnchoredTodo}
                    className="px-2.5 py-1 rounded bg-[#137660] text-white font-medium cursor-pointer shrink-0"
                  >
                    生成带回跳锚点的待办
                  </button>
                </div>
              )}

              {sourceMode ? (
                <textarea
                  value={rawSource}
                  onChange={(e) => {
                    setRawSource(e.target.value);
                    stage(e.target.value)
                  }}
                  className="w-full min-h-[540px] font-mono text-[13.5px] text-[#1C211E] leading-relaxed outline-none resize-y bg-[#FAFBF9] border border-[#E5E7E2] rounded-lg p-4"
                />
              ) : (
                <div className="space-y-1.5">
                  {blocks.map((block, idx) => {
                    if (block.type === 'ordered') {
                      runningOrder += 1;
                    } else {
                      runningOrder = 0;
                    }
                    const currentOrderNum = runningOrder;
                    const isFocused = focusedBlockId === block.id;

                    // 1. Divider block
                    if (block.type === 'divider') {
                      return (
                        <div key={block.id} className="py-2 group relative flex items-center">
                          <hr className="flex-1 border-t border-[#E2E6DF]" />
                          <button
                            type="button"
                            onClick={() => commitBlocks(blocks.filter((b) => b.id !== block.id))}
                            className="opacity-0 group-hover:opacity-100 ml-2 p-1 text-[#9AA49E] hover:text-[#A24336] cursor-pointer"
                            title="删除分割线"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    }

                    // 2. Diagram block
                    if (block.type === 'diagram') {
                      return (
                        <div key={block.id} className="group relative">
                          <LocalImage text={block.text} path={file.path??'docs/note.md'}/>
                        </div>
                      );
                    }

                    // 3. Inline Editable Table Block
                    if (block.type === 'table' && block.tableData) {
                      const td = block.tableData;
                      const updateTable = (nextHeaders: string[], nextRows: string[][]) => {
                        commitBlocks(
                          blocks.map((b) =>
                            b.id === block.id
                              ? { ...b, tableData: { headers: nextHeaders, rows: nextRows } }
                              : b
                          )
                        );
                      };
                      return (
                        <div key={block.id} className="my-4 group space-y-1.5">
                          <div className="overflow-x-auto rounded-lg border border-[#E2E6DF]">
                            <table className="w-full text-left text-[13px] border-collapse">
                              <thead className="bg-[#F5F7F3] border-b border-[#E2E6DF]">
                                <tr>
                                  {td.headers.map((h, cIdx) => (
                                    <th key={cIdx} className="p-0 border-r last:border-r-0 border-[#E5E7E2]">
                                      <input
                                        value={h}
                                        onChange={(e) => {
                                          const nh = [...td.headers];
                                          nh[cIdx] = e.target.value;
                                          updateTable(nh, td.rows);
                                        }}
                                        className="w-full px-3 py-2 bg-transparent font-medium text-[#3F4843] outline-none focus:bg-white"
                                      />
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#ECEFE9]">
                                {td.rows.map((row, rIdx) => (
                                  <tr key={rIdx} className="hover:bg-[#FAFBF9]">
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="p-0 border-r last:border-r-0 border-[#ECEFE9]"
                                      >
                                        <input
                                          value={cell}
                                          onChange={(e) => {
                                            const nr = td.rows.map((r, ri) =>
                                              ri === rIdx
                                                ? r.map((cv, ci) =>
                                                    ci === cIdx ? e.target.value : cv
                                                  )
                                                : r
                                            );
                                            updateTable(td.headers, nr);
                                          }}
                                          className="w-full px-3 py-2 bg-transparent text-[#2A312D] outline-none focus:bg-[#F4F8F6] tabular-nums"
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="flex items-center gap-2 text-[11.5px] text-[#7B857F]">
                            <button
                              type="button"
                              onClick={() =>
                                updateTable(td.headers, [
                                  ...td.rows,
                                  td.headers.map(() => ''),
                                ])
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#EBF5F2] hover:text-[#137660] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>加一行</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateTable(
                                  [...td.headers, `列 ${td.headers.length + 1}`],
                                  td.rows.map((r) => [...r, ''])
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#EBF5F2] hover:text-[#137660] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>加一列</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => commitBlocks(blocks.filter((b) => b.id !== block.id))}
                              className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#FDF2F0] hover:text-[#A24336] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>删除表格</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // 4. Text-based Live Compiled Blocks (H1, H2, H3, paragraph, list, todo, quote, callout, code)
                    const textStyleByType: Record<BlockType, string> = {
                      h1: 'text-[23px] font-semibold tracking-tight text-[#1C211E] leading-snug',
                      h2: 'text-[17px] font-semibold text-[#1C211E] leading-snug',
                      h3: 'text-[15px] font-semibold text-[#2A312D] leading-snug',
                      paragraph: 'text-[14.5px] text-[#2A312D] leading-relaxed',
                      bullet: 'text-[14.5px] text-[#2A312D] leading-relaxed',
                      ordered: 'text-[14.5px] text-[#2A312D] leading-relaxed',
                      todo: `text-[14.5px] leading-relaxed ${
                        block.checked ? 'line-through text-[#94A099]' : 'text-[#2A312D]'
                      }`,
                      quote: 'text-[13.5px] text-[#515B55] leading-relaxed italic',
                      callout: 'text-[13.5px] text-[#22332C] leading-relaxed',
                      code: 'font-mono text-[13px] text-[#1C211E] leading-relaxed',
                      divider: '',
                      table: '',
                      diagram: '',
                    };

                    const wrapperStyleByType: Record<BlockType, string> = {
                      h1: 'mt-1 mb-3',
                      h2: 'mt-6 mb-2 pb-1.5 border-b border-[#ECEFE9]',
                      h3: 'mt-4 mb-1',
                      paragraph: 'py-0.5',
                      bullet: 'py-0.5 flex items-start gap-2.5',
                      ordered: 'py-0.5 flex items-start gap-2',
                      todo: 'py-0.5 flex items-start gap-2.5',
                      quote: 'my-2 px-4 py-2.5 rounded-lg bg-[#F5F7F3] border border-[#E5E7E2]',
                      callout: 'my-3 px-4 py-3.5 rounded-xl bg-[#F2F8F5] border border-[#CCE2D9]',
                      code: 'my-3 px-4 py-3 rounded-lg bg-[#F4F6F2] border border-[#E2E6DF]',
                      divider: '',
                      table: '',
                      diagram: '',
                    };

                    const placeholderByType: Record<BlockType, string> = {
                      h1: '一级标题…',
                      h2: '二级标题…',
                      h3: '三级标题…',
                      paragraph: '输入正文，或输入 ## / - / [] / > / / 触发快捷排版…',
                      bullet: '列表项…',
                      ordered: '有序列表项…',
                      todo: '待办事项…',
                      quote: '输入引用内容…',
                      callout: '输入重点提示内容（Shift+Enter 换行）…',
                      code: '输入代码片段…',
                      divider: '',
                      table: '',
                      diagram: '',
                    };

                    return (
                      <div
                        key={block.id}
                        id={`doc-block-${block.id}`}
                        className={`relative group rounded-md transition-colors ${wrapperStyleByType[block.type]}`}
                      >
                        {/* Leading Prefix Controls for Bullet / Ordered / Todo */}
                        {block.type === 'bullet' && (
                          <span className="text-[#137660] mt-[7px] text-[9px] select-none shrink-0">
                            ●
                          </span>
                        )}
                        {block.type === 'ordered' && (
                          <span className="text-[#137660] font-mono tabular-nums text-[13.5px] mt-[2px] min-w-[20px] select-none shrink-0">
                            {currentOrderNum}.
                          </span>
                        )}
                        {block.type === 'todo' && (
                          <button
                            type="button"
                            onClick={() =>
                              commitBlocks(
                                blocks.map((b) =>
                                  b.id === block.id ? { ...b, checked: !b.checked } : b
                                )
                              )
                            }
                            className={`w-[16px] h-[16px] mt-[5px] rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                              block.checked
                                ? 'bg-[#137660] border-[#137660] text-white'
                                : 'border-[#BFC6BC] bg-white hover:border-[#137660]'
                            }`}
                          >
                            {block.checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </button>
                        )}

                        {/* Editable Block Surface: Shows compiled rich inline when unfocused, instant textarea when focused */}
                        <div className="flex-1 min-w-0">
                          {isFocused ? (
                            <textarea
                              ref={(el) => {
                                inputRefs.current[block.id] = el;
                                if (el) autoSizeTextarea(el);
                              }}
                              rows={1}
                              value={block.text}
                              onChange={(e) => {
                                handleBlockTextChange(block, e.target.value);
                                autoSizeTextarea(e.target);
                              }}
                              onKeyDown={(e) => handleBlockKeyDown(e, block, idx)}
                              onBlur={() => {
                                window.setTimeout(() => {
                                  setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                                  setSlashBlockId((cur) => (cur === block.id ? null : cur));
                                }, 140);
                              }}
                              placeholder={placeholderByType[block.type]}
                              className={`w-full bg-transparent outline-none resize-none overflow-hidden block ${textStyleByType[block.type]} placeholder:text-[#A4AEA8]`}
                            />
                          ) : (
                            <div
                              onClick={() => focusBlock(block.id, true)}
                              className={`cursor-text min-h-[26px] whitespace-pre-wrap break-words ${textStyleByType[block.type]}`}
                            >
                              {block.text ? (
                                block.type === 'code' ? (
                                  block.text
                                ) : (
                                  renderCompiledInline(block.text)
                                )
                              ) : (
                                <span className="text-[#B4BEB8] text-[13.5px] font-normal">
                                  {idx === blocks.length - 1
                                    ? placeholderByType[block.type]
                                    : '点击编辑…'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Slash Command Quick Insert Popover */}
                        {slashBlockId === block.id && (
                          <div className="absolute left-0 top-full mt-1 z-30 w-[260px] bg-white rounded-xl border border-[#DCE0D8] shadow-xl py-1.5">
                            <div className="px-3 py-1 text-[11px] font-medium text-[#7B857F]">
                              快捷插入区块（点击转换）
                            </div>
                            <div className="max-h-[280px] overflow-y-auto">
                              {SLASH_OPTIONS.map((opt) => (
                                <button
                                  key={opt.type}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    applyBlockType(opt.type, block.id);
                                  }}
                                  className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-[#EBF5F2] transition-colors cursor-pointer"
                                >
                                  <span className="flex items-center gap-2 text-[12.5px] text-[#1C211E]">
                                    <opt.icon className="w-3.5 h-3.5 text-[#137660]" />
                                    <span>{opt.label}</span>
                                  </span>
                                  <span className="text-[11px] font-mono text-[#86918B]">
                                    {opt.shortcut}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Click bottom area to append a new paragraph */}
                  <div
                    onClick={() => {
                      const last = blocks[blocks.length - 1];
                      if (last && last.type === 'paragraph' && !last.text) {
                        focusBlock(last.id, false);
                      } else {
                        const created: DocBlock = { id: nextBlockId(), type: 'paragraph', text: '' };
                        commitBlocks([...blocks, created]);
                        focusBlock(created.id, false);
                      }
                    }}
                    className="h-24 cursor-text"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right Collapsible Live Outline TOC */}
          {outlineOpen && (
            <aside className="hidden xl:block w-[220px] shrink-0 border-l border-[#E5E7E2] bg-[#FAFBF9] p-4 overflow-y-auto">
              <div className="text-[11.5px] font-medium text-[#737E78] mb-2.5 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                <span>文档目录大纲</span>
              </div>
              {headings.length === 0 ? (
                <div className="text-[12px] text-[#94A099]">输入 ## 空格可创建二级标题</div>
              ) : (
                <ul className="space-y-1.5 text-[12.5px]">
                  {headings.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const el = document.getElementById(`doc-block-${h.id}`);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          focusBlock(h.id, true);
                        }}
                        className={`w-full text-left truncate cursor-pointer transition-colors hover:text-[#137660] ${
                          h.level === 1
                            ? 'font-semibold text-[#1C211E]'
                            : h.level === 2
                              ? 'pl-2 font-medium text-[#454E49]'
                              : 'pl-4 text-[12px] text-[#6B7670]'
                        }`}
                      >
                        {h.text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          )}
        </div>
      )}
      {!!file.linkedStreamIds?.length&&<footer className="bg-white p-2 border-t border-[#E5E7E2]">
        {file.linkedStreamIds.map((id,i)=><button key={id} className="chip" onClick={()=>navigate({type:'stream'},id)}>↗ 原始记录 {i+1}</button>)}</footer>}
    </div>
  );
}
