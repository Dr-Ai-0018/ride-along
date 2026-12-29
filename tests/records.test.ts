import { afterEach, expect, it, vi } from 'vitest'
import {
  board,
  completed,
  dailySeed,
  dayKey,
  metrics,
  placement,
  takeHome,
  totals,
  trend,
  type RunRecord,
} from '../src/game/stats'
import { validRun, trimRuns } from '../src/records'
import { bestAt, board as rank, placement as place, totals as sumUp } from '../src/game/stats'

function run(at: number, fields: Partial<RunRecord> = {}): RunRecord {
  return {
    v: 1,
    at,
    id: String(at),
    seed: 20261227,
    road: 'daily',
    dayKey: '2026-12-27',
    vehicle: 'fuel',
    gearbox: 'auto',
    weather: 'auto',
    reason: 'exit',
    score: 100,
    raw: 100,
    stretches: 1,
    km: 2.3,
    seconds: 42,
    topSpeed: 150,
    near: 4,
    threads: 1,
    smashed: 0,
    beaten: 1,
    escapes: 0,
    drifts: 2,
    combo: 3,
    sunrise: false,
    passengers: ['bei'],
    best: { text: '擦身', points: 20 },
    ...fields,
  }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('到手分按结局取整，没到站的半段不算', () => {
  expect(
    (['exit', 'clear', 'crash', 'storm'] as const).map((reason) => [
      takeHome(101, reason),
      completed(2, reason),
    ]),
  ).toEqual([
    [101, 3],
    [152, 3],
    [35, 2],
    [35, 2],
  ])
})
it('原值并列跳号，先到排前，筛选和走势不改原数组', () => {
  const runs = [run(3, { vehicle: 'electric' }), run(1), run(2, { score: 30, road: 'free' })]
  expect(board(runs, 'score').map((r) => [r.run.at, r.rank])).toEqual([
    [1, 1],
    [3, 1],
    [2, 3],
  ])
  expect(board(runs, 'km', { road: 'daily', vehicle: 'electric', dayKey: '2026-12-27' }, 1)[0].run.at).toBe(3)
  expect(board(runs, 'score', { dayKey: '2026-12-26' })).toEqual([])
  expect(trend(runs, 2)).toEqual([30, 100])
  expect(trend(runs, 0)).toEqual([])
  expect(runs[0].at).toBe(3)
})
it('破纪录要严格超过，旧最高分和最远段数也算', () => {
  expect(placement(run(2, { combo: 4 }), [run(1)], 120, 3)).toEqual({
    rank: 1,
    record: false,
    improvements: ['最高连击'],
  })
})
it('无明细只累加，有明细才做分母', () => {
  const old = { runs: 10, km: 20, sunrises: 3 }
  expect(totals([], old).sunriseRate).toBeNull()
  expect(
    totals(
      [run(1), run(2, { vehicle: 'electric', score: 80, reason: 'crash', sunrise: true, stretches: 3 })],
      old,
    ),
  ).toMatchObject({
    runs: 12,
    samples: 2,
    seconds: 84,
    avgStretches: 2,
    sunriseRate: 0.5,
    sunrises: 4,
    reasons: { exit: 1, crash: 1, storm: 0, clear: 0 },
    fuel: { samples: 1, avgScore: 100 },
    electric: { samples: 1, avgScore: 80 },
  })
})
it('各指标最早的前十和最近的成绩都留下', () => {
  const runs = Array.from({ length: 400 }, (_, i) =>
    run(
      i,
      i < 100
        ? { [metrics[Math.floor(i / 10)]]: metrics[Math.floor(i / 10)] === 'stretches' ? 7 : 1000 + i }
        : {},
    ),
  )
  const kept = trimRuns(runs)
  expect(kept).toHaveLength(300)
  expect(kept[0].at).toBe(399)
  for (const key of metrics) expect(board(kept, key)).toEqual(board(runs, key))
})
it('逐字段检查坏值和缺项', () => {
  const good = run(1)
  expect(validRun(good)).toBe(true)
  for (const field of Object.keys(good)) expect(validRun({ ...good, [field]: undefined }), field).toBe(false)
  for (const patch of [
    { at: -1 },
    { stretches: 8 },
    { weather: 'constructor' },
    { score: 1.1 },
    { km: Infinity },
    { dayKey: '2026-02-29' },
    { best: { text: '好', points: -1 } },
    { passengers: [42] },
  ]) {
    expect(validRun({ ...good, ...patch })).toBe(false)
  }
})
function storage() {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: values.get.bind(values), setItem: values.set.bind(values) })
  return values
}
it('旧生涯只加一次，坏行隔离，导出再导入幂等，清空后能恢复', async () => {
  const values = storage()
  values.set('nc:career', JSON.stringify({ runs: 8, km: 50 }))
  values.set('nc:best', '1000')
  const { useRecords } = await import('../src/records')
  const get = useRecords.getState
  expect(get().importJSON(JSON.stringify([null, run(1), {}, run(1)]))).toBe(1)
  const backup = get().exportJSON()
  expect(get().importJSON(backup)).toBe(0)
  const data = JSON.parse(backup)
  data.runs.unshift(null, { id: 'bad' })
  values.set('nc:runs', JSON.stringify(data))
  vi.resetModules()
  const reopened = (await import('../src/records')).useRecords.getState
  expect(reopened().career.runs).toBe(9)
  reopened().clear()
  expect(reopened().best).toBe(0)
  reopened().importJSON(backup)
  expect(reopened()).toMatchObject({ best: 1000, career: { runs: 9 }, legacy: { runs: 8 } })
})
it('裁剪后总计不丢，写入失败时仍可玩和导出', async () => {
  storage()
  const get = (await import('../src/records')).useRecords.getState
  get().importJSON(JSON.stringify(Array.from({ length: 300 }, (_, i) => run(i))))
  vi.stubGlobal('localStorage', {
    setItem: () => {
      throw Error('quota')
    },
  })
  get().add(run(301))
  expect(get()).toMatchObject({ saved: false, career: { runs: 301 }, legacy: { runs: 1, seconds: 42 } })
  expect(JSON.parse(get().exportJSON()).runs).toHaveLength(300)
})
it('同一天两次选人等候不同、天气偏好不同、自己残骸不同，输入相同则模拟一致', async () => {
  vi.useFakeTimers()
  const date = new Date(2026, 11, 27, 0, 1)
  vi.setSystemTime(date)
  expect(dailySeed(dayKey(date))).toBe(20261227)
  const values = storage()
  const { startRun, choose, live, advance, setWeather, useGame, toMenu } = await import('../src/session')
  function drive(wait: number) {
    startRun('daily')
    const { offers, route } = useGame.getState()
    for (let i = 0; i < wait; i++) advance(0.05)
    choose(offers[0])
    live.input.throttle = 1
    for (let i = 0; i < 120; i++) advance(0.05)
    const s = live.sim
    expect(s.seed).toBe(20261227)
    expect(s.weatherPick).toBe('auto')
    expect(s.vehicles.length).toBeGreaterThan(0)
    const start = JSON.parse(JSON.stringify(s))
    const stops = []
    for (let i = 0; i < 6; i++) {
      s.s = s.dayStart + s.dayLength - 0.01
      s.v = 50
      advance(0.001)
      const choices = useGame.getState().offers
      stops.push(choices)
      choose(choices[0] ?? null)
    }
    expect(s.day).toBe(6)
    return JSON.parse(
      JSON.stringify({
        offers,
        route,
        start,
        stops,
        s,
        luck: s.luck(),
        rng: s.rng(),
        whim: s.whim(),
      }),
    )
  }
  setWeather('snow')
  const first = drive(0)
  toMenu()
  values.set('nc:wreck', JSON.stringify({ day: 0, at: 0.2, x: 1 }))
  setWeather('clear')
  expect(drive(80)).toEqual(first)
  expect(values.has('nc:runs')).toBe(false)
  vi.setSystemTime(new Date(2026, 11, 28))
  startRun('daily')
  expect(live.sim.seed).toBe(20261228)
  startRun()
  expect(useGame.getState().road).toBe('free')
  expect(live.sim.weatherPick).toBe('clear')
})
it('暂停和滑行不累计，慢动作按模拟时间，结算一次', async () => {
  storage()
  const { startRun, choose, live, advance, togglePause, exitHighway, useGame } =
    await import('../src/session')
  const { useRecords } = await import('../src/records')
  startRun('daily')
  choose(null)
  togglePause()
  advance(0.05)
  togglePause()
  const s = live.sim
  s.s = s.dayStart + s.dayLength - 0.01
  s.v = 50
  live.slow = 1
  live.slowTo = 0.25
  advance(0.04)
  expect(useGame.getState().phase).toBe('station')
  advance(0.05)
  exitHighway()
  advance(0.05)
  expect(useRecords.getState().runs).toHaveLength(1)
  const record = useRecords.getState().runs[0]
  expect(validRun(record)).toBe(true)
  expect(record.seconds).toBeCloseTo(0.01)
  expect(record.km).toBeLessThan(0.001)
  expect(record.topSpeed).toBeGreaterThan(100)
  expect(useGame.getState().result?.rank).toBe(1)
})

