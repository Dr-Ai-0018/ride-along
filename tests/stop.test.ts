import { beforeEach, expect, it, vi } from 'vitest'
import type { Difficulty } from '../src/game/difficulty'

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})

const setup = async (level: Difficulty = 'normal') => {
  const { advance, choose, live, startRun, useGame, exitHighway, setLevel } = await import('../src/session')
  setLevel(level)
  startRun()
  choose(useGame.getState().offers[0]!)
  const s = live.sim
  for (let i = 0; i < 70; i++) advance(1 / 60)
  s.vehicles = []
  s.rivalsLeft = 0
  s.spawnAt = s.s + 1e6
  Object.assign(s, { merged: true, v: 50, x: 0, storm: 90, combo: 9, comboLeft: 9, nitro: 60 })
  s.s = s.dayStart + s.dayLength - 200
  live.input.throttle = 1
  return { s, advance, choose, live, exitHighway, state: useGame.getState }
}
const car = (s: { x: number; s: number }, ahead: number, kind: 'car' | 'truck') => ({
  ...{ id: 1, kind, lane: 1, toLane: 1, x: s.x, s: s.s + ahead, v: 15, tint: 0, look: 0, signal: 0 },
  ...{ passed: false, wasAhead: true, fly: null },
})

it('过站选人全程连续：车速、位置不跳，方向盘一直管用', async () => {
  const { s, advance, choose, live, state } = await setup()
  let picked = -1,
    seen = 0
  for (let i = 0; i < 60 * 14; i++) {
    const { s: at, v, x, time } = s
    if (state().phase === 'station') seen++
    if (seen === 240 && picked < 0) {
      choose(state().offers[0]!)
      picked = i
    }
    // 选人那几秒左右打方向
    live.input.steer = seen > 30 && seen < 60 ? 1 : seen > 90 && seen < 120 ? -1 : 0
    const was = s.x
    advance(1 / 60)
    expect(s.time - time).toBeCloseTo(1 / 60, 5)
    expect(Math.abs(s.v - v)).toBeLessThan(1.2)
    expect(Math.abs(s.s - at - v / 60)).toBeLessThan(0.03)
    expect(Math.abs(s.x - x)).toBeLessThan(0.4)
    if (seen === 55) expect(s.x).toBeGreaterThan(was + 0.1)
    if (picked < 0) expect(state().offers.length > 0).toBe(state().phase === 'station')
    if (picked === i) {
      expect(s.day).toBe(1)
      expect(s.vehicles.filter((o) => o.s > s.s && o.s < s.s + 250)).toHaveLength(0)
    }
    if (seen > 200 && s.time > 1 && i > picked + 60 && picked > 0) break
  }
  expect(picked).toBeGreaterThan(0)
  expect(s.combo).toBeGreaterThanOrEqual(9)
})

it('选多久都不出事，也刷不了分和氮气', async () => {
  const { s, advance, live, state } = await setup()
  while (state().phase === 'run') advance(1 / 60)
  const { score, nitro, armor, storm, combo } = s
  for (let i = 0; i < 60 * 60; i++) {
    if (i % 300 === 0) s.vehicles.push(car(s, 14, i % 600 ? 'truck' : 'car'))
    live.input.drift = i % 200 > 120
    live.input.steer = i % 200 > 120 ? (i % 400 > 200 ? 1 : -1) : 0
    advance(1 / 60)
  }
  expect(state().phase).toBe('station')
  expect(s.dead).toBe(null)
  expect(s.armor).toBe(armor)
  expect(s.score).toBe(score)
  expect(s.combo).toBe(combo)
  expect(s.nitro).toBeLessThanOrEqual(nitro)
  expect(s.storm).toBe(storm)
})

