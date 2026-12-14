import { parseChineseTime } from '@assistant/core/src/time'
import { classify, type Category } from '../../../../desktop/src/shared'

export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const slots = {
  EVENING: ['18:00','20:00','21:00'],
  MORNING: ['07:00','08:00','09:00'],
  AFTERNOON: ['13:00','15:00','16:00'],
  NOON: ['11:30','12:00','12:30'],
}

export function parseChineseCapture(input: string, choice?: string, forced?: Category, nowMs = Date.now()) {
  const text = input.trim()
  const category = forced ?? classify(text)
  const plain = {category, title:text, eventTimeMs:null, notifyTimeMs:null, options:[] as string[]}
  if (category !== 'reminder' && category !== 'commitment') return plain
  const options = {nowMs, timeZoneId:zone, morningTime:choice, eveningTime:choice}
  let parsed = parseChineseTime(text, options)
  if (!parsed.needsClarification && parsed.event_time_ms === null && /下午|中午|傍晚/.test(text)) {
    const slot = text.includes('中午') ? 'NOON' : text.includes('傍晚') ? 'EVENING' : 'AFTERNOON'
    if (!choice) return {...plain, options:slots[slot]}
    parsed = parseChineseTime(text.replace(/下午|中午|傍晚/, choice), options)
  }
  if (parsed.needsClarification) return {...plain, options:slots[parsed.slot]}
  return {...plain, title:parsed.title || text, eventTimeMs:parsed.event_time_ms, notifyTimeMs:parsed.notify_time_ms}
}
export type Capture = ReturnType<typeof parseChineseCapture>
