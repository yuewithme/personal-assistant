import { useEffect, useState, type ReactNode } from 'react'
import { ArrowUp, X } from 'lucide-react'
import { mask, type Bridge, type Capture, type Overview, type Target } from '../shared'

export const api = window.assistant
export type Page = Target | { kind: 'today' | 'records' | 'health' | 'favorites' | 'recent', id?: string, name: string }
export type View = { data: Overview, reveal: boolean, go: (p: Page) => void, derive: (item: Partial<Capture>) => void }
export const today: Page = { kind: 'today', name: '今天' }
export const timeline: Page = { kind: 'records', name: '记录流' }
export const health: Page = { kind: 'health', name: '设备与体检' }
export const dateKey = (t: number) => new Date(t).toLocaleDateString('sv-SE')
export const clock = (t: number | null) => t == null ? '待安排' : new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const stamp = (t: number | null) => t == null ? '未排程' : new Date(t).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }) + ' ' + clock(t)
export { mask } from '../shared'
export const media = (path: string) => 'vault-media://local/' + path.split('/').map(encodeURIComponent).join('/')
export function Dialog({ children, close }: { children: ReactNode, close(): void }) {
  return <div className="shade" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <div role="dialog" aria-modal className="modal"><button className="close icon" onClick={close} title="关闭"><X/></button>{children}</div>
  </div>
}

export function Composer({ seed = {}, saved }: { seed?: Partial<Capture>, saved: () => void }) {
  const [text, set] = useState(seed.text ?? '')
  const [result, show] = useState<Awaited<ReturnType<Bridge['preview']>>>()
  const [busy, working] = useState(false)
  useEffect(() => {
    let active = true
    if (!text) { show(undefined); return }
    const timer = setTimeout(() => { void api.preview(text).then(value => { if (active) show(value) }).catch(() => show(undefined)) }, 80)
    return () => { active = false; clearTimeout(timer) }
  }, [text])
  return <form className="composer" onSubmit={async e => {
    e.preventDefault()
    if (busy || !text.trim()) return
    working(true)
    try {
      await api.capture({ ...seed, mode: 'reminder', text })
      set('')
      saved()
    } finally { working(false) }
  }}>
    <div><input autoFocus={!!seed.text} value={text} onChange={e => set(e.target.value)} maxLength={10000}
      placeholder="添加待办，比如「明天下午三点开会」" aria-label="添加待办"/>
      <button disabled={!text.trim() || busy || result?.needsClarification} title="添加待办"><ArrowUp/></button></div>
    {result && text && <small>{result.needsClarification ? '还需要具体钟点，例如八点半' : mask(result.message)}</small>}
  </form>
}
