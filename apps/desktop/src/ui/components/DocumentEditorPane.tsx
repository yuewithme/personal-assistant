import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BlockNoteSchema, createCodeBlockSpec, createHeadingBlockSpec, defaultBlockSpecs } from '@blocknote/core'
import { zh } from '@blocknote/core/locales'
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu, SideMenuExtension } from '@blocknote/core/extensions'
import { codeBlockOptions, syntaxHighlighter } from '@blocknote/code-block'
import {
  BasicTextStyleButton, BlockColorsItem, BlockTypeSelect, ColorStyleButton, CreateLinkButton,
  createReactBlockSpec, DragHandleMenu, FormattingToolbar, FormattingToolbarController,
  getDefaultReactSlashMenuItems, RemoveBlockItem, SideMenu, SideMenuController, SuggestionMenuController,
  TableColumnHeaderItem, TableRowHeaderItem, useComponentsContext, useCreateBlockNote, useExtensionState,
} from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/mantine/style.css'
import { CodeXml, FileText, FolderKanban, Lightbulb, Pin, PinOff, Radio } from 'lucide-react'
import { useAssistant } from '../context/AssistantContext'
import type { WorkspaceFile } from '../types/assistant'
import { parseMarkdownToBlocks } from '../services/markdown'
import './canvas.css'
import './document.css'

const tones=['NOTE','WARNING','TIP','CAUTION']
const icons=['💡','📌','✅','⚠️','💬','⭐']
const callout=createReactBlockSpec({
  type:'callout',content:'inline',
  propSchema:{tone:{default:'NOTE'},icon:{default:'💡'},details:{default:''},
    backgroundColor:{default:'default'},textColor:{default:'default'}},
},{
  render({block,editor,contentRef}){
    const {tone,icon,details}=block.props
    return <div className="callout" data-tone={tone}>
      <button contentEditable={false} title="切换图标" onClick={()=>editor.updateBlock(block,{props:{icon:icons[(icons.indexOf(icon)+1)%icons.length]}})}>{icon}</button>
      <div className="callout-text">{details&&<strong contentEditable={false}>{details}</strong>}<div ref={contentRef}/></div>
      <div className="tones" contentEditable={false}>{tones.map((color,i)=><button key={color} data-tone={color}
        title={['浅蓝','浅黄','浅绿','浅红'][i]} onClick={()=>editor.updateBlock(block,{props:{tone:color}})}/>)}</div>
    </div>
  }
})
const schema=BlockNoteSchema.create({blockSpecs:{...defaultBlockSpecs,callout:callout(),
  heading:createHeadingBlockSpec({levels:[1,2,3,4,5,6]}),codeBlock:createCodeBlockSpec({...codeBlockOptions,defaultLanguage:'text'})}})
type Editor=typeof schema.BlockNoteEditor
type Block=typeof schema.Block
type PartialBlock=typeof schema.PartialBlock

function BlockMenu({editor}:{editor:Editor}){
  const UI=useComponentsContext()!
  const block=useExtensionState(SideMenuExtension,{editor,selector:s=>s?.block})
  if(!block)return null
  const convert=(title:string,data:PartialBlock)=><UI.Generic.Menu.Item className="bn-menu-item" onClick={()=>editor.updateBlock(block.id,data)}>{title}</UI.Generic.Menu.Item>
  function duplicate({id,children,...b}:Block):PartialBlock{
    return {...b,children:children.map(duplicate)}
  }
  return <DragHandleMenu>
    {Array.isArray(block.content)&&<>
      {convert('正文',{type:'paragraph'})}
      {convert('一级标题',{type:'heading',props:{level:1}})}
      {convert('二级标题',{type:'heading',props:{level:2}})}
      {convert('三级标题',{type:'heading',props:{level:3}})}
      {convert('无序列表',{type:'bulletListItem'})}
      {convert('有序列表',{type:'numberedListItem'})}
      {convert('待办清单',{type:'checkListItem'})}
      {convert('高亮块',{type:'callout'})}
    </>}
    <BlockColorsItem>文字与背景色</BlockColorsItem>
    <TableRowHeaderItem>标题行</TableRowHeaderItem><TableColumnHeaderItem>标题列</TableColumnHeaderItem>
    <UI.Generic.Menu.Item className="bn-menu-item" onClick={()=>editor.insertBlocks([duplicate(editor.getBlock(block.id)!)],block.id,'after')}>复制块</UI.Generic.Menu.Item>
    <RemoveBlockItem>删除</RemoveBlockItem>
  </DragHandleMenu>
}

