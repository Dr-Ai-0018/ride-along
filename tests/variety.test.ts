import { describe, expect, it, vi } from 'vitest'
import { CFG } from '../src/game/config'
import { clockAt, clockText, goldenMultiplier, isNight } from '../src/game/daylight'
import { Sim } from '../src/game/sim'
import { planRoute } from '../src/game/themes'
import { SIZE } from '../src/game/types'
import { demoUsage } from '../src/game/usage'

const u = demoUsage(),
  idle = { steer: 0, throttle: 0, boost: false }

describe('每把都不一样', () => {
  it('场景顺序会变：相邻两天不重样，前三天三种都走到', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed < 60; seed++) {
      const r = planRoute(seed, CFG.day.count)
      expect(r.length).toBe(CFG.day.count)
      for (let i = 1; i < r.length; i++) expect(r[i]).not.toBe(r[i - 1])
      expect(new Set(r.slice(0, 3)).size).toBe(3)
      seen.add(r.join())
    }
    expect(seen.size).toBeGreaterThan(10)
  })
  it('换一颗种子，弯道和车流都换掉；弯互不重叠', () => {
    const shape = (seed: number) => {
      const s = new Sim(u, seed)
      s.startDay(0)
      s.step(1 / 60, idle)
      for (let i = 1; i < s.turns.length; i++)
        expect(s.turns[i]!.s).toBeGreaterThan(s.turns[i - 1]!.s + s.turns[i - 1]!.len)
      return JSON.stringify([s.turns.map((t) => [t.s, t.k]), s.vehicles.map((v) => [v.s, v.lane])])
    }
    expect(new Set(Array.from({ length: 40 }, (_, i) => shape(i + 1))).size).toBe(40)
  })
})

describe('不穿模', () => {
  it('AI 车互相不穿：跟车、变道、对手、玩家慢下来的时候都一样', () => {
    const bad: string[] = []
    let most = 0
    for (let seed = 1; seed < 13; seed++) {
      const s = new Sim(u, seed)
      s.startDay(seed % 5)
      for (let k = 0; k < 60 * 60; k++) {
        s.invulnerable = 0
        s.armor = 3
        s.storm = 150
        // 忽快忽慢，还会撞上去
        s.step(1 / 60, { ...idle, throttle: k % 900 < 200 ? -1 : 1, steer: Math.sin(k / 70) > 0.8 ? 1 : 0 })
        most = Math.max(most, s.vehicles.length)
        const v = s.vehicles.filter((o) => !o.fly)
        for (let i = 0; i < v.length; i++)
          for (let j = i + 1; j < v.length; j++) {
            const a = v[i]!,
              b = v[j]!
            if (
              Math.abs(a.s - b.s) < SIZE[a.kind].l + SIZE[b.kind].l - 0.05 &&
              Math.abs(a.x - b.x) < SIZE[a.kind].w + SIZE[b.kind].w - 0.05
            )
              bad.push(`${seed}/${k} ${a.kind}${a.rival ? '对手' : ''} ${b.kind}${b.rival ? '对手' : ''}`)
          }
      }
    }
    expect(most).toBeGreaterThan(8)
    expect([bad.length, bad.slice(0, 6)]).toEqual([0, []])
  }, 20000)
  it('撞上货车也不会从它中间穿过去', () => {
    for (const x of [-5.4, -1.8, 1.8, 5.4]) {
      const s = new Sim(u, 2)
      s.startDay(0)
      s.turns = []
      s.x = x
      s.armor = 9
      const truck = {
        id: 1,
        kind: 'truck' as const,
        lane: 0,
        toLane: 0,
        x: x + 0.3,
        s: s.s + 30,
        v: 15,
        want: 15,
        tint: 0,
        signal: 0,
        passed: true,
        wasAhead: true,
        fly: null,
      }
      for (let k = 0; k < 60 * 8; k++) {
        s.vehicles = [truck]
        s.storm = 150
        s.step(1 / 60, { ...idle, throttle: 1, steer: Math.sign(truck.x - s.x) })
        if (k > 90) {
          const deep = Math.min(
            SIZE.truck.w + CFG.car.halfW - Math.abs(truck.x - s.x),
            SIZE.truck.l + CFG.car.halfL - Math.abs(truck.s - s.s),
          )
          expect(deep).toBeLessThan(0.6)
        }
      }
    }
  })
})

