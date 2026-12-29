import { afterEach, expect, it, vi } from 'vitest'
import { CFG, heatOf, tierOf } from '../src/game/config'
import { FEATS, featIds, gradeOf, promoted, tally } from '../src/game/feats'
import { addCombo } from '../src/game/scoring'
import { Sim } from '../src/game/sim'
import type { RunRecord } from '../src/game/stats'
import { demoUsage } from '../src/game/usage'

const run = (at: number, fields: Partial<RunRecord> = {}): RunRecord => ({
  v: 1,
  at,
  id: String(at),
  seed: 1,
  road: 'free',
  dayKey: '2026-12-27',
  vehicle: 'fuel',
  gearbox: 'auto',
  weather: 'auto',
  reason: 'crash',
  score: 100,
  raw: 300,
  stretches: 1,
  km: 2,
  seconds: 60,
  topSpeed: 200,
  near: 1,
  threads: 0,
  smashed: 0,
  beaten: 0,
  escapes: 0,
  drifts: 0,
  combo: 3,
  sunrise: false,
  passengers: ['bei'],
  best: null,
  ...fields,
})
const career = { runs: 0, km: 0, beaten: 0, escapes: 0, sunrises: 0, far: 0, last: null }
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('每项五级，门槛越来越高', () => {
  for (const id of featIds) {
    const { need } = FEATS[id]
    expect([...need].sort((a, b) => a - b)).toEqual([...need])
    expect(gradeOf(id, need[0] - 0.01)).toBe(0)
    need.forEach((n, i) => expect(gradeOf(id, n)).toBe(i + 1))
  }
})
it('没撞过：没记这一项的老记录不算，整趟没撞是金', () => {
  expect(gradeOf('clean', tally([run(1, { stretches: 7 })], career).clean)).toBe(0)
  expect(gradeOf('clean', tally([run(1, { stretches: 7, clean: 7, hits: 0 })], career).clean)).toBe(5)
})
it('只开一种车拿不到“两手都硬”，不会掉级，升级能报出来', () => {
  const one = tally([run(1, { stretches: 5 })], career)
  expect(one.both).toBe(0)
  const two = tally([run(2, { stretches: 3, vehicle: 'electric' })], career, { ...one, combo: 60 })
  expect(two.combo).toBe(60)
  expect(promoted(one, two).map((f) => f.id)).toContain('combo')
})
it('成就跟着存档走：能导出恢复，清空就没了，老存档照样能开', async () => {
  const box = new Map<string, string>([
    ['nc:runs', JSON.stringify({ v: 1, legacy: {}, runs: [run(1, { combo: 45 })] })],
  ])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => void box.set(k, v),
  })
  const { useRecords } = await import('../src/records')
  const s = useRecords.getState
  expect(s().medals.combo).toBe(45)
  s().add(run(2, { combo: 70, sunrise: true, clean: 1, hits: 2 }))
  expect([s().medals.combo, s().medals.sunrise, s().medals.clean]).toEqual([70, 1, 1])
  const backup = s().exportJSON()
  s().clear()
  expect(s().medals.combo).toBe(0)
  s().importJSON(backup)
  expect(s().medals.combo).toBe(70)
})
it('连击过四十继续涨，六十才是超神，逢五报一次，到档不重复报', () => {
  const s = new Sim(demoUsage(), 7)
  s.startDay(0)
  s.drain()
  const seen: string[] = []
  for (let i = 0; i < 70; i++) {
    addCombo(s, 1)
    for (const e of s.drain()) {
      if (e.type === 'tier') seen.push(`${s.combo}${CFG.tiers[e.tier - 1]!.title}`)
      if (e.type === 'mark') seen.push(`${e.combo}`)
    }
  }
  expect(s.combo).toBe(70)
  expect(seen.join(' ')).toBe('5起势 10 12上头 15 20 22疯了 25 30 35无人能挡 40 45封神 50 55 60超神 65 70')
  expect(tierOf(59)).toBe(5)
  expect(heatOf(35)).toBe(4)
})
it('四十连以内的得分倍率和以前一样', () => {
  const s = new Sim(demoUsage(), 7)
  for (const n of [0, 12, 40]) {
    s.combo = n
    expect(s.comboBonus).toBeCloseTo(1 + n * 0.12)
  }
  s.combo = 100
  expect(s.comboBonus).toBeCloseTo(8.2)
})

it('幼儿园最高拿铜，简单最高拿银，普通起不限，两种难度各开一种车也算', () => {
  const at = (level: 'kids' | 'easy' | 'hard', vehicle: 'fuel' | 'electric' = 'fuel') =>
      ({
        ...({
          combo: 154,
          stretches: 7,
          reason: 'clear',
          score: 9e6,
          threads: 0,
          drifts: 0,
          beaten: 0,
        } as object),
        level,
        vehicle,
      }) as RunRecord,
    none = { runs: 1, km: 0, beaten: 0, escapes: 0, sunrises: 0, far: 0, last: null },
    grade = (rs: RunRecord[], id: 'combo' | 'both') => gradeOf(id, tally(rs, none)[id])
  expect((['kids', 'easy', 'hard'] as const).map((l) => grade([at(l)], 'combo'))).toEqual([3, 4, 5])
  expect(tally([at('hard')], none).combo).toBe(154)
  expect(tally([at('kids')], none, { combo: 100 }).combo).toBe(100)
  expect(grade([at('kids'), at('hard', 'electric')], 'both')).toBe(3)
})
