import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { lunarBirthday, occurrenceOn, parseChineseTime, PersonalAssistantVault, resolveZonedTime,
  WorkdayCalendar, type RepeatRule } from '../src'

const nowMs = Date.parse('2026-12-13T09:00:00+08:00')
const parse = (text: string) => parseChineseTime(text, { nowMs })

it('从明天下午提取标题和时刻，无需显式说提醒我', () => {
  const at = Date.parse('2026-12-14T15:00:00+08:00')
  expect(parse('明天下午三点我要给张师傅打电话，问维修进度')).toMatchObject({
    title: '给张师傅打电话，问维修进度', event_time_ms: at, notify_time_ms: at,
  })
})

it('正事不受提前量影响', () => {
  expect(parse('三点开会，提前二十分钟提醒我')).toMatchObject({
    title: '开会', event_time_ms: Date.parse('2026-12-13T15:00:00+08:00'),
    lead_minutes: 20, notify_time_ms: Date.parse('2026-12-13T14:40:00+08:00'),
  })
})

it('无钟点的事项留待安排，明早没有习惯时刻时追问', () => {
  expect(parse('下周有空研究一下相机')).toMatchObject({
    needsClarification: false, event_time_ms: null, notify_time_ms: null,
  })
  expect(parse('明早记得拿快递')).toEqual({ needsClarification: true, slot: 'MORNING' })
})

it('明确配置明早的习惯后，文案和落盘时间一致', () => {
  const result = parseChineseTime('明早记得拿快递', { nowMs, morningTime: '08:35' })
  if (result.needsClarification) throw new Error('仍在追问')
  expect(result.message).toContain('08:35')
  const scratch = resolve(__dirname, '../../../scratch')
  mkdirSync(scratch, { recursive: true })
  const root = mkdtempSync(join(scratch, 'morning-'))
  const vault = new PersonalAssistantVault(root)
  try {
    const task = vault.createReminder(result)
    expect(vault.getReminder(task.task_uid)).toMatchObject({
      title: '拿快递', notify_time_ms: Date.parse('2026-12-14T08:35:00+08:00'),
    })
  } finally {
    vault.close()
    rmSync(root, { recursive: true })
  }
})

it('周日补班照响，周三放假跳过，按年加载外部调休表', () => {
  const rule: RepeatRule = { startDate: '2026-01-01', time: '08:30', frequency: 'CN_WORKDAY_ADJUSTED' }
  const calendar = new WorkdayCalendar()
  expect(occurrenceOn(rule, '2026-09-20')).toBe(Date.parse('2026-09-20T08:30:00+08:00'))
  expect(occurrenceOn(rule, '2026-10-07')).toBeNull()
  expect(occurrenceOn(rule, '2027-01-31')).not.toBeNull()
  expect(occurrenceOn(rule, '2027-06-09')).toBeNull()
  const scratch = resolve(__dirname, '../../../scratch')
  mkdirSync(scratch, { recursive: true })
  const root = mkdtempSync(join(scratch, 'calendar-'))
  try {
    const path = join(root, '2027.json')
    writeFileSync(path, JSON.stringify({ year: 2027, papers: ['https://example.org/2027'],
      days: [{ date: '2027-06-09', isOffDay: false }] }))
    calendar.loadYear(path)
    expect(occurrenceOn(rule, '2027-06-09', 'Asia/Shanghai', calendar)).not.toBeNull()
    expect(calendar.day('2026-09-20').isWorkday).toBe(true)
  } finally {
    rmSync(root, { recursive: true })
  }
})

it('绝对时刻保留同一瞬间，浮动时刻保留当地钟点', () => {
  const ms = Date.parse('2026-07-01T20:00:00+08:00')
  expect(resolveZonedTime(ms, 'ABSOLUTE_INSTANT', 'Asia/Shanghai', 'America/New_York'))
    .toEqual({ date: '2026-07-01', time: '08:00', timeMs: ms })
  expect(resolveZonedTime(ms, 'FLOATING_WALL_TIME', 'Asia/Shanghai', 'America/New_York'))
    .toEqual({ date: '2026-07-01', time: '20:00', timeMs: Date.parse('2026-07-02T00:00:00Z') })
})

it('每月只改这次和以后都改互不混淆，闰月生日缺闰时回退', () => {
  const rule: RepeatRule = { frequency: 'MONTHLY', startDate: '2026-01-15', time: '10:00',
    edits: [{ scope: 'THIS', date: '2026-02-15', time: '11:00' },
      { scope: 'THIS_AND_FUTURE', date: '2026-04-15', time: '12:00' }] }
  expect(occurrenceOn(rule, '2026-02-15')).toBe(Date.parse('2026-02-15T11:00:00+08:00'))
  expect(occurrenceOn(rule, '2026-03-15')).toBe(Date.parse('2026-03-15T10:00:00+08:00'))
  expect(occurrenceOn(rule, '2026-05-15')).toBe(Date.parse('2026-05-15T12:00:00+08:00'))
  expect(occurrenceOn(rule, '2026-05-16')).toBeNull()
  const birthday = { month: 6, day: 1, leapMonth: true }
  expect(lunarBirthday(2025, birthday)).toBe('2025-07-25')
  expect(lunarBirthday(2026, birthday)).toBe('2026-07-14')
})
