import { readFileSync } from 'node:fs'
import year2026 from './holiday-cn/2026.json'
import year2027 from './holiday-cn/2027.json'
import { dateMs, wallTimeToMs } from './time'

interface HolidayYear {
  year: number
  papers: string[]
  days: { date: string, isOffDay: boolean }[]
}

// NateScarlet/holiday-cn @ 204cfdac67dcadbd6d26d0c56a8a211fa878b56a (MIT)
export class WorkdayCalendar {
  private readonly years = new Map<number, Map<string, boolean>>()

  constructor() {
    this.replaceYear(year2026)
    this.replaceYear(year2027)
  }

  loadYear(path: string) {
    this.replaceYear(JSON.parse(readFileSync(path, 'utf8')))
  }

  private replaceYear({ year, papers, days }: HolidayYear) {
    if (!Number.isInteger(year) || !Array.isArray(days) || !Array.isArray(papers) ||
        !papers.length || !papers.every(url => /^https?:\/\//.test(url))) {
      throw new Error('调休表需要年份、日期列表与公告来源')
    }
    const workdays = new Map<string, boolean>()
    for (const { date, isOffDay } of days) {
      dateMs(date)
      if (!date.startsWith(year + '-') || workdays.has(date) || typeof isOffDay !== 'boolean') {
        throw new Error('调休表日期错误或重复 ' + date)
      }
      workdays.set(date, !isOffDay)
    }
    this.years.set(year, workdays)
  }

  day(date: string) {
    const weekday = new Date(dateMs(date)).getUTCDay()
    const year = this.years.get(Number(date.slice(0, 4)))
    return { isWorkday: year?.get(date) ?? (weekday > 0 && weekday < 6), needsUpdate: !year }
  }
}

const cn = new WorkdayCalendar()
const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric',
})

export interface LunarBirthday {
  month: number
  day: number
  leapMonth?: boolean
}

// ICU labels the leap month with "bis". Prefer it when requested, otherwise use the ordinary month.
export function lunarBirthday(year: number, birthday: LunarBirthday) {
  const { month, day, leapMonth } = birthday
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 30) {
    throw new RangeError('农历月日无效')
  }
  let regular: string | undefined
  let leap: string | undefined
  for (let ms = Date.UTC(year, 0, 1); ms < Date.UTC(year + 1, 2, 1); ms += 86_400_000) {
    const p = Object.fromEntries(lunar.formatToParts(ms).map(part => [part.type, part.value]))
    if (Number(p.relatedYear) !== year || parseInt(p.month, 10) !== month || Number(p.day) > day) continue
    const date = new Date(ms).toISOString().slice(0, 10)
    if (p.month.endsWith('bis')) leap = date
    else regular = date
    if (Number(p.day) === day && (!leapMonth || leap)) break
  }
  // A 30th birthday in a short month falls on its last day.
  if (!regular) throw new RangeError('无法换算农历日期')
  return (leapMonth && leap) || regular
}

export interface OccurrenceEdit {
  scope: 'THIS' | 'THIS_AND_FUTURE'
  date: string
  newDate?: string
  time: string
}

export type RepeatRule = {
  startDate: string
  time: string
  edits?: OccurrenceEdit[]
} & (
  | { frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CN_WORKDAY_ADJUSTED' }
  | { frequency: 'LUNAR_LEAP_SAFE', birthday: LunarBirthday }
)

function matches(rule: RepeatRule, start: string, date: string, calendar: WorkdayCalendar) {
  const elapsed = dateMs(date) - dateMs(start)
  if (elapsed < 0) return false
  switch (rule.frequency) {
    case 'DAILY': return true
    case 'WEEKLY': return elapsed % (7 * 86_400_000) === 0
    case 'MONTHLY': return date.slice(8) === start.slice(8)
    case 'YEARLY': return date.slice(5) === start.slice(5)
    case 'CN_WORKDAY_ADJUSTED': return calendar.day(date).isWorkday
    case 'LUNAR_LEAP_SAFE': {
      const parts = Object.fromEntries(lunar.formatToParts(dateMs(date)).map(p => [p.type, p.value]))
      if (parseInt(parts.month, 10) !== rule.birthday.month) return false
      return date === lunarBirthday(Number(parts.relatedYear), rule.birthday)
    }
  }
}

// Query by original occurrence date. A one-off move keeps its original identity.
export function occurrenceOn(rule: RepeatRule, date: string, zone = 'Asia/Shanghai', calendar = cn) {
  const edits = rule.edits ?? []
  const future = edits.filter(e => e.scope === 'THIS_AND_FUTURE' && e.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  const once = edits.find(e => e.scope === 'THIS' && e.date === date)
  const start = future?.newDate ?? future?.date ?? rule.startDate
  if (date !== future?.date && !matches(rule, start, date, calendar)) return null
  const actualDate = once?.newDate ?? (date === future?.date ? start : date)
  return wallTimeToMs(actualDate, once?.time ?? future?.time ?? rule.time, zone)
}