it('慢慢开着选，选完不会突然窜出去；能暂停，能下高速', async () => {
  const { s, advance, choose, live, state, exitHighway } = await setup()
  while (state().phase === 'run') advance(1 / 60)
  live.input.throttle = -1
  for (let i = 0; i < 180; i++) advance(1 / 60)
  const v = s.v
  expect(v).toBeLessThan(30)
  choose(state().offers[0]!)
  expect(s.v).toBe(v)
  expect(s.safe).toBe(false)
  live.input.throttle = 1
  s.vehicles = []
  s.s = s.dayStart + s.dayLength - 1
  s.v = 40
  while (state().phase === 'run') advance(1 / 60)
  exitHighway()
  expect(state().result?.reason).toBe('exit')
})

it('幼儿园过站时间直接暂停，选多久都不动，选完车速还在', async () => {
  const { s, advance, choose, live, state } = await setup('kids')
  while (state().phase === 'run') advance(1 / 60)
  const at = [s.s, s.time, s.v, s.storm]
  for (let i = 0; i < 600; i++) advance(1 / 60)
  expect([s.s, s.time, s.v, s.storm]).toEqual(at)
  expect(live.flow).toBe(0)
  choose(state().offers[0]!)
  advance(1 / 60)
  expect(live.flow).toBe(1)
  expect(s.s).toBeGreaterThan(at[0]!)
  expect(s.v).toBeGreaterThan(40)
  expect(s.day).toBe(1)
})

it('困难进站前就能选；没选就过站，车流沙暴照旧，方向盘还在手里', async () => {
  const early = await setup('hard')
  for (let i = 0; i < 20; i++) early.advance(1 / 60)
  expect(early.state().phase).toBe('run')
  early.choose(early.state().offers[0]!)
  expect(early.state().choice).toBeTruthy()
  while (early.s.day === 0) early.advance(1 / 60)
  expect(early.state().phase).toBe('run')

  const { s, advance, choose, live, state } = await setup('hard')
  while (state().phase === 'run') advance(1 / 60)
  s.spawnAt = s.s + 100
  const { storm, armor } = s,
    x = s.x
  live.input.steer = 1
  for (let i = 0; i < 20; i++) advance(1 / 60)
  live.input.steer = 0
  expect(s.x).toBeGreaterThan(x + 0.5)
  expect(s.vehicles.length).toBeGreaterThan(0)
  expect(s.storm).not.toBe(storm)
  s.invulnerable = 0
  s.vehicles = [car(s, 10, 'truck')]
  for (let i = 0; i < 30; i++) advance(1 / 60)
  expect(s.armor).toBe(armor - 1)
  expect(state().phase).toBe('station')
  choose(state().offers[0]!)
  expect(s.day).toBe(1)
  expect(s.waiting).toBe(false)
})

it('选中后读条走完才定，中途能换，暂停时读条也停', async () => {
  const { aim, togglePause } = await import('../src/session')
  for (const level of ['kids', 'normal', 'hard'] as const) {
    const { s, advance, state } = await setup(level)
    while (state().phase === 'run') advance(1 / 60)
    const run = (n: number) => {
      for (let i = 0; i < n; i++) advance(1 / 60)
    }
    aim('exit')
    run(50)
    const o = state().offers[1]!
    aim(o)
    run(50)
    expect(state().phase).toBe('station')
    togglePause()
    run(100)
    togglePause()
    expect(state().aiming).toBe(o)
    run(30)
    expect(s.day).toBe(1)
    expect(state().aiming).toBe(null)
    expect(state().seated.some((p) => p.member.id === o.passenger.member.id)).toBe(true)
  }
})

it('困难进站前读条，跨过站也不丢；再按一次马上定', async () => {
  const { aim } = await import('../src/session')
  const { s, advance, state } = await setup('hard')
  advance(1 / 60)
  aim(state().offers[0]!)
  aim(state().offers[0]!)
  expect(state().choice).toBe(state().offers[0])
  s.s = s.dayStart + s.dayLength - 10
  aim(state().offers[1]!)
  while (state().phase === 'run') advance(1 / 60)
  expect(state().aiming).toBe(state().offers[1])
  for (let i = 0; i < 80; i++) advance(1 / 60)
  expect(s.day).toBe(1)
})
