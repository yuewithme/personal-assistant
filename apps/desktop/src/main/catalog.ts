import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { atomic, Documents, hash, localPath } from './files'
import { cellValue, upgradeBase, type Base } from '../bitable'
import { fromExcel, sheetRows, toExcel, upgradeWorkbook } from './excel'
import type { FileCommand } from '../shared'
import type { WorkspaceFile, WorkspaceFolder } from '../ui/types/assistant'

type Meta = { id: string, projectId?: string, starred?: boolean, expanded?: boolean }
type Entry = Meta & { path: string, folder: boolean }
const ext = { md:'.md', xlsx:'.sheet.json', bitable:'.bitable.json' }
const suffix = /\.(?:md|sheet\.json|bitable\.json)$/i
const csvPath = (path:string) => path.replace(/\.(?:sheet|bitable)\.json$/i,'.csv')
const under = (path:string, dir:string) => path === dir || path.startsWith(dir+'/')
const nameOf = (name:string) => {
  if (!name?.trim() || name.includes('/')) throw new Error('请填写有效名称')
  return name.trim()
}
const excelPath=(path:string)=>path.replace(/\.sheet\.json$/i,'.xlsx')
const blocksPath=(path:string)=>posix.dirname(path)+'/.'+posix.basename(path)+'.blocks.json'
const companions=(path:string)=>/\.md$/i.test(path)?[blocksPath(path)]:[csvPath(path),excelPath(path)].filter(p=>p!==path)
function csv(file: Pick<WorkspaceFile,'workbook'|'base'>) {
  const rows=file.workbook?sheetRows(file.workbook):[file.base!.fields.map(f=>f.name),
    ...file.base!.records.map(row=>file.base!.fields.map(f=>cellValue(f,row,file.base!.fields)))]
  return '\ufeff'+rows.map(row=>row.map(c=>'"'+String(c).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
}

export class Catalog {
  private readonly index: string
  private readonly entries = new Map<string,Entry>()
  private expanded=true
  private readonly cache = new Map<string,{ stamp:string, body:string, version:string }>()
  constructor(private root:string, private docs:Documents, private relink:(from:string,to:string)=>void) {
    this.index = join(root,'memory/catalog.json')
    if (existsSync(this.index)) for (const e of JSON.parse(readFileSync(this.index,'utf8')) as Entry[]) this.entries.set(e.path,e)
    this.scan()
  }
  private persist() { atomic(this.index,JSON.stringify([...this.entries.values()],null,2)) }
  private absolute(path:string) { return localPath(this.root,'docs',path) }
  entry(id:string) {
    const found = [...this.entries.values()].find(e=>e.id===id)
    if (!found) throw new Error('文件或目录不存在')
    return found
  }
  private folder(id?:string) {
    if (!id || id==='root') return 'docs'
    const e = this.entry(id)
    if (!e.folder) throw new Error('请选择文件夹')
    return e.path
  }
  scan() {
    const present = new Set<string>()
    let dirty = false
    const walk = (dir:string) => {
      for (const child of readdirSync(join(this.root,dir),{withFileTypes:true})) {
        if (child.isSymbolicLink() || !(child.isDirectory() || child.isFile() && suffix.test(child.name))) continue
        const path = dir+'/'+child.name
        this.absolute(path)
        present.add(path)
        if (!this.entries.has(path)) {
          this.entries.set(path,{path,id:randomUUID(),folder:child.isDirectory(),expanded:true})
          dirty=true
        }
        if (child.isDirectory()) walk(path)
      }
    }
    this.absolute('docs/index.md')
    walk('docs')
    for (const [path,e] of this.entries) if (!present.has(path)) {
      this.entries.delete(path)
      this.cache.delete(path)
      if (!e.folder && /\.md$/i.test(path)) this.docs.refresh(path)
      dirty=true
    }
    if (dirty) this.persist()
  }
  *tableText() {
    for(const [path,doc] of this.cache) if(!/\.md$/i.test(path)) yield [path,doc.body]
  }
  read() {
    this.scan()
    const folders:WorkspaceFolder[]=[{id:'root',name:'资料根目录',expanded:this.expanded}]
    const files:WorkspaceFile[]=[]
    for (const e of this.entries.values()) {
      const path = e.path, dir = posix.dirname(path), name=posix.basename(path)
      const folderId = this.entries.get(dir)?.id ?? 'root'
      if (e.folder) { folders.push({id:e.id,name,expanded:e.expanded??true,parentId:folderId}); continue }
      const full = this.absolute(path), st = statSync(full)
      const stamp = st.mtimeMs+':'+st.size
      let loaded = this.cache.get(path)
      if (!loaded || loaded.stamp!==stamp) {
        const body = readFileSync(full,'utf8')
        loaded={stamp,body,version:hash(body)}
        this.cache.set(path,loaded)
        if (/\.md$/i.test(path)) this.docs.refresh(path)
      }
      const kind = /\.md$/i.test(path)?'md':/\.sheet\.json$/i.test(path)?'xlsx':'bitable'
      const raw=kind==='md'?null:JSON.parse(loaded.body)
      const data:Partial<WorkspaceFile> = kind==='md'?{markdownContent:loaded.body}:kind==='xlsx'?
        Array.isArray(raw.sheets)?{sheets:raw.sheets,workbook:upgradeWorkbook(name,raw.sheets)}:{workbook:raw}:
        raw.bitableRows?{bitableRows:raw.bitableRows,base:upgradeBase(raw.bitableRows)}:{base:raw}
      if(kind==='md'&&existsSync(this.absolute(blocksPath(path)))){
        try {
          const {version,rich}=JSON.parse(readFileSync(this.absolute(blocksPath(path)),'utf8'))
          if(version===loaded.version&&rich.blocks.length===rich.parts.length&&rich.parts.join('')===loaded.body)data.rich=rich
        } catch { /* The Markdown file is authoritative. */ }
      }
      files.push({...data, name, id:e.id, path, kind, version:loaded.version, folderId,
        folderName:dir==='docs'?'资料根目录':dir.slice(5),projectId:e.projectId,starred:!!e.starred, updatedAt:st.mtime.toLocaleString('zh-CN')})
    }
    return {folders,files}
  }
  async importExcel(name:string, data:Uint8Array, folderId='root',projectId?:string) {
    if(!/\.xlsx$/i.test(name)||!(data instanceof Uint8Array))throw new Error('请选择本地 .xlsx 工作簿')
    const workbook=await fromExcel(name,data)
    const f:WorkspaceFile={name,id:randomUUID(),folderId,folderName:'',kind:'xlsx',starred:false,updatedAt:'',workbook,projectId}
    const stem=nameOf(name).slice(0,-5)
    for(let i=1;;i++){
      const path=this.folder(folderId)+'/'+f.name.slice(0,-5)+ext.xlsx
      if([path,...companions(path)].every(p=>!existsSync(this.absolute(p))))break
      f.name=stem+' ('+i+').xlsx'
    }
    this.save(f,Buffer.from(data))
    return f.id
  }
  async upgrade(demo?:Record<string,string>) {
    const discover=async(dir:string)=>{
      for(const child of readdirSync(join(this.root,dir),{withFileTypes:true})){
        if(child.isSymbolicLink())continue
        const path=dir+'/'+child.name
        if(child.isDirectory()){await discover(path);continue}
        if(!child.isFile()||!(/\.xlsx$/i.test(path))||child.name.startsWith('~$'))continue
        const target=path.slice(0,-5)+ext.xlsx
        if(existsSync(this.absolute(target))||existsSync(this.absolute(csvPath(target))))continue
        const data=readFileSync(this.absolute(path))
        const workbook=await fromExcel(child.name,data).catch(()=>null)
        if(!workbook)continue
        atomic(this.absolute(target),JSON.stringify(workbook,null,2))
        atomic(this.absolute(csvPath(target)),csv({workbook}))
      }
    }
    await discover('docs')
    for(const f of this.read().files){
      if(!f.sheets&&!f.bitableRows)continue
      const old=f.version
      const version=this.save(f,await this.prepare(f))
      if(demo&&demo[f.id]===old)demo[f.id]=version
    }
  }
  async prepare(f:WorkspaceFile){
    if(f.kind!=='xlsx')return
    f.workbook??=upgradeWorkbook(f.name,f.sheets)
    return toExcel(f.workbook)
  }
  private free(path:string, folder=false) {
    if (existsSync(this.absolute(path)) || (!folder && companions(path).some(p=>existsSync(this.absolute(p))))) {
      throw new Error('同名文件或目录已存在')
    }
  }
  save(f:WorkspaceFile,excel?:Buffer,link?:(before:Base,after:Base)=>()=>void) {
    const old=[...this.entries.values()].find(e=>e.id===f.id)
    if(!old && f.version) throw new Error("磁盘文件已移走，草稿仍保留在本机窗口")
    const extension=Object.hasOwn(ext,f.kind)?ext[f.kind]:null
    if (!extension || old?.folder) throw new Error('文件类型无效')
    const path=old?.path ?? this.folder(f.folderId)+'/'+nameOf(f.name).replace(/\.(?:md|xlsx|sheet\.json|bitable\.json)$/i,'')+extension
    const full=this.absolute(path)
    if (!old) this.free(path)
    else if (!path.toLowerCase().endsWith(extension) || f.version!==hash(readFileSync(full,'utf8'))) throw new Error('磁盘文件已修改，请先对照版本')
    if(f.kind==='bitable')f.base??=upgradeBase(f.bitableRows)
    const body=f.kind==='md'?f.markdownContent??'':JSON.stringify(f.kind==='xlsx'?f.workbook:f.base,null,2)
    if (!old || hash(body)!==f.version) {
      const before=old&&f.kind==='bitable'?JSON.parse(readFileSync(full,'utf8')):null
      const update=before?.records&&link?.(before,f.base!)
      if(f.kind==='xlsx'){
        if(!excel)throw new Error('工作簿未生成')
        atomic(this.absolute(excelPath(path)),excel)
      }
      if(f.kind!=='md')atomic(this.absolute(csvPath(path)),csv(f))
      atomic(full,body)
      if (f.kind==='md') this.docs.refresh(path)
      if(update)update()
      this.cache.delete(path)
    }
    if(f.kind==='md'&&f.rich)atomic(this.absolute(blocksPath(path)),JSON.stringify({version:hash(body),rich:f.rich}))
    this.entries.set(path,{id:f.id,path,folder:false,starred:f.starred,projectId:f.projectId})
    this.persist()
    return hash(body)
  }
  private copyCompanions(from:string,to:string){
    companions(from).forEach((path,i)=>{
      const src=this.absolute(path)
      if(existsSync(src))atomic(this.absolute(companions(to)[i]),readFileSync(src))
    })
  }
  expand(folder:WorkspaceFolder) {
    if (folder.id==='root') {this.expanded=folder.expanded;return}
    this.entry(folder.id).expanded=folder.expanded
    this.persist()
  }
  private move(from:string,to:string, selected:Entry[], trash?:string, restoring=false) {
    const pairs = [[from,to],...(!selected[0].folder?companions(from).map((p,i)=>[p,companions(to)[i]]):[])]
    const moved: string[][]=[]
    try {
      for (const [a,b] of pairs) {
        const src=restoring?localPath(this.root,'.trash',a):this.absolute(a)
        const dst=trash&&!restoring?localPath(this.root,'.trash',b):this.absolute(b)
        if (existsSync(dst)) throw new Error('目标已存在')
        if (existsSync(src)) { renameSync(src,dst); moved.push([src,dst]) }
      }
    } catch (err) { for(const [a,b] of moved.reverse()) renameSync(b,a); throw err }
    for (const e of selected) {
      const old=e.path, next=to+old.slice(from.length)
      this.entries.delete(old)
      this.cache.delete(old)
      e.path=next
      if (!trash || restoring) this.entries.set(next,e)
      if (!e.folder && /\.md$/i.test(old)) {
        if (!restoring) this.docs.refresh(old)
        if (!trash || restoring) this.docs.refresh(next)
        this.relink(old,next)
      }
    }
    this.persist()
  }
  manage(cmd:FileCommand, locate:(file:string)=>void, recycle:(undo:(dir:string)=>()=>void)=>string) {
    if (cmd.action==='folder') {
      const path=this.folder(cmd.target)+'/'+nameOf(cmd.name!)
      this.free(path,true)
      mkdirSync(this.absolute(path))
      this.scan()
      return
    }
    const entry=this.entry(cmd.id!), from=entry.path
    const selected=[entry,...[...this.entries.values()].filter(e=>e!==entry && under(e.path,from))]
    if (cmd.action==='locate') { locate(this.absolute(from)); return }
    if (cmd.action==='bind') {
      for (const e of selected) e.projectId=cmd.target
      this.persist()
      return
    }
    if (cmd.action==='trash') {
      return recycle(dir=>{
        const target=dir+'/'+posix.basename(from)
        atomic(localPath(this.root,'.trash',dir+'/items.json'),JSON.stringify(selected,null,2))
        this.move(from,target,selected,dir)
        return ()=>this.move(target,from,selected,dir,true)
      })
    }
    const extension = entry.folder?'':from.match(suffix)![0]
    if(cmd.action==='copy' && entry.folder) {
      let dest=from+' 副本', n=1
      while(existsSync(this.absolute(dest))) dest=from+' 副本 '+(++n)
      for(const e of selected.sort((a,b)=>a.path.length-b.path.length)){
        const path=dest+e.path.slice(from.length)
        if(e.folder) mkdirSync(this.absolute(path))
        else {
          atomic(this.absolute(path),readFileSync(this.absolute(e.path)))
          if(/\.md$/i.test(path))this.docs.refresh(path)
          this.copyCompanions(e.path,path)
        }
        this.entries.set(path,{...e,path,id:randomUUID(),starred:false})
      }
      this.persist()
      return
    }
    if (cmd.action==='copy' && !entry.folder) {
      const f=this.read().files.find(x=>x.id===entry.id)!
      const base=posix.basename(from,extension)
      let i=1
      do { f.name=base+' 副本'+(i>1?' '+i:'')+extension; i++ } while(existsSync(this.absolute(posix.dirname(from)+'/'+f.name)))
      const dest=posix.dirname(from)+'/'+f.name
      this.free(dest)
      atomic(this.absolute(dest),readFileSync(this.absolute(from)))
      if(f.kind==='md') this.docs.refresh(dest)
      this.copyCompanions(from,dest)
      this.entries.set(dest,{id:randomUUID(),projectId:entry.projectId,path:dest,folder:false})
      this.persist()
      return
    }
    if (cmd.action!=='move' && cmd.action!=='rename') throw new Error('无效操作')
    const to=cmd.action==='move'?this.folder(cmd.target)+'/'+posix.basename(from):
      posix.dirname(from)+'/'+(entry.folder?nameOf(cmd.name!):nameOf(cmd.name!).replace(suffix,'')+extension)
    if (from===to) return
    if (under(to,from)) throw new Error('不能移入自身')
    this.free(to,entry.folder)
    this.move(from,to,selected)
  }
}