it('难度分开排：老成绩算普通，简单的高分不顶掉普通的最好成绩', () => {
  const old = run(1, { score: 500 }),
    easy = run(2, { score: 9000, level: 'easy', rule: 2 }),
    hard = run(3, { score: 300, level: 'hard', rule: 2 }),
    all = [old, easy, hard]
  expect(all.every(validRun)).toBe(true)
  expect(validRun({ ...old, level: 'nope' })).toBe(false)
  expect(rank(all, 'score', { level: 'normal' }).map((r) => r.run.id)).toEqual(['1'])
  const best = sumUp(all).best
  expect(best).toBe(500)
  expect(bestAt('easy', all)).toBe(9000)
  expect(place(run(4, { score: 400, level: 'hard', rule: 2 }), all, bestAt('hard', all), 0)).toMatchObject({
    rank: 1,
    record: true,
  })
  const many = Array.from({ length: 400 }, (_, i) =>
    run(1000 + i, { score: 10000 + i, level: 'easy', rule: 2 }),
  )
  expect(trimRuns([hard, old, ...many]).map((r) => r.id)).toEqual(expect.arrayContaining(['1', '3']))
})

it('通关写跑完，没通关才写停在哪', async () => {
  const { endOf } = await import('../src/session')
  expect(endOf({ reason: 'clear', where: '第 7 段' })).toBe('七段全跑完')
  expect(endOf({ reason: 'storm', where: '第 3 段' })).toBe('停在第 3 段')
})

it('旧版计分原样留着，不和新版比', () => {
  const old = run(1, { score: 1264047, level: 'extreme', reason: 'clear', stretches: 7 }),
    now = run(2, { score: 400, level: 'extreme', rule: 2 })
  expect(validRun(old)).toBe(true)
  expect(bestAt('extreme', [old])).toBe(0)
  expect(place(now, [old], 0, 7)).toMatchObject({ rank: 1, record: true })
  expect(rank([old, now], 'score', { rule: 1 }).map((r) => r.value)).toEqual([1264047])
  const many = Array.from({ length: 400 }, (_, i) => run(1000 + i, { score: 9e6 + i, rule: 2 }))
  expect(trimRuns([old, ...many]).some((r) => r.id === '1')).toBe(true)
})
