import { describe, expect, it } from 'vitest'
import { CFG, laneX } from '../src/game/config'
import { makeRival } from '../src/game/rival'
import { Sim } from '../src/game/sim'
import { planRoute } from '../src/game/themes'
import { planStretch } from '../src/game/stretch'
import type { GameEvent, Vehicle } from '../src/game/types'
import { demoUsage } from '../src/game/usage'

const u = demoUsage(),
  idle = { steer: 0, throttle: 0, boost: false }
/** 空路上只有一个对手，跑若干秒，收集事件。 */
function duel(opt: { v: number; foe: number; ds: number; x?: number; vx?: number; move?: 'side' | 'rear' }) {
  const s = new Sim(u, 4)
  s.startDay(1)
  s.turns = []
  s.rivalsLeft = 0
  s.x = laneX(1)
  s.v = opt.v
  s.vx = opt.vx ?? 0
  const rival = { ...makeRival(s), state: 'race' as const, finish: 1e9, itch: 99 }
  if (opt.move) rival.move = { kind: opt.move, wind: 0, go: 0.75, dir: -1 }
  const o: Vehicle = {
    id: 1,
    kind: 'car',
    lane: 2,
    toLane: 2,
    x: opt.x ?? laneX(1) + 1.4,
    s: s.s + opt.ds,
    v: opt.foe,
    tint: 0,
    signal: 0,
    passed: true,
    wasAhead: false,
    rival,
    fly: null,
  }
  s.vehicles = [o]
  s.spawnAt = 1e9
  return { s, o, r: rival }
}
const run = (s: Sim, sec: number, input = idle) => {
  const out: GameEvent[] = []
  for (let i = 0; i < sec * 60; i++) {
    s.step(1 / 60, input)
    out.push(...s.drain())
  }
  return out
}

describe('对手', () => {
  it('越往后命越多、本事越大；同一天的也各不相同', () => {
    const at = (day: number) => {
      const s = new Sim(u, 9)
      s.day = day
      const all = Array.from({ length: 60 }, () => makeRival(s))
      return {
        hp: all.reduce((a, r) => a + r.hp, 0) / 60,
        skill: all.reduce((a, r) => a + r.ram + r.gas + r.corner, 0) / 60,
        names: new Set(all.map((r) => r.name)).size,
        least: Math.min(...all.map((r) => r.hp)),
      }
    }
    const early = at(0),
      late = at(6)
    expect(early.least).toBeGreaterThanOrEqual(2)
    expect(late.hp).toBeGreaterThan(early.hp + 2)
    expect(late.skill).toBeGreaterThan(early.skill + 0.8)
    expect(early.names).toBeGreaterThan(55)
  })
  it('对撞谁快谁赢，慢的掉一格；一样快就互相弹开', () => {
    const clash = (v: number, foe: number) => {
      const { s, r } = duel({ v, foe, ds: 0 }),
        armor = s.armor,
        e = run(s, 0.1).find((q) => q.type === 'clash')
      return { won: e?.type === 'clash' ? e.won : null, me: armor - s.armor, him: r.hpMax - r.hp }
    }
    expect(clash(60, 50)).toEqual({ won: 1, me: 0, him: 1 })
    expect(clash(45, 60)).toEqual({ won: -1, me: 1, him: 0 })
    expect(clash(50, 50)).toEqual({ won: 0, me: 0, him: 0 })
  })
  it('他别过来时站着不动会吃亏，迎着撞回去能赢', () => {
    const side = (steer: number) => {
      // 作势的时候就已经在往他那边打方向了
      const { s } = duel({ v: 50, foe: 50, ds: 0, x: laneX(1) + 3.2, move: 'side', vx: steer * 11 })
      const e = run(s, 0.8, { ...idle, steer, throttle: 1 }).find((q) => q.type === 'clash')
      return e?.type === 'clash' ? e.won : null
    }
    expect(side(0)).toBe(-1)
    expect(side(1)).toBe(1)
  })
  it('一下撞不死，撞到没命才飞出去，还给你修一格车', () => {
    const { s, o, r } = duel({ v: 60, foe: 50, ds: 0 })
    s.armor = 1
    const seen: string[] = []
    for (let i = 0; i < 9 && !o.fly; i++) {
      o.s = s.s
      o.x = s.x + 1.4
      s.v = 60
      o.v = 50
      r.cool = 0
      for (const e of run(s, 0.02)) seen.push(e.type + ('stage' in e ? e.stage : ''))
    }
    expect(seen.filter((t) => t === 'clash').length).toBe(r.hpMax)
    expect(seen).toContain('rivalko')
    expect(s.armor).toBe(2)
  })
  it('动手前一定先有预兆，留出至少 0.4 秒', () => {
    let hits = 0
    for (let seed = 1; seed < 14; seed++) {
      const s = new Sim(u, seed)
      s.startDay(4)
      s.turns = []
      let warned = -9
      for (let k = 0; k < 60 * 45 && !s.dead; k++) {
        s.armor = 9
        s.storm = 150
        for (const o of s.vehicles) if (!o.rival) o.x = 40 // 只看对手
        const moving = s.vehicles.some((o) => o.rival?.move && o.rival.move.wind <= 0)
        s.step(1 / 60, { ...idle, throttle: 1 })
        for (const e of s.drain()) {
          if (e.type === 'windup') warned = s.time
          if (e.type === 'clash' && moving) {
            hits++
            expect(s.time - warned).toBeGreaterThan(0.4)
          }
        }
      }
    }
    expect(hits).toBeGreaterThan(5)
  })
})

