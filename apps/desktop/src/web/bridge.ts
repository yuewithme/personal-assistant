import type { Bridge, Notice } from '../shared'
import { webActions } from './wire'

const tab = crypto.randomUUID()
const listeners = new Set<(notice:Notice)=>void>()
const stream = new EventSource('./events')
let connected = false
function refresh() { for (const notify of listeners) notify({ type:'changed' }) }
stream.onmessage = event => { if (event.data !== tab) refresh() }
stream.onopen = () => { if (connected) refresh(); connected = true }

function base64(bytes: Uint8Array) {
  const chunks = []
  for (let i=0;i<bytes.length;i+=32768) chunks.push(String.fromCharCode(...bytes.subarray(i,i+32768)))
  return btoa(chunks.join(''))
}

async function request(action: string, args: unknown[]) {
  if (args[1] instanceof Uint8Array) {
    if (args[1].length > 35*1024*1024) throw new Error('网页端单个文件最大 35 MB')
    args[1] = base64(args[1])
  }
  const response = await fetch('./api/'+action, {
    credentials: 'omit',
    method:'POST', headers:{'Content-Type':'application/json','X-Workbench-Tab':tab}, body: JSON.stringify(args),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '暂时无法保存，请重试')
  if (action === 'copyBaseline') return navigator.clipboard.writeText(result.value)
  return result.value
}

window.assistant = Object.assign(
  Object.fromEntries(webActions.map(key => [key, (...args:unknown[]) => request(key,args)])),
  { web: true, onNotice: (fn:(n:Notice)=>void) => { listeners.add(fn); return ()=>listeners.delete(fn) }, quick: (mode:string) => {
    window.dispatchEvent(new CustomEvent('assistant-quick',{ detail: mode }))
    return Promise.resolve()
  } }
) as unknown as Bridge
