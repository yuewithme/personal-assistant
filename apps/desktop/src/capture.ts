import './capture.css'
import { categories, classify, type Category, type Mode, type Target } from './shared'

const api = window.assistant
const input = document.querySelector('input')!
const heading = document.querySelector('b')!
const tip = document.querySelector('span')!
const choices = document.querySelector('footer')!
const main = document.querySelector('main')!
const receipt = document.querySelector('section')!
let mode: Mode, target: Target | undefined, mustChoose = false, busy = false

function button(label: string, run: () => void) {
  const el = document.createElement('button')
  el.textContent = label
  el.onclick = run
  return el
}

api.onNotice(data => {
  if (data.type === 'open') {
    mode = data.mode
    manual=mode==='note'?'note':undefined;renderTypes()
    main.hidden = false
    receipt.hidden = true
    input.value = ''
    input.placeholder = mode === 'note' ? '记下刚才的想法…' : '明天下午三点给张师傅打电话…'
    heading.textContent = mode === 'note' ? '学习速记' : '随手交代'
    tip.textContent = '回车保存'
    target = data.recent.length === 1 ? data.recent[0] : undefined
    mustChoose = data.recent.length > 1
    const render = () => {
      const label = document.createElement('small')
      label.textContent = mustChoose ? '请选归属' : '归属'
      choices.replaceChildren(label)
      for (const item of [...data.recent, undefined]) {
        const el = button(item?.name ?? '不关联', () => {
          target = item
          mustChoose = false
          render()
          input.focus()
        })
        el.classList.toggle('active', !mustChoose && target === item)
        choices.append(el)
      }
    }
    render()
    input.focus()
  }
  if (data.type === 'receipt') {
    main.hidden = true
    receipt.hidden = false
    const label = document.createElement('strong')
    label.textContent = '已归入「' + data.target.name + '」'
    const select = document.createElement('select')
    select.add(new Option('改归属', ''))
    data.all.forEach((t, i) => select.add(new Option(t.name, String(i))))
    select.onchange = () => { if (select.value) void api.reassign(data.recordId, data.all[Number(select.value)]) }
    receipt.replaceChildren(label, button('撤销归属', () => void api.reassign(data.recordId)), select)
  }
})
const types=document.createElement('nav')
main.insertBefore(types,choices)
let manual: Category|undefined
function renderTypes(){
  const selected=manual??classify(input.value)
  types.replaceChildren(...(Object.keys(categories) as Category[]).map(k=>{
    const el=button(categories[k],()=>{manual=k;void preview();input.focus()})
    el.classList.toggle('active',selected===k)
    return el
  }))
}
async function preview(){
  renderTypes()
  const text=input.value
  try {
    const result=await api.preview(text)
    if(input.value!==text)return
    if(!['reminder','commitment'].includes(manual??classify(text))){tip.textContent='回车保存';return}
    if(result.needsClarification) {
      const times=result.slot==='MORNING'?['07:00','08:00','09:00']:result.slot==='AFTERNOON'?['13:00','15:00','16:00']:['18:00','20:00','21:00']
      tip.replaceChildren('选钟点 ',...times.map(t=>button(t,()=>{input.value+=' '+t;void preview();input.focus()})))
    } else tip.textContent=text?result.message:'回车保存'
  } catch {tip.textContent='请检查时间'}
}
input.oninput=preview
document.onkeydown = async e => {
  if (e.isComposing) return
  if (e.key === 'Escape') return api.dismiss()
  if (e.key !== 'Enter' || e.target !== input || busy || !input.value.trim()) return
  if (mustChoose) { tip.textContent = '有多个候选，请先选择归属'; return }
  busy = true
  try { await api.capture({ mode, category:manual??classify(input.value), text: input.value, target }); input.value = '' }
  catch (err) { tip.textContent = String(err).split('Error: ').at(-1)! }
  finally { busy = false }
}
