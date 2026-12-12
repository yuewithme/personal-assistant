import './capture.css'
import { mask, type Mode, type Target } from './shared'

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
  if (data.type === 'lock') {
    input.value = ''
    receipt.replaceChildren()
  }
  if (data.type === 'open') {
    mode = data.mode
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
        const el = button(mask(item?.name ?? '不关联'), () => {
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
    label.textContent = '已归入「' + mask(data.target.name) + '」'
    const select = document.createElement('select')
    select.add(new Option('改归属', ''))
    data.all.forEach((t, i) => select.add(new Option(mask(t.name), String(i))))
    select.onchange = () => { if (select.value) void api.reassign(data.recordId, data.all[Number(select.value)]) }
    receipt.replaceChildren(label, button('撤销归属', () => void api.reassign(data.recordId)), select)
  }
})
input.oninput = async () => {
  if (mode !== 'reminder') return
  const text = input.value
  try {
    const result = await api.preview(text)
    if (input.value === text) tip.textContent = !text ? '回车保存' : result.needsClarification
      ? '请补充具体钟点' : mask(result.message)
  } catch { tip.textContent = '请检查时间' }
}
document.onkeydown = async e => {
  if (e.isComposing) return
  if (e.key === 'Escape') return api.dismiss()
  if (e.key !== 'Enter' || e.target !== input || busy || !input.value.trim()) return
  if (mustChoose) { tip.textContent = '有多个候选，请先选择归属'; return }
  busy = true
  try { await api.capture({ mode, text: input.value, target }); input.value = '' }
  catch (err) { tip.textContent = String(err).split('Error: ').at(-1)! }
  finally { busy = false }
}
