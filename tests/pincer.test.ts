import { describe, expect, it } from 'vitest'
import { DIFFICULTY, type Difficulty } from '../src/game/difficulty'
import { makeRival } from '../src/game/rival'
import { Sim } from '../src/game/sim'
import type { GameEvent, Vehicle } from '../src/game/types'
import { demoUsage } from '../src/game/usage'

const u = demoUsage()
/** 空的直路，两个对手已经一左一右贴着你。 */
function pair(level: Difficulty, seed = 1) {
  const s = new Sim(u, seed)
  s.rules = DIFFICULTY[level]
  s.setPassengers([])
  s.startDay(0)
  s.turns = []
  s.spawnAt = 1e9
  s.rivalsLeft = 0
  s.x = 0
  s.v = 45
  s.pedal = 1
  s.storm = 150
  s.vehicles = [-3.2, 3.2].map((x, i): Vehicle => {
    const rival = makeRival(s)
    return {
      ...new Sim(u, 2).vehicles[0]!,
      id: 9000 + i,
      kind: 'car',
      x,
      lane: i ? 2 : 1,
      toLane: i ? 2 : 1,
      s: s.s,
      v: 45,
      fly: null,
      rival: { ...rival, state: 'race', finish: 1e9, hp: 3, hpMax: 3, nitro: 0 },
    }
  })
  s.drain()
  return s
}
/** 看到亮灯，过 react 秒开始做 what；返回这几秒里发生的事。 */
function play(s: Sim, what: 'brake' | 'none' | 'gas', react = 0.35, sec = 4) {
  const all: GameEvent[] = []
  let at = 1e9
  for (let i = 0; i < sec * 60 && !s.dead; i++) {
    const act = s.time > at + react && s.time < at + react + 1.2
    s.step(1 / 60, {
      steer: 0,
      throttle: act && what === 'brake' ? -1 : what === 'gas' ? 1 : 0,
      boost: false,
    })
    for (const e of s.drain()) {
      if (e.type === 'pincer' && at > 1e8) at = s.time
      all.push(e)
    }
    if (s.time > at + 2) break
  }
  return all.map((e) => e.type)
}

describe('包夹', () => {
  it('急刹躲开，他俩互撞，你没事', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = pair('extreme', seed),
        score = s.score,
        seen = play(s, 'brake')
      expect(seen).toContain('pincer')
      expect(seen).toContain('sandwich')
      expect(seen).not.toContain('hit')
      expect(s.score).toBeGreaterThan(score + 1000)
      expect(s.vehicles.filter((o) => o.rival).every((o) => o.rival!.hp <= 2)).toBe(true)
    }
  })
  it('一直踩油门、只松油门都躲不开', () => {
    for (const what of ['gas', 'none'] as const) {
      const seen = play(pair('extreme'), what)
      expect(seen).toContain('pincer')
      expect(seen).toContain('clash')
      expect(seen).not.toContain('sandwich')
    }
  })
  it('沙暴贴着时不夹，身后有车时也不夹', () => {
    const a = pair('extreme')
    a.storm = 40
    expect(play(a, 'none', 0.35, 0.5)).not.toContain('pincer')
    const b = pair('extreme')
    b.vehicles.push({ ...b.vehicles[0]!, id: 9100, rival: undefined, x: 0, s: b.s - 12, v: 45 })
    expect(play(b, 'none', 0.35, 0.3)).not.toContain('pincer')
  })
  it('困难和以下不会包夹', () => {
    for (const level of ['kids', 'easy', 'normal', 'hard'] as const)
      expect(play(pair(level), 'none')).not.toContain('pincer')
  })
})

describe('幼儿园和两头', () => {
  it('幼儿园的对手不动手，蹭上也不掉车况', () => {
    const s = pair('kids')
    expect(play(s, 'none', 0.35, 12)).not.toContain('windup')
    const foe = s.vehicles.find((o) => o.rival)!
    Object.assign(foe, { x: s.x + 1.5, s: s.s, v: s.v + 30 })
    foe.rival!.cool = 0
    s.invulnerable = 0
    s.step(1 / 60, { steer: 0, throttle: 0, boost: false })
    expect(s.drain().map((e) => e.type)).toContain('clash')
    expect(s.armor).toBe(6)
  })
  it('极难过站不修车，普通会修', () => {
    for (const [level, left] of [
      ['extreme', 1],
      ['normal', 2],
    ] as const) {
      const s = pair(level)
      s.armor = 1
      s.startDay(1)
      expect(s.armor).toBe(left)
    }
  })
  it('地狱撞一次就结束，松手会一直滑到停', () => {
    const s = pair('hell')
    s.vehicles = []
    expect(s.armor).toBe(1)
    for (let i = 0; i < 60 * 12; i++) {
      s.storm = 150
      s.step(1 / 60, { steer: 0, throttle: 0, boost: false })
    }
    expect(s.v).toBeLessThan(0.5)
    expect(s.v).toBeGreaterThanOrEqual(0)
  })
})
