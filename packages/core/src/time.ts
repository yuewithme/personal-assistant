import type { TimeAnchorMode } from './types'

const DAY = 86_400_000
const SHANGHAI = 'Asia/Shanghai'

export function dateMs(date: string) {
  const ms = Date.parse(date + 'T00:00:00Z')
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new RangeError('无效日期 ' + date)
  }
  return ms
}

export function addDays(date: string, days: number) {
  return new Date(dateMs(date) + days * DAY).toISOString().slice(0, 10)
}

export function localClock(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(ms)
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

function clockMs(date: string, time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('无效时刻 ' + time)
  const [hour, minute] = time.split(':').map(Number)
  return dateMs(date) + (60 * hour + minute) * 60_000
}

export function wallTimeToMs(date: string, time: string, zone = SHANGHAI) {
  const wall = clockMs(date, time)
  // Try both offsets around a DST transition. Choose the first occurrence of a repeated hour.
  for (const sample of [wall - DAY, wall + DAY]) {
    const local = localClock(sample, zone)
    const instant = wall - (clockMs(local.date, local.time) - sample)
    const check = localClock(instant, zone)
    if (check.date === date && check.time === time) return instant
  }
  throw new RangeError(`${date} ${time} 在 ${zone} 不存在`)
}

export function resolveZonedTime(ms: number, mode: TimeAnchorMode, sourceZone: string, deviceZone: string) {
  const source = localClock(ms, sourceZone)
  const timeMs = mode === 'ABSOLUTE_INSTANT' || sourceZone === deviceZone
    ? ms : wallTimeToMs(source.date, source.time, deviceZone) + ms % 60_000
  return { timeMs, ...localClock(timeMs, deviceZone) }
}

const digits = '零一二三四五六七八九'
function numberOf(raw: string) {
  if (/^\d+$/.test(raw)) return Number(raw)
  const value = raw.replaceAll('两', '二').replaceAll('〇', '零')
  const parts = value.split('十')
  if (parts.length === 2) {
    return (parts[0] ? digits.indexOf(parts[0]) : 1) * 10 + (parts[1] ? digits.indexOf(parts[1]) : 0)
  }
  return Number([...value].map(c => digits.indexOf(c)).join(''))
}

export interface ParseOptions {
  nowMs?: number
  timeZoneId?: string
  morningTime?: string
}

export function parseChineseTime(text: string, options: ParseOptions = {}) {
  const zone = options.timeZoneId ?? SHANGHAI
  const now = options.nowMs ?? Date.now()
  const today = localClock(now, zone).date
  const lead = /[，,\s]*提前([\d零一二两三四五六七八九十]+)分钟(?:提醒我)?/.exec(text)
  const leadMinutes = lead ? numberOf(lead[1]) : 0
  const body = lead ? text.replace(lead[0], '') : text
  const match = /^(今天|明天|后天|明早)?(凌晨|早上|上午|中午|下午|晚上)?(?:([\d零〇一二两三四五六七八九十]+)(?:点|时|[:：])(?:(半)|([\d零〇一二两三四五六七八九十]+)分?)?)?/u.exec(body.trim())!
  const [prefix, day, period, hourText, half, minuteText] = match
  const morning = day === '明早' || period === '早上' || period === '上午'
  let date = addDays(today, day === '明天' || day === '明早' ? 1 : day === '后天' ? 2 : 0)
  let time: string | undefined
  if (hourText) {
    let hour = numberOf(hourText)
    const minute = half ? 30 : minuteText ? numberOf(minuteText) : 0
    if (hour === 12 && (period === '凌晨' || morning)) hour = 0
    else if (hour < 12 && (period === '下午' || period === '晚上' || period === '中午' ||
        (!period && !morning && !/[:：]/.test(prefix) && hour >= 1 && hour <= 6))) hour += 12
    time = String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
  } else if (morning) {
    if (!options.morningTime) return { needsClarification: true, slot: 'MORNING' } as const
    time = options.morningTime
  }
  const title = (time ? body.trim().slice(prefix.length) : body.trim())
    .replace(/^[，,\s]*(?:我要|记得|提醒我)?\s*/, '').replace(/[。！!]+$/, '')
  let event = time ? wallTimeToMs(date, time, zone) : null
  if (time && event !== null && !day && event < now) {
    date = addDays(date, 1)
    event = wallTimeToMs(date, time, zone)
  }
  const notify = event === null ? null : event - leadMinutes * 60_000
  return {
    needsClarification: false as const, title, event_time_ms: event, notify_time_ms: notify,
    lead_minutes: leadMinutes, time_zone_id: zone,
    message: event === null ? `${title}，待安排` : `${date} ${time} ${title}，${localClock(notify!, zone).time} 提醒`,
  }
}
