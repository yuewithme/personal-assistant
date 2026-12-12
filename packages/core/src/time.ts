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
  eveningTime?: string
}

export function parseChineseTime(text: string, options: ParseOptions = {}) {
  const zone = options.timeZoneId ?? SHANGHAI
  const now = options.nowMs ?? Date.now()
  const today = localClock(now, zone).date
  const lead = /[，,\s]*提前(半|[\d零一二两三四五六七八九十]+)(小时|分钟)(?:提醒我|叫我)?/.exec(text)
  const leadMinutes = lead ? (lead[1] === '半' ? 0.5 : numberOf(lead[1])) * (lead[2] === '小时' ? 60 : 1) : 0
  const body = lead ? text.replace(lead[0], '') : text
  const when = /今天|明天|后天|明早|今晚|明晚|(下)?(?:周|星期)([一二三四五六日天])|([\d一二三四五六七八九十]+)月([\d零一二三四五六七八九十]+)[日号]/.exec(body)
  const day = when?.[0]
  const period = /凌晨|早上|上午|中午|下午|晚上/.exec(body)?.[0]
  // In 周四两点 the adjacent numerals belong to different fields.
  const clock = /([\d零〇一二两三四五六七八九十]+)(?:点|时|[:：])(?:(半|一刻|三刻)|([\d零〇一二两三四五六七八九十]+)分?)?/.exec(body.replace(day ?? '', ' '))
  const morning = day === '明早' || period === '早上' || period === '上午'
  const evening = day === '今晚' || day === '明晚' || period === '晚上'
  let date = addDays(today, day?.startsWith('明') ? 1 : day === '后天' ? 2 : 0)
  if (when?.[2]) {
    const current = (new Date(dateMs(today)).getUTCDay() + 6) % 7
    const delta = '一二三四五六日'.indexOf(when[2].replace('天', '日')) - current
    date = addDays(today, when[1] ? delta + 7 : (delta + 7) % 7)
  } else if (when?.[3]) {
    const md = [when[3], when[4]].map(n => String(numberOf(n)).padStart(2, '0')).join('-')
    date = String(Number(today.slice(0, 4)) + Number(md < today.slice(5))) + '-' + md
  }
  let time: string | undefined
  if (clock) {
    let hour = numberOf(clock[1])
    const minute = clock[2] === '一刻' ? 15 : clock[2] === '半' ? 30 : clock[2] === '三刻' ? 45 : numberOf(clock[3] ?? '0')
    if (hour === 12 && (period === '凌晨' || morning)) hour = 0
    else if (hour < 12 && (period === '下午' || evening || period === '中午' ||
        (!period && !morning && !/[:：]/.test(clock[0]) && hour >= 1 && hour <= 6))) hour += 12
    time = String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
  } else if (morning) {
    if (!options.morningTime) return { needsClarification: true, slot: 'MORNING' } as const
    time = options.morningTime
  } else if (evening) {
    if (!options.eveningTime) return { needsClarification: true, slot: 'EVENING' } as const
    time = options.eveningTime
  }
  const title = (time ? body.replace(day ?? '', '').replace(period ?? '', '').replace(clock?.[0] ?? '', '') : body)
    .replace(/^[，,\s]*(?:(?:我要|记得|提醒我|叫我)在?)*[，,\s]*/, '').replace(/[。！!]+$/, '').trim()
  let event = time ? wallTimeToMs(date, time, zone) : null
  if (time && event !== null && (!day || when?.[2]) && event < now) {
    date = addDays(date, day ? 7 : 1)
    event = wallTimeToMs(date, time, zone)
  }
  const notify = event === null ? null : event - leadMinutes * 60_000
  return {
    needsClarification: false as const, title, event_time_ms: event, notify_time_ms: notify,
    lead_minutes: leadMinutes, time_zone_id: zone,
    message: event === null ? `${title}，待安排` : `${date} ${time} ${title}，${localClock(notify!, zone).time} 提醒`,
  }
}
