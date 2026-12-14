export type BlockType =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'paragraph'
  | 'bullet'
  | 'ordered'
  | 'todo'
  | 'quote'
  | 'callout'
  | 'code'
  | 'divider'
  | 'table'
  | 'diagram';

export interface DocBlock {
  id: string;
  fence?:string
  depth?:number
  original?:{raw:string,signature:string,separator:string,leading:string}
  type: BlockType;
  text: string;
  checked?: boolean;
  tableData?: {
    headers: string[];
    rows: string[][];
  };
}

let blockCounter = 0;
export function nextBlockId() {
  blockCounter += 1;
  return `blk-${Date.now()}-${blockCounter}`;
}

function signature(b:DocBlock){return JSON.stringify([b.type,b.text,b.checked,b.tableData])}
export function parseMarkdownToBlocks(markdown:string):DocBlock[]{
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let i = 0;

  let last=0
  const eol=markdown.includes('\r\n')?'\r\n':'\n'
  // Keep untouched block text and separators, including blank lines and table alignment.
  function remember(){
    const b=blocks.at(-1)
    if(!b || b.original)return
    const raw=lines.slice(last,i).join(eol)
    let j=i
    while(j<lines.length&&!lines[j].trim())j++
    const leading=blocks.length===1&&last?lines.slice(0,last).join(eol)+eol:''
    const separator=(i<lines.length?eol:'')+lines.slice(i,j).join(eol)+(i<j&&j<lines.length?eol:'')
    b.original={signature:signature(b),raw,leading,separator}
  }
  while(i<lines.length){
    const raw = lines[i];
    remember();last=i
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    const alert=/^> \[!(NOTE|TIP|WARNING|CAUTION)\](.*)$/.exec(raw)
    if(alert){
      const content:string[]=[]
      i++
      while(i<lines.length&&lines[i].startsWith('>'))content.push(lines[i++].replace(/^> ?/,''))
      blocks.push({id:nextBlockId(),type:'callout',text:content.join('\n'),fence:raw})
      continue
    }

    // :::callout
    if (trimmed.startsWith(':::callout')) {
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ id: nextBlockId(), type: 'callout', fence:trimmed, text: inner.join('\n').trim() });
      continue;
    }

    if (trimmed.startsWith(':::details')) {
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({
        id: nextBlockId(),
        type: 'callout',
        text: inner.join('\n'),fence:trimmed,
      });
      continue;
    }

    // Code fence
    if (trimmed.startsWith('```')) {
      const inner: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        inner.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({id:nextBlockId(),type:'code',text:inner.join('\n'),fence:trimmed});
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
      const headers = raw
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cols = lines[i]
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);
        while (cols.length < headers.length) cols.push('');
        rows.push(cols.slice(0, headers.length));
        i++;
      }
      blocks.push({
        id: nextBlockId(),
        type: 'table',
        text: '',
        tableData: { headers, rows },
      });
      continue;
    }

    // Image / diagram
    if (trimmed.startsWith('![')) {
      blocks.push({ id: nextBlockId(), type: 'diagram', text: raw });
      i++;
      continue;
    }

    // Divider
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ id: nextBlockId(), type: 'divider', text: '' });
      i++;
      continue;
    }

    const deep=/^(#{4,6})\s+(.*)$/.exec(raw)
    if(deep){blocks.push({id:nextBlockId(),type:'h3',text:deep[2],depth:deep[1].length});i++;continue}
    if (raw.startsWith('# ')) {
      blocks.push({ id: nextBlockId(), type: 'h1', text: raw.slice(2) });
      i++;
      continue;
    }
    if (raw.startsWith('## ')) {
      blocks.push({ id: nextBlockId(), type: 'h2', text: raw.slice(3) });
      i++;
      continue;
    }
    if (raw.startsWith('### ')) {
      blocks.push({ id: nextBlockId(), type: 'h3', text: raw.slice(4) });
      i++;
      continue;
    }

    // Todo checkbox
    const todoMatch = trimmed.match(/^-\s+\[([ xX])\]\s*(.*)$/);
    if (todoMatch) {
      blocks.push({
        id: nextBlockId(),
        type: 'todo',
        checked: todoMatch[1].toLowerCase() === 'x',
        text: todoMatch[2],
      });
      i++;
      continue;
    }

    // Bullet list
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      blocks.push({ id: nextBlockId(), type: 'bullet', text: trimmed.slice(2) });
      i++;
      continue;
    }

    // Ordered list
    const ordMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (ordMatch) {
      blocks.push({ id: nextBlockId(), type: 'ordered', text: ordMatch[1] });
      i++;
      continue;
    }

    // Quote
    if (raw.startsWith('> ')) {
      blocks.push({ id: nextBlockId(), type: 'quote', text: raw.slice(2) });
      i++;
      continue;
    }

    // Default paragraph
    blocks.push({ id: nextBlockId(), type: 'paragraph', text: raw });
    i++;
  }

  remember()
  if (blocks.length === 0) {
    blocks.push({ id: nextBlockId(), type: 'paragraph', text: '' });
  }
  return blocks;
}

export function serializeBlocksToMarkdown(blocks: DocBlock[]): string {
  let orderedIdx = 0;
  return blocks
    .map((b,i) => {
      if (b.type !== 'ordered') orderedIdx = 0;
      const original=b.original
      const sep=original?.separator || (i<blocks.length-1?'\n\n':'')
      if(original?.signature===signature(b)){
        if(b.type==='ordered')orderedIdx++
        return original.leading+original.raw+sep
      }
      const content=()=>{
      switch (b.type) {
        case 'h1':
          return `# ${b.text}`;
        case 'h2':
          return `## ${b.text}`;
        case 'h3':
          return '#'.repeat(b.depth??3)+' '+b.text;
        case 'bullet':
          return `- ${b.text}`;
        case 'ordered': {
          orderedIdx += 1;
          return `${orderedIdx}. ${b.text}`;
        }
        case 'todo':
          return `- [${b.checked ? 'x' : ' '}] ${b.text}`;
        case 'quote':
          return `> ${b.text}`;
        case 'callout':
          return (b.fence?.startsWith(':::details')?b.fence:':::callout')+'\n'+b.text+'\n:::';
        case 'code':
          return (b.fence?.startsWith('\x60\x60\x60')?b.fence:'\x60\x60\x60')+'\n'+b.text+'\n\x60\x60\x60';
        case 'divider':
          return '---';
        case 'diagram':
          return b.text;
        case 'table': {
          if (!b.tableData) return '';
          const headerLine = `| ${b.tableData.headers.join(' | ')} |`;
          const sepLine = `| ${b.tableData.headers.map(() => '---').join(' | ')} |`;
          const rowLines = b.tableData.rows.map((r) => `| ${r.join(' | ')} |`);
          return [headerLine, sepLine, ...rowLines].join('\n');
        }
        default:
          return b.text;
      }
      }
      return (original?.leading??'')+content()+sep
    }).join('');
}

