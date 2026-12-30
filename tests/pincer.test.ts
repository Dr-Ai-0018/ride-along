import { describe, expect, it } from 'vitest'
import { CFG } from '../src/game/config'
import { DIFFICULTY, type Difficulty } from '../src/game/difficulty'
import { makeRival, settle } from '../src/game/rival'
import { Sim } from '../src/game/sim'
import type { GameEvent, Vehicle } from '../src/game/types'
import { demoUsage } from '../src/game/usage'

const u = demoUsage()
/** 空的直路，两个对手已经一左一右贴着你。 */
function pair(level: Difficulty, seed = 1, team: 'pincer' | 'box' = 'pincer') {
  const s = new Sim(u, seed)
  s.rules = DIFFICULTY[level]
  s.setPassengers([])
  s.startDay(0)
  s.turns = []
  s.spawnAt = 1e9
  s.rivalsLeft = 0
  s.x = 0
  if (s.rules.team.includes(team)) s.team = team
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

describe('一前一后', () => {
  /** 前后各一个，已经在你这条道上。react 秒后往旁边让，或者不动。 */
  const box = (dodge: boolean, level: Difficulty = 'extreme') => {
    const s = pair(level, 1, 'box')
    s.vehicles.forEach((o, i) => {
      Object.assign(o, { x: 0, s: s.s + (i ? -14 : 14) })
      o.rival!.nitro = 80
    })
    const seen: string[] = []
    let at = 1e9
    for (let i = 0; i < 240; i++) {
      const go = dodge && s.time > at + 0.35 && Math.abs(s.x) < 3.6
      s.step(1 / 60, { steer: go ? 1 : 0, throttle: 0.5, boost: false })
      for (const e of s.drain()) {
        if (e.type === 'box') at = s.time
        seen.push(e.type)
      }
      if (s.time > at + 2.4) break
    }
    return seen
  }
  it('变道躲开，他俩追尾；站着不动要吃亏', () => {
    const out = box(true)
    expect(out).toContain('box')
    expect(out).toContain('sandwich')
    expect(out).not.toContain('hit')
    const stay = box(false)
    expect(stay).toContain('hit')
    expect(stay).not.toContain('sandwich')
  })
  it('普通和以下不会前后夹', () => {
    for (const level of ['kids', 'easy', 'normal'] as const) expect(box(false, level)).not.toContain('box')
  })
})

describe('车速讲理', () => {
  it('没喷氮气就跑不过自己的极速，加速也不会比你的车猛', () => {
    for (const level of ['normal', 'hell'] as const)
      for (let seed = 1; seed < 9; seed++) {
        const s = new Sim(u, seed)
        s.rules = DIFFICULTY[level]
        s.startDay(3)
        s.pedal = 1
        const was = new Map<number, { v: number; fuel: number; on: boolean }>()
        for (let k = 0; k < 60 * 40 && !s.dead; k++) {
          s.armor = 9
          s.storm = 150
          s.step(1 / 60, { steer: 0, throttle: 1, boost: k % 600 < 150 })
          s.drain()
          for (const o of s.vehicles) {
            const r = o.rival,
              p = was.get(o.id)
            if (!r || o.fly) continue
            const top = r.engine + s.pace * CFG.speed.perDay
            if (p && r.cool <= 0 && !r.boosting) {
              expect(o.v).toBeLessThanOrEqual(Math.max(top, p.v) + 1e-3)
              expect(o.v - p.v).toBeLessThanOrEqual(CFG.speed.accel / 60 + 1e-6)
            }
            if (p?.on && r.boosting) expect(r.nitro).toBeLessThanOrEqual(p.fuel)
            was.set(o.id, { v: o.v, fuel: r.nitro, on: r.boosting })
          }
        }
      }
  })
  it('喷氮气一直跑，能把没气的对手甩掉', () => {
    const s = pair('normal')
    s.vehicles.splice(1)
    const o = s.vehicles[0]!
    o.rival!.gas = 0
    for (let i = 0; i < 60 * 14 && o.rival!.state === 'race'; i++) {
      s.nitro = 100
      s.storm = 150
      s.turns = []
      s.step(1 / 60, { steer: 0, throttle: 1, boost: true })
    }
    expect(s.beaten).toBe(1)
  })
})

describe('地狱的对手撞得开路', () => {
  const run = (level: Difficulty, kind: 'car' | 'truck', nitro: number) => {
    const s = pair(level)
    s.vehicles.splice(1)
    const o = s.vehicles[0]!
    Object.assign(o, { x: 5.4, s: s.s - 60, v: 60, lane: 3, toLane: 3 })
    Object.assign(o.rival!, { gas: 0, itch: 99, nitro, state: 'chase' })
    // 四条道都堵上，躲不开
    const wall = [-5.4, -1.8, 1.8, 5.4].map((x, i): Vehicle => ({
      ...o,
      id: 9100 + i,
      kind,
      x,
      lane: i,
      toLane: i,
      s: s.s - 25,
      v: 20,
      rival: undefined,
    }))
    s.vehicles.push(...wall)
    let bash = 0,
      spent = true
    for (let i = 0; i < 90; i++) {
      s.invulnerable = 9
      s.step(1 / 60, { steer: 0, throttle: 1, boost: false })
      for (const e of s.drain())
        if (e.type === 'bash') {
          bash++
          spent = o.rival!.boosting
        }
    }
    return { bash, spent }
  }
  it('喷着氮气撞飞小车，没气就过不去，货车撞不开', () => {
    expect(run('hell', 'car', 90).bash).toBeGreaterThan(0)
    expect(run('hell', 'car', 90).spent).toBe(true)
    expect(run('hell', 'truck', 90).bash).toBe(0)
    expect(run('extreme', 'car', 90).bash).toBeGreaterThan(0)
    expect(run('extreme', 'truck', 90).bash).toBe(0)
    expect(run('hard', 'car', 90).bash).toBe(0)
  })
  it('撞翻对手多一格车况，极难和地狱才有；别的难度不超上限', () => {
    for (const [level, most] of [
      ['hell', 2],
      ['extreme', 3],
      ['hard', DIFFICULTY.hard.armor],
      ['normal', 3],
    ] as const) {
      const s = pair(level)
      s.armor = s.armorMax = DIFFICULTY[level].armor
      for (const o of s.vehicles) settle(s, o.rival!, 'ko')
      expect(s.armor).toBe(most)
    }
  })
  it('两招之间隔得开', () => {
    for (let seed = 1; seed < 7; seed++) {
      const s = new Sim(u, seed)
      s.rules = DIFFICULTY.hell
      s.startDay(3)
      let end = -99,
        busy = false
      for (let k = 0; k < 60 * 60 && !s.dead; k++) {
        s.armor = 9
        s.storm = 150
        s.step(1 / 60, { steer: 0, throttle: 1, boost: k % 500 < 120 })
        s.drain()
        const on = s.vehicles.some((o) => o.rival?.move && !o.fly)
        if (on && !busy) expect(s.time - end).toBeGreaterThan(DIFFICULTY.hell.lull - 0.1)
        if (!on && busy) end = s.time
        busy = on
      }
    }
  })
})

describe('高难度咬得更紧', () => {
  it('地狱的对手贴着别的车超过去会攒氮气，普通的不会', () => {
    const fuel = (level: Difficulty) => {
      const s = pair(level)
      s.vehicles.splice(1)
      const o = s.vehicles[0]!
      Object.assign(o, { x: -3.2, s: s.s + 15 })
      Object.assign(o.rival!, { gas: 0, itch: 99, stun: 0 })
      s.vehicles.push({ ...o, id: 9100, x: -1, s: o.s + 2, v: 20, rival: undefined })
      for (let i = 0; i < 60; i++) {
        s.step(1 / 60, { steer: 0, throttle: 1, boost: false })
        if (o.rival!.boosting) break
      }
      return o.rival!.nitro
    }
    expect(fuel('hell') - 6 * DIFFICULTY.hell.gas).toBeGreaterThan(5)
    expect(fuel('normal')).toBeLessThan(7)
  })
  it('追上以后，地狱比得更久，落后更远才算甩掉', () => {
    const { normal, extreme, hell } = DIFFICULTY
    for (const k of ['race', 'gone', 'engine'] as const) {
      expect(extreme[k]).toBeGreaterThan(normal[k])
      expect(hell[k]).toBeGreaterThan(extreme[k])
    }
    // 地狱白给的氮气少，差的靠漂移补
    expect(hell.gas).toBeGreaterThan(normal.gas)
  })
})

describe('单人堵路', () => {
  const block = (level: Difficulty, steer: number) => {
    const s = pair(level)
    s.vehicles.splice(1)
    const o = s.vehicles[0]!
    Object.assign(o, { x: 0, s: s.s + 14 })
    Object.assign(o.rival!, { plan: 'block', itch: 0 })
    const seen: string[] = []
    let at = 1e9
    for (let i = 0; i < 300; i++) {
      s.step(1 / 60, {
        steer: s.time > at + 0.35 && Math.abs(s.x) < 3.6 ? steer : 0,
        throttle: 0,
        boost: false,
      })
      for (const e of s.drain()) {
        if (e.type === 'windup') at = s.time
        seen.push(e.type === 'clash' && e.braked ? 'braked' : e.type)
      }
      if (s.time > at + 1.6) break
    }
    return seen
  }
  it('先堵着，亮灯，再急刹；让开没事，不让就追尾', () => {
    expect(block('normal', 0)).toEqual(expect.arrayContaining(['crowd', 'windup', 'braked', 'hit']))
    expect(block('normal', 1)).toContain('windup')
    expect(block('normal', 1)).not.toContain('hit')
  })
  it('简单档只堵路，不急刹', () => {
    const seen = block('easy', 0)
    expect(seen).toContain('crowd')
    expect(seen).not.toContain('windup')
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