describe('沙暴', () => {
  const caught = () => {
    const s = new Sim(u, 3)
    s.startDay(1)
    s.turns = []
    s.spawnAt = 1e9
    s.vehicles = []
    s.rivalsLeft = 0
    s.storm = 0.1
    s.v = 20
    s.nitro = 0
    return s
  }
  it('追上先被吞进去，几秒后才输', () => {
    const s = caught()
    for (let i = 0; i < 60 * 12 && !s.dead; i++) {
      s.v = 20
      s.step(1 / 60, idle)
    }
    expect(s.dead).toBe('storm')
    expect(s.time).toBeGreaterThan(CFG.storm.swallow - 0.2)
    expect(s.events.map((e) => e.type)).toContain('swallow')
  })
  it('踩油门喷氮气冲得出来，有奖励', () => {
    const s = caught(),
      e = run(s, 5, { ...idle, throttle: 1, boost: true }).map((q) => q.type)
    expect(s.dead).toBeNull()
    expect(e).toContain('escape')
  })
})

describe('路段和刷分', () => {
  it('第一天普通，之后相邻不重样，大桥不排连续弯', () => {
    for (let seed = 1; seed < 50; seed++) {
      const route = planRoute(seed, CFG.day.count),
        p = planStretch(seed, route)
      expect(p[0]).toBe('mixed')
      for (let i = 1; i < p.length; i++) {
        expect(p[i]).not.toBe(p[i - 1])
        if (route[i] === 'bridge') expect(p[i]).not.toBe('bends')
      }
      expect(new Set(p).size).toBeGreaterThan(2)
    }
  })
  it('「流星」点一下松一下刷不了连击', () => {
    const s = new Sim(u, 5),
      by = (habit: 'night' | 'burst') => ({ member: u.friends[0]!, habit, level: 1 })
    s.setPassengers([by('night'), by('burst')])
    s.startDay(0)
    s.rivalsLeft = 0
    for (let i = 0; i < 60 * 6; i++) {
      s.vehicles = []
      s.step(1 / 60, { ...idle, boost: i % 8 < 2 })
    }
    expect(s.combo).toBeLessThan(5)
  })
  it('选人时背景里开的那段不算分', () => {
    const s = new Sim(u, 6)
    s.startDay(0)
    run(s, 30)
    s.fresh()
    s.startDay(0, 'roll')
    expect([s.score, s.nitro, s.time, s.near, s.bestCombo]).toEqual([0, CFG.nitro.start, 0, 0, 0])
  })
})