describe('从深夜开到天亮', () => {
  it('钟点过站不断，车流仍从第一格开始', () => {
    const s = new Sim(u, 8)
    const times = [0, 3, 6, 9, 12.5, 16.5, 19, 23]
    times.forEach((time, i) => {
      expect(clockAt(i)).toBe(time)
      if (i) expect(clockAt(i - 1e-7)).toBeCloseTo(time, 5)
    })
    s.startDay(2)
    expect([s.clock, s.hour]).toEqual([6, 0])
    expect([5.99, 6, 18.49, 18.5].map(isNight)).toEqual([true, false, false, true])
    expect([5.99, 6, 12.5].map(clockText)).toEqual(['05:50', '06:00', '12:30'])
  })

  it('两次金色时刻含起点，不含终点', () => {
    for (const [from, to] of [
      [5 + 40 / 60, 7],
      [17, 18 + 20 / 60],
    ] as const) {
      expect([from - 0.001, from, to - 0.001, to].map(goldenMultiplier)).toEqual([1, 1.3, 1.3, 1])
    }
  })

  it('金色时刻进场提示一次，过站后倍率接着算', () => {
    const s = new Sim(u, 8)
    s.weatherPick = 'clear'
    s.startDay(1)
    const enter = () => {
      s.s = s.dayStart + s.dayLength * (8 / 9) - 0.1
      s.step(1 / 60, idle)
      return s.drain().filter((e) => e.type === 'golden')
    }
    expect(enter()).toHaveLength(1)
    expect(enter()).toHaveLength(0)
    s.startDay(2, 'roll')
    expect(s.stake).toBeCloseTo((1 + 2 * CFG.stake.perDay) * 1.3)
  })

  it('日出先于过站，只奖一次，首页和跳段不奖', () => {
    const s = new Sim(u, 8)
    const cross = (preview = false) => {
      s.startDay(1)
      s.armor = 1
      s.s = s.dayStart + s.dayLength - 0.1
      s.far = s.s
      s.step(1 / 60, idle, preview)
      return s.drain().map((e) => e.type)
    }
    expect(cross(true)).not.toContain('sunrise')
    expect(cross().filter((type) => type === 'sunrise' || type === 'dayEnd')).toEqual(['sunrise', 'dayEnd'])
    expect([s.armor, s.nitro]).toEqual([2, CFG.nitro.max])
    expect(s.score).toBeGreaterThan(800)
    expect(cross()).not.toContain('sunrise')
    s.fresh()
    s.startDay(2)
    s.step(1 / 60, idle)
    expect(s.sawSunrise).toBe(false)
  })

  it('旧纪录从零次日出算起，选人过站后仍能看到横幅，结算记一次', async () => {
    const old = { runs: 3, km: 20, beaten: 1, escapes: 2, far: 3, last: 100 }
    const saved = new Map([['nc:career', JSON.stringify(old)]])
    vi.stubGlobal('localStorage', { getItem: saved.get.bind(saved), setItem: saved.set.bind(saved) })
    try {
      const { useGame, live, startRun, choose, advance, exitHighway } = await import('../src/session')
      const get = useGame.getState
      expect(get().career).toEqual({ ...old, sunrises: 0 })
      startRun()
      choose(null)
      const gate = () => {
        const s = live.sim
        s.s = s.dayStart + s.dayLength - 1
        s.v = 40
        advance(0.001)
      }
      gate()
      advance(0.05)
      choose(null)
      gate()
      advance(0.05)
      choose(get().offers[0]!)
      advance(0.05)
      expect(get().day).toBe(2)
      expect(get().sunrise?.points).toBeGreaterThan(0)
      gate()
      advance(0.05)
      exitHighway()
      expect(get().result?.sawSunrise).toBe(true)
      expect(JSON.parse(saved.get('nc:career')!)).toMatchObject({ runs: 4, sunrises: 1 })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
