import { describe, expect, it } from 'vitest'
import { CFG } from '../src/game/config'
import { DIFFICULTY, type Difficulty } from '../src/game/difficulty'
import { Sim } from '../src/game/sim'
import type { Input, Vehicle } from '../src/game/types'
import { demoUsage } from '../src/game/usage'

const u = demoUsage(),
  idle: Input = { steer: 0, throttle: 0, boost: false }
/** 空路上的一辆车，直着开。 */
const make = (level: Difficulty, vehicle: 'fuel' | 'electric' = 'fuel') => {
  const s = new Sim(u, 1)
  s.rules = DIFFICULTY[level]
  s.vehicle = vehicle
  s.setPassengers([])
  s.startDay(0)
  s.turns = []
  s.spawnAt = 1e9
  s.rivalsLeft = 0
  s.vehicles = []
  return s
}
const run = (s: Sim, sec: number, input: Partial<Input>) => {
  for (let i = 0; i < sec * 60; i++) {
    s.storm = 150
    s.step(1 / 60, { ...idle, ...input })
  }
}
const truck = (s: Sim): Vehicle => {
  s.vehicles = [
    { ...new Sim(u, 2).vehicles[0]!, kind: 'truck', x: s.x, s: s.s + 3, v: 10, lane: 1, toLane: 1 },
  ]
  return s.vehicles[0]!
}
const crash = (level: Difficulty, boost: boolean) => {
  const s = make(level)
  s.combo = 9
  s.comboLeft = 3
  s.nitro = 90
  s.drain()
  truck(s)
  for (let i = 0; i < 60; i++) s.step(1 / 60, { ...idle, throttle: 1, boost })
  const hit = s.drain().find((e) => e.type === 'hit')
  return { s, hit: hit?.type === 'hit' ? hit : null }
}

describe('难度', () => {
  it('普通直接取原来的数', () => {
    const n = DIFFICULTY.normal
    expect([n.armor, n.traffic, n.afterglow, n.storm, n.rescue, n.coast]).toEqual([
      CFG.car.armor,
      1,
      CFG.nitro.afterglow,
      0,
      CFG.storm.rescue,
      null,
    ])
  })
  it('车况按难度给', () => {
    expect(make('easy').armor).toBe(4)
    expect(make('hard').armor).toBe(3)
  })
  it.each(['fuel', 'electric'] as const)('困难松手掉速，普通照旧巡航：%s', (car) => {
    const [n, h] = (['normal', 'hard'] as const).map((l) => make(l, car))
    run(n!, 8, {})
    run(h!, 8, {})
    expect(n!.v).toBeGreaterThan(42)
    expect(h!.v).toBeCloseTo(25, 0)
    run(h!, 8, { throttle: 1 })
    expect(h!.v).toBeGreaterThan(50)
  })
  it.each(['semi', 'manual'] as const)('困难换挡车松手也掉速：%s', (gearbox) => {
    const s = make('hard')
    s.gearbox = gearbox
    s.gear = 5
    run(s, 8, {})
    expect(s.v).toBeLessThan(27)
  })
  it('困难轻点油门能停在中间的速度', () => {
    const s = make('hard')
    for (let i = 0; i < 60 * 12; i++) s.step(1 / 60, { ...idle, throttle: i % 30 < 12 ? 1 : 0 })
    expect(s.v).toBeGreaterThan(28)
    expect(s.v).toBeLessThan(50)
  })
  it('喷着氮气撞货车：都扣一格，简单留连击，另外两档断', () => {
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const { s, hit } = crash(level, true)
      expect(hit).toMatchObject({ why: 'truck', boosting: true, kept: level === 'easy' })
      expect(s.armor).toBe(DIFFICULTY[level].armor - 1)
      expect(s.combo > 0).toBe(level === 'easy')
    }
    expect(crash('easy', false).hit).toMatchObject({ why: 'truck', boosting: false, kept: false })
  })
  it('蹭护栏断氮气：给一样的缓冲，按着不放也不白烧，车身不闪', () => {
    const s = make('normal')
    s.nitro = 90
    run(s, 0.6, { boost: true })
    s.turns = [{ s: s.s - 50, len: 600, k: 0.0055 }]
    for (let i = 0; i < 180 && !s.scraping; i++) s.step(1 / 60, { ...idle, boost: true })
    expect(s.scraping).not.toBe(0)
    expect(s.boosting).toBe(false)
    expect(s.invulnerable).toBeGreaterThan(0.3)
    expect(s.afterglow).toBe(true)
    expect(s.hurtUntil).toBeLessThan(s.time)
    const left = s.nitro
    for (let i = 0; i < 10 && s.scraping; i++) s.step(1 / 60, { ...idle, boost: true })
    expect(s.nitro).toBeGreaterThanOrEqual(left)
  })
  it('撞车后车身会闪，那段不算氮气缓冲', () => {
    const { s } = crash('normal', false)
    expect(s.hurtUntil).toBeGreaterThan(s.time)
    expect(s.afterglow).toBe(false)
  })
  it('氮气烧完后马上撞车，说得出原因；不够时按下去也有提示', () => {
    const s = make('normal')
    s.nitro = 13
    run(s, 0.9, { boost: true })
    expect(s.drain().map((e) => e.type)).toContain('empty')
    truck(s).kind = 'car'
    run(s, 0.5, {})
    expect(s.drain().find((e) => e.type === 'hit')).toMatchObject({ why: 'spent' })
    s.nitro = 3
    run(s, 0.5, { boost: true })
    expect(s.drain().filter((e) => e.type === 'dry')).toHaveLength(1)
  })
})
