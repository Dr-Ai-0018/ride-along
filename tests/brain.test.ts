import { describe, expect, it } from 'vitest'
import { ACTS, SEES, checkBrain, forward, look, netBrain, type BrainFile } from '../src/game/brain'
import { CFG } from '../src/game/config'
import { DIFFICULTY } from '../src/game/difficulty'
import { makeRng } from '../src/game/rng'
import { Sim } from '../src/game/sim'
import { demoUsage } from '../src/game/usage'
import { DEFAULTS, GIVES, PARTS, ROAD, Road, SLOTS, STATS, TAKES } from '../train/env'

const file = (seed = 1, hidden = 8): BrainFile => {
  const r = makeRng(seed),
    layer = (inputs: number, outputs: number) => ({
      inputs,
      outputs,
      w: Array.from({ length: inputs * outputs }, () => r() - 0.5),
      b: Array.from({ length: outputs }, () => r() - 0.5),
    })
  return {
    format: 'ride-brain',
    version: 1,
    layers: [layer(SEES.length, hidden), layer(hidden, ACTS.length + 2)],
  }
}

describe('脑子文件', () => {
  it('好的收下，坏的说清楚哪里坏', () => {
    expect(checkBrain(file())).toBeNull()
    expect(checkBrain(null)).toContain('不是')
    expect(checkBrain({ ...file(), layers: [] })).toContain('层数')
    const a = file()
    a.layers[0]!.w[3] = NaN
    expect(checkBrain(a)).toContain('坏数')
    const b = file()
    b.layers[1]!.b.pop()
    expect(checkBrain(b)).toContain('偏置')
    const c = file()
    c.layers.pop()
    expect(checkBrain(c)).toContain('输出')
  })
  it('按行排的权重，中间 tanh，最后一层不压', () => {
    const f: BrainFile = {
      format: 'ride-brain',
      version: 1,
      layers: [
        { inputs: 2, outputs: 2, w: [1, 2, -1, 0.5], b: [0, 1] },
        { inputs: 2, outputs: 1, w: [3, -2], b: [0.25] },
      ],
    }
    const y = forward(f, new Float32Array([0.5, -1]))
    expect(y[0]).toBeCloseTo(3 * Math.tanh(-1.5) - 2 * Math.tanh(0) + 0.25, 5)
  })
})

/** 每个动作都乱来一遍，规矩一条都不能破。 */
describe('装了脑子也得守规矩', () => {
  it('不超速、没气不喷、作势时间不缩、两招隔得开、一次只有一个人单独动手', () => {
    const used = new Set<string>(),
      kinds = new Set<string>()
    for (let seed = 1; seed < 9; seed++) {
      const s = new Sim(demoUsage(), seed),
        r = makeRng(seed)
      s.rules = DIFFICULTY.hell
      // 一个主意坚持一两秒，才占得到位置
      let hold = 0,
        want: [number, number] = [0, 0]
      s.brain = {
        every: 0.1,
        choose(_, o) {
          if (hold-- <= 0) {
            hold = 10 + r() * 25
            want = [Math.floor(r() * ACTS.length), r() < 0.7 ? 1 : 0]
          }
          used.add(ACTS[want[0]]!)
          expect(look(s, o).every((x) => Number.isFinite(x) && Math.abs(x) <= 3)).toBe(true)
          return want
        },
      }
      s.startDay(3)
      const was = new Map<number, { v: number; nitro: number }>()
      let end = -99
      const live = new Set<number>()
      for (let t = 0; t < 45; t += 1 / 60) {
        s.armor = 9
        s.storm = 150
        s.step(1 / 60, { steer: Math.sin(t), throttle: 1, boost: t % 9 < 1.5, drift: false })
        s.drain()
        for (const o of s.vehicles) {
          const q = o.rival,
            p = was.get(o.id)
          if (!q || o.fly) continue
          const top = q.engine + s.pace * CFG.speed.perDay
          if (p && !q.boosting) expect(o.v).toBeLessThanOrEqual(Math.max(top, p.v) + 0.01)
          expect(o.v).toBeLessThanOrEqual(
            Math.max(CFG.speed.boost + s.pace * CFG.speed.perDay, p?.v ?? 999) + 0.01,
          )
          if (p && p.nitro <= 0 && q.nitro <= 0) expect(q.boosting).toBe(false)
          was.set(o.id, { v: o.v, nitro: q.nitro })
          if (q.move && !live.has(o.id)) {
            kinds.add(q.move.kind)
            if (!live.size) expect(s.time - end).toBeGreaterThan(s.rules.lull - 0.05)
            else expect(q.move.team).toBe(true)
            const least = { side: 0.4, rear: 0.5, block: 0.9, wall: 0.35 }[q.move.kind]
            expect(q.move.wind).toBeGreaterThan(least)
            live.add(o.id)
          }
          if (!q.move && live.delete(o.id)) end = s.time
        }
        for (const id of live) if (!s.vehicles.some((o) => o.id === id && !o.fly)) live.delete(id)
      }
    }
    expect(used.size).toBe(ACTS.length)
    expect(kinds.size).toBeGreaterThanOrEqual(3)
  })
  it('同一条路、同一个脑子，跑两遍一模一样', () => {
    const run = () => {
      const r = new Road({ ...DEFAULTS, armor: 6 }, 3, netBrain({ ...file(5), temperature: 1 }))
      return r.whole(new Float32Array(GIVES))
    }
    expect(run()).toEqual(run())
  })
})

describe('训练环境', () => {
  const at = (slot: number, k: number) => slot * (SEES.length + 2 + PARTS.length) + k
  for (const player of ['bot', 'agent'] as const)
    it(`${player} 开车：一步步走，数都正常，会结束会重开`, () => {
      const road = new Road({ ...DEFAULTS, player, from: 6, armor: 3 }, 1),
        out = new Float32Array(GIVES),
        r = makeRng(2),
        over = SLOTS * at(1, 0) + ROAD.length + 5
      road.first(out)
      if (player === 'bot') expect(out[at(0, SEES.length)]! + out[at(1, SEES.length)]!).toBeGreaterThan(0)
      let overs = 0,
        dones = 0,
        near = 0
      for (let k = 0; k < 6000 && (overs < 4 || dones < 4); k++) {
        const a = new Int8Array(TAKES)
        for (const i of [0, 1]) {
          a[i * 2] = Math.floor(r() * ACTS.length)
          a[i * 2 + 1] = r() < 0.6 ? 1 : 0
        }
        a.set([Math.floor(r() * 3) - 1, 1, 0, 0], SLOTS * 2)
        road.step(a, out)
        expect(out.every(Number.isFinite)).toBe(true)
        for (const i of [0, 1]) {
          dones += out[at(i, SEES.length + 1)]!
          near += out[at(i, SEES.length + 2)]!
          // 没有对手的位置全是 0
          if (!out[at(i, SEES.length)])
            expect(out.slice(at(i, 0), at(i, SEES.length)).every((x) => !x)).toBe(true)
        }
        overs += out[over]!
        if (out[over]) expect(out[over + 1 + STATS.indexOf('seconds')]).toBeGreaterThan(0)
      }
      expect(overs).toBeGreaterThan(0)
      expect(dones).toBeGreaterThan(0)
      expect(near).toBeGreaterThan(0)
    })
})
