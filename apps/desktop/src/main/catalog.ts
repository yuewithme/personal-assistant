import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { atomic, Documents, hash, localPath } from './files'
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
function csv(file: WorkspaceFile) {
  const sheet = file.sheets?.[0]
  const fields = ['title','vendorOrPlace','status','amount','keyDate','linkedReminderTitle','linkedDocTitle','evidenceNote','notes'] as const
  const rows = sheet ? sheet.rows.map(r=>sheet.columns.map(k=>r.formulas?.[k] ?? r.cells[k] ?? '')) :
    [['名称','商家或地点','状态','金额','日期','提醒','文档','证据','备注'], ...(file.bitableRows??[]).map(r=>fields.map(k=>r[k]??''))]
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
      const data = kind==='md'?{markdownContent:loaded.body}:JSON.parse(loaded.body)
      files.push({...data, name, id:e.id, path, kind, version:loaded.version, folderId,
        folderName:dir==='docs'?'资料根目录':dir.slice(5),projectId:e.projectId,starred:!!e.starred, updatedAt:st.mtime.toLocaleString('zh-CN')})
    }
    return {folders,files}
  }
  private free(path:string, folder=false) {
    if (existsSync(this.absolute(path)) || (!folder && csvPath(path)!==path && existsSync(this.absolute(csvPath(path))))) {
      throw new Error('同名文件或目录已存在')
    }
  }
  save(f:WorkspaceFile) {
    const old=[...this.entries.values()].find(e=>e.id===f.id)
    if(!old && f.version) throw new Error("磁盘文件已移走，草稿仍保留在本机窗口")
    const extension=Object.hasOwn(ext,f.kind)?ext[f.kind]:null
    if (!extension || old?.folder) throw new Error('文件类型无效')
    const path=old?.path ?? this.folder(f.folderId)+'/'+nameOf(f.name).replace(/\.(?:md|xlsx|sheet\.json|bitable\.json)$/i,'')+extension
    const full=this.absolute(path)
    if (!old) this.free(path)
    else if (!path.toLowerCase().endsWith(extension) || f.version!==hash(readFileSync(full,'utf8'))) throw new Error('磁盘文件已修改，请先对照版本')
    const prior=old&&f.kind!=='md'?JSON.parse(readFileSync(full,'utf8')):{}
    const body=f.kind==='md'?f.markdownContent??'':JSON.stringify(f.kind==='xlsx'?{...prior,sheets:f.sheets}:{...prior,bitableRows:f.bitableRows},null,2)
    if (!old || hash(body)!==f.version) {
      atomic(full,body)
      if (f.kind==='md') this.docs.refresh(path)
      else atomic(this.absolute(csvPath(path)),csv(f))
      this.cache.delete(path)
    }
    this.entries.set(path,{id:f.id,path,folder:false,starred:f.starred,projectId:f.projectId})
    this.persist()
    return hash(body)
  }
  expand(folder:WorkspaceFolder) {
    if (folder.id==='root') {this.expanded=folder.expanded;return}
    this.entry(folder.id).expanded=folder.expanded
    this.persist()
  }
  private move(from:string,to:string, selected:Entry[], trash?:string, restoring=false) {
    const table=!selected[0].folder && csvPath(from)!==from
    const pairs = [[from,to],...(table?[[csvPath(from),csvPath(to)]]:[])]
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
          else if(existsSync(this.absolute(csvPath(e.path))))atomic(this.absolute(csvPath(path)),readFileSync(this.absolute(csvPath(e.path))))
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
      else atomic(this.absolute(csvPath(dest)),csv(f))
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