function loadBlocks(editor:Editor,file:WorkspaceFile) {
  if(file.rich)return {blocks:file.rich.blocks as PartialBlock[],parts:file.rich.parts}
  const blocks:PartialBlock[]=[], parts:string[]=[]
  for(const b of parseMarkdownToBlocks(file.markdownContent??'')){
    const raw=b.original?.raw??''
    const source=(b.original?.leading??'')+raw+(b.original?.separator??'')
    let block:PartialBlock|undefined
    if(b.type==='callout'){
      const alert=/^> \[!(\w+)\]\s*(.*)/.exec(b.fence??'')
      block={type:'callout',content:b.text,props:{tone:alert?.[1]||'NOTE',icon:alert?.[2]||'💡',
        details:b.fence?.startsWith(':::details')?b.fence.slice(10).trim()||'详情':''}}
    }else if(b.type==='code')block={type:'codeBlock',content:b.text,props:{language:b.fence?.slice(3).trim()||'text'}}
    else if(b.type==='diagram'){
      const img=/^!\[([^\]]*)\]\((.+)\)$/.exec(raw)
      if(img)block={type:'image',props:{url:img[2],name:img[1]}}
    }
    if(!block){
      const parsed=editor.tryParseMarkdownToBlocks(raw)
      block=parsed.length===1?parsed[0]:{type:'paragraph',content:raw}
    }
    blocks.push(block)
    parts.push(source)
  }
  return {blocks,parts}
}
function markdown(editor:Editor,b:Block):string {
  if(b.type==='callout'){
    const {details,icon,tone}=b.props
    const text=b.content.every(t=>t.type==='text'&&!Object.keys(t.styles).length)
      ?b.content.map(t=>t.type==='text'?t.text:'').join('')
      :editor.blocksToMarkdownLossy([{type:'paragraph',content:b.content}]).trimEnd()
    return details?':::details '+details+'\n'+text+'\n:::':'> [!'+tone+'] '+icon+'\n> '+text.replaceAll('\n','\n> ')
  }
  if(b.type==='image')return '!['+(b.props.caption||b.props.name).replaceAll(']','\\]')+']('+b.props.url+')'
  if(b.type==='codeBlock'){
    const text=b.content.map(t=>t.text).join('')
    const fence=String.fromCharCode(96).repeat(text.includes('\x60\x60\x60')?4:3)
    return fence+b.props.language+'\n'+text+'\n'+fence
  }
  return editor.blocksToMarkdownLossy([b]).trimEnd()
}
function localImage(url:string,file:WorkspaceFile){
  const value=url.replace(/^\.?\/?assets\//,'/assets/')
  const target=new URL(value,'vault-media://local/'+(file.path??'docs/index.md'))
  if(target.protocol!=='vault-media:'||target.host!=='local'||!target.pathname.startsWith('/assets/'))return ''
  return window.assistant.web ? new URL('./media'+target.pathname,location.href).href : target.href
}

type Heading={id:string,depth:number,title:string}
function RichDoc({file}:{file:WorkspaceFile}){
  const {state,navigate,saveDocumentMarkdown,createAnchoredTodoFromDoc}=useAssistant()
  const scroll=useRef<HTMLDivElement>(null)
  const [headings,outline]=useState<Heading[]>([])
  const [current,activate]=useState('')
  const [pinned,pin]=useState(false)
  const originals=useRef(new Map<string,{signature:string,source:string}>())
  const input=useRef(file.markdownContent)
  const loading=useRef(false)
  const editor=useCreateBlockNote({schema,dictionary:zh,extensions:[syntaxHighlighter],
    links:{
      isValidLink:(href:string)=>href.startsWith('assistant://')||/^(?:https?:|mailto:|#|\.{0,2}\/)/i.test(href),
      onClick:(event:MouseEvent)=>{
        event.preventDefault()
        const link=(event.target as Element).closest('a')?.getAttribute('href')
        const m=/^assistant:\/\/(file|project|record)\/(.+)$/.exec(link??'')
        if(!m)return
        const id=decodeURIComponent(m[2])
        if(m[1]==='record')navigate({type:'stream'},id)
        else navigate(m[1]==='project'?{type:'project',projectId:id}:{type:'file',fileId:id})
      },
    },
    resolveFileUrl:async(url:string)=>localImage(url,file),
    uploadFile:async(image:File)=>{
      const result=await window.assistant.attach(image.name||'截图.png',new Uint8Array(await image.arrayBuffer()),file.projectId,file.path)
      return '../'.repeat((file.path??'docs/').split('/').length-1)+result.path
    },
  })
  const titles=()=>outline(editor.document.flatMap(b=>b.type==='heading'&&b.props.level<=3?
    [{id:b.id,depth:b.props.level,title:b.content.map(t=>t.type==='text'?t.text:t.content.map(x=>x.text).join('')).join('')}]:[]))
  function load(){
    loading.current=true
    const {blocks,parts}=loadBlocks(editor,file)
    editor.replaceBlocks(editor.document,blocks)
    originals.current.clear()
    editor.document.forEach((b,i)=>originals.current.set(b.id,{signature:JSON.stringify(b),source:parts[i]??''}))
    titles()
    loading.current=false
  }
  useLayoutEffect(()=>{load()},[editor])
  useLayoutEffect(()=>{
    if(input.current===file.markdownContent)return
    input.current=file.markdownContent
    load()
  },[file.markdownContent])
  function change(){
    if(loading.current)return
    const blocks=editor.document
    const parts=blocks.map((b,i)=>{
      const old=originals.current.get(b.id)
      const eol=input.current?.includes('\r\n')?'\r\n':'\n'
      const sep=old?.source.match(/(?:\r?\n)+$/)?.[0]
      const raw=old?.signature===JSON.stringify(b)?old.source:markdown(editor,b).replace(/\r?\n/g,eol)+(sep??'')
      return i===blocks.length-1||raw.endsWith('\n')?raw:raw+eol+eol
    })
    titles()
    if(parts.join('')===input.current&&blocks.every(b=>originals.current.get(b.id)?.signature===JSON.stringify(b)))return
    originals.current.clear()
    blocks.forEach((b,i)=>originals.current.set(b.id,{signature:JSON.stringify(b),source:parts[i]}))
    input.current=parts.join('')
    saveDocumentMarkdown(file.id,input.current,{blocks,parts})
  }
  const element=(id:string)=>scroll.current?.querySelector<HTMLElement>('[data-id="'+CSS.escape(id)+'"]')
  function track(){
    const top=scroll.current!.getBoundingClientRect().top+80
    activate([...headings].reverse().find(h=>(element(h.id)?.getBoundingClientRect().top??Infinity)<=top)?.id??headings[0]?.id??'')
  }
  useEffect(track,[headings])
  const links=async(q:string)=>filterSuggestionItems([
    ...state.files.filter(f=>f.id!==file.id).map(f=>({title:f.name,group:'本地文档',icon:<FileText size={16}/>,target:'file/'+encodeURIComponent(f.id)})),
    ...state.projects.map(p=>({title:p.name,group:'项目',icon:<FolderKanban size={16}/>,target:'project/'+encodeURIComponent(p.id)}))
  ].map(item=>({...item,onItemClick:()=>editor.insertInlineContent([{type:'link',href:'assistant://'+item.target,content:item.title},' '])})),q)
  return <div className={'doc-stage'+(pinned?' pinned':'')}>
    <div className="doc-scroll" ref={scroll} onScroll={track}>
      <BlockNoteView theme="light" editor={editor} onChange={change} slashMenu={false} sideMenu={false} formattingToolbar={false}>
        <SideMenuController sideMenu={()=> <SideMenu dragHandleMenu={()=> <BlockMenu editor={editor}/>}/>}/>
        <SuggestionMenuController triggerCharacter="/" getItems={async q=>filterSuggestionItems([
          ...getDefaultReactSlashMenuItems(editor).filter(i=>!['video','audio','file','emoji'].includes(Reflect.get(i,'key'))),
          {title:'高亮块',group:'提示',aliases:['callout','gaoliang'],icon:<Lightbulb size={18}/>,onItemClick:()=>insertOrUpdateBlockForSlashMenu(editor,{type:'callout'})}
        ],q)}/>
        <SuggestionMenuController triggerCharacter="[[" getItems={links}/>
        <FormattingToolbarController formattingToolbar={()=> <FormattingToolbar>
          <BlockTypeSelect/>{(['bold','italic','underline','strike'] as const).map(s=><BasicTextStyleButton key={s} basicTextStyle={s}/>)}
          <ColorStyleButton/><CreateLinkButton/>
          <button className="doc-action" onMouseDown={e=>e.preventDefault()} onClick={()=>{
            const text=editor.getSelectedText().trim()
            if(text)createAnchoredTodoFromDoc(file.id,text)
          }}>🔔 划词建待办</button>
        </FormattingToolbar>}/>
      </BlockNoteView>
    </div>
    {!!headings.length&&<aside className="doc-outline">
      <button title={pinned?'取消钉住':'钉住目录'} onClick={()=>pin(!pinned)}>目录 {pinned?<PinOff size={15}/>:<Pin size={15}/>}</button>
      {headings.map(h=><button key={h.id} data-active={current===h.id} onClick={()=>element(h.id)?.scrollIntoView({behavior:'smooth'})}>
        <i style={{width:29-5*h.depth}}/><span style={{paddingLeft:(h.depth-1)*14}}>{h.title||'未命名标题'}</span>
      </button>)}
    </aside>}
  </div>
}

export function DocumentEditorPane({file}:{file:WorkspaceFile}){
  const {state,navigate,saveDocumentMarkdown,setDocumentVersion}=useAssistant()
  const [source,toggle]=useState(false)
  const conflict=file.externalDiskContent!==undefined
  const records=state.streamItems.filter(s=>file.linkedStreamIds?.includes(s.id))
  const backlinks=state.files.filter(f=>f.markdownContent?.includes('assistant://file/'+encodeURIComponent(file.id)))
  return <article className="suite doc">
    <header><span>{file.name}</span><button onClick={()=>toggle(!source)}><CodeXml size={16}/>{source?'返回文档':'查看 Markdown 源码'}</button></header>
    {conflict?<div className="doc-conflict">
      <section><button onClick={()=>setDocumentVersion(file.id,false)}>保留本地草稿</button><pre>{file.markdownContent}</pre></section>
      <section><button onClick={()=>setDocumentVersion(file.id,true)}>采用磁盘版本</button><pre>{file.externalDiskContent}</pre></section>
    </div>:source?<textarea className="doc-source" spellCheck={false} value={file.markdownContent??''} onChange={e=>saveDocumentMarkdown(file.id,e.target.value)}/>:<RichDoc file={file}/>}
    {(records.length>0||backlinks.length>0)&&<footer>
      {records.map(r=><button key={r.id} onClick={()=>navigate({type:'stream'},r.id)}><Radio size={14}/>{r.sourceLabel} · {(r.spokenNote||r.ocrText||r.dateStr).slice(0,24)}</button>)}
      {backlinks.map(f=><button key={f.id} onClick={()=>navigate({type:'file',fileId:f.id})}><FileText size={14}/>{f.name}</button>)}
    </footer>}
  </article>
}
