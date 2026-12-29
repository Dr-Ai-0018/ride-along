import { makeRival } from '../src/game/rival'
import { describe, expect, it } from 'vitest'
import { CFG, ROAD_HALF, laneX } from '../src/game/config'
import { Sim } from '../src/game/sim'
import type { Input } from '../src/game/types'
import { assignHabits, dayTraffic, demoUsage } from '../src/game/usage'

const idle: Input = { steer: 0, throttle: 0, boost: false }
const u = demoUsage(),
  member = (i: number) => u.friends[i]!

describe('用量只改变风格，不换优势', () => {
  it('用量放大十倍，习惯和路况都不变', () => {
    const big = {
      ...u,
      friends: u.friends.map((f) => ({ ...f, hours: f.hours.map((d) => d.map((v) => v * 10)) })),
    }
    expect(assignHabits(big.friends)).toEqual(assignHabits(u.friends))
    dayTraffic(big, 2).forEach((v, h) => expect(v).toBeCloseTo(dayTraffic(u, 2)[h]!, 9))
  })
  it('四个朋友各有一种习惯，没数据的人也有', () => {
    const none = u.friends.map((f, i) =>
      i === 0 ? { ...f, hours: f.hours.map((d) => d.map(() => 0)), heavyShare: 0 } : f,
    )
    expect(new Set(assignHabits(u.friends).values()).size).toBe(4)
    expect(assignHabits(none).get(member(0).id)).toBeDefined()
  })
  it('狂发请求也不会多得氮气罐，自己的请求不算', () => {
    const run = (spam: boolean) => {
      const s = new Sim(u, 3)
      s.startDay(0)
      let n = 0,
        live = 0
      while (!s.events.some((e) => e.type === 'dayEnd')) {
        if (spam) {
          s.liveRequest(member(1))
          s.liveRequest(u.me)
        }
        s.vehicles = []
        s.storm = 200
        s.step(1 / 60, idle)
        for (const e of s.events)
          if (e.type === 'delivery') {
            n++
            if (e.live) live++
            expect(e.from.id).not.toBe('me')
          }
        s.events = s.events.filter((e) => e.type === 'dayEnd')
      }
      return { n, live }
    }
    const quiet = run(false),
      spam = run(true)
    expect(quiet).toEqual({ n: CFG.cans.perDay, live: 0 })
    expect(spam.n).toBe(quiet.n)
    expect(spam.live).toBeGreaterThan(0)
  })
})

describe('驾驶规则', () => {
  const withCar = (kind: 'car' | 'truck', x: number) => {
    const s = new Sim(u, 1)
    s.startDay(0)
    s.x = laneX(1)
    s.vehicles = [
      {
        id: 1,
        kind,
        lane: 1,
        toLane: 1,
        x,
        s: s.s + 12,
        v: 20,
        tint: 0,
        signal: 0,
        passed: false,
        wasAhead: true,
        fly: null,
      },
    ]
    return s
  }
  const go = (s: Sim, i: Input, t = 1.5) => {
    for (let k = 0; k < t * 60; k++) {
      s.vehicles = s.vehicles.filter((v) => v.id === 1)
      s.step(1 / 60, i)
    }
    return s.drain().map((e) => e.type)
  }
  it('平时追尾掉车况，冲刺能撞飞小车', () => {
    const a = withCar('car', laneX(1))
    expect(go(a, idle)).toContain('hit')
    expect(a.armor).toBe(2)
    const b = withCar('car', laneX(1))
    expect(go(b, { ...idle, boost: true }, 0.8)).toContain('smash')
    expect(b.armor).toBe(3)
  })
  it('冲刺撞卡车仍会受伤，除非有重装乘客', () => {
    expect(go(withCar('truck', laneX(1)), { ...idle, boost: true }, 0.7)).toContain('hit')
    const s = withCar('truck', laneX(1))
    s.setPassengers([{ member: member(3), habit: 'heavy', level: 1 }])
    expect(go(s, { ...idle, boost: true }, 0.7)).toContain('smash')
  })
  it('贴身超车得分并攒氮气，离得远不算', () => {
    const s = withCar('car', laneX(1) + 2.4),
      n = s.nitro
    expect(go(s, idle)).toContain('near')
    expect(s.nitro).toBeGreaterThan(n + 5)
    expect(go(withCar('car', laneX(1) + 7), idle)).not.toContain('near')
  })
  it('连击奖金断了才入账，撞车就没了', () => {
    const chain = () => {
      const s = new Sim(u, 1)
      s.startDay(0)
      s.combo = 12
      s.comboLeft = 0.05
      s.pot = 400
      return s
    }
    const a = chain(),
      from = a.score
    a.vehicles = []
    const e = go(a, idle, 0.2)
    expect(e).toContain('bank')
    expect(a.score - from).toBeGreaterThan(400 * 1.5)
    expect(a.combo).toBe(0)
    expect(go(a, idle, 0.2)).not.toContain('bank')
    const b = chain()
    b.comboLeft = 9
    b.vehicles = withCar('car', laneX(1)).vehicles
    b.vehicles[0]!.s = b.s + 5
    b.x = laneX(1)
    const f = go(b, idle, 0.3)
    expect(f).toContain('lost')
    expect(f).not.toContain('bank')
    expect(b.pot).toBe(0)
  })
  it('从两车夹缝穿过算穿针，同侧两辆不算', () => {
    const pair = (second: number) => {
      const s = withCar('car', laneX(1) + 2.4)
      s.vehicles.push({ ...s.vehicles[0]!, x: laneX(1) + second, s: s.s + 14 })
      return go(s, idle)
    }
    expect(pair(-2.4)).toContain('thread')
    expect(pair(2.4)).not.toContain('thread')
  })
  it('金色出租车只顶替小车，不改变路况', () => {
    const road = (luck: number) => {
      const s = new Sim(u, 9, [], luck)
      s.startDay(1)
      const seen = new Map<number, string>()
      let gold = 0
      for (let k = 0; k < 60 * 50; k++) {
        s.invulnerable = 1
        s.storm = 150
        s.x = 0
        s.step(1 / 60, idle)
        for (const v of s.vehicles)
          if (!seen.has(v.id)) {
            seen.set(v.id, v.kind)
            if (v.gold) {
              gold++
              expect(v.kind).toBe('car')
            }
          }
      }
      return { n: seen.size, gold }
    }
    const a = road(1),
      b = road(2)
    expect(a.gold).toBeGreaterThan(0)
    expect(a.gold).toBeLessThan(7)
    expect(Math.abs(a.n - b.n)).toBeLessThan(4)
  })
  it('乘客的目标达成只赏一次，换一段路重新提', () => {
    const s = withCar('truck', laneX(1))
    s.setPassengers([{ member: member(3), habit: 'heavy', level: 1 }])
    expect(s.quest).toBeNull()
    s.startDay(0)
    expect(s.quest).toMatchObject({ need: 1, got: 0, done: false })
    s.vehicles = withCar('truck', s.x).vehicles
    s.vehicles[0]!.s = s.s + 12
    expect(go(s, { ...idle, boost: true }, 0.7).filter((t) => t === 'quest')).toHaveLength(1)
    expect(s.quest!.done).toBe(true)
    s.startDay(1)
    expect(s.quest!.done).toBe(false)
  })
  it('匝道收窄会把车并入主路，不扣车况', () => {
    const s = new Sim(u, 1)
    s.startDay(0, true)
    expect(s.x).toBeGreaterThan(ROAD_HALF)
    const seen: string[] = []
    for (let k = 0; k < 60 * 12; k++) {
      s.vehicles = []
      s.step(1 / 60, idle)
      seen.push(...s.drain().map((e) => e.type))
    }
    expect(seen).toContain('merge')
    expect(s.x).toBeLessThan(ROAD_HALF)
    expect(s.armor).toBe(3)
  })
  it('起步慢的时候，后车会让，不会追尾', () => {
    for (let seed = 1; seed < 9; seed++) {
      const s = new Sim(u, seed)
      s.startDay(1, true)
      for (let k = 0; k < 60 * 6; k++) {
        s.vehicles = s.vehicles.filter((v) => v.s < s.s + 8)
        s.storm = 150
        s.v = 14
        s.step(1 / 60, idle)
      }
      expect(s.armor).toBe(3)
    }
  })
  const rig = (gearbox: Sim['gearbox'], v = 0) => {
    const s = new Sim(u, 1)
    s.startDay(0)
    s.turns = []
    s.gearbox = gearbox
    s.v = v
    const run = (i: Partial<Input>, t: number, each?: () => void) => {
      for (let k = 0; k < t * 60; k++) {
        s.vehicles = []
        s.storm = 150
        s.step(1 / 60, { ...idle, ...i })
        each?.()
      }
      return s.drain()
    }
    return { s, run }
  }
  it('手动挡：踩离合才能换，绿区升挡有奖励，挡位限制最高速', () => {
    const { s, run } = rig('manual', 5)
    run({ throttle: 1 }, 3)
    expect(s.v).toBeLessThan(CFG.gears.max[0]! + 0.5)
    s.shift(1)
    expect(s.gear).toBe(1)
    expect(run({}, 0.6)).toContainEqual({ type: 'grind', why: 'clutch' })
    run({ throttle: 1 }, 1)
    run({ clutch: true }, 0.05)
    s.shift(1)
    expect(s.gear).toBe(2)
    expect(run({}, 0.1)).toContainEqual({ type: 'shift', perfect: true, gear: 2 })
    run({ clutch: true }, 0.2)
    s.shift(1)
    expect(s.drain()).toContainEqual({ type: 'shift', perfect: false, gear: 3 })
  })
  it('离合一直踩着只会慢慢滑停，任何挡位、任何车速都不会倒着走', () => {
    for (const v of [0, 3, 14, 43, 80])
      for (const throttle of [-1, 0, 1]) {
        const { s, run } = rig('manual', v)
        run({ clutch: true, throttle }, 0.5, () => expect(s.v).toBeGreaterThanOrEqual(0))
        if (throttle >= 0) expect(s.v).toBeGreaterThanOrEqual(Math.max(0, v - 1))
        run({ clutch: true, throttle }, 9, () => expect(s.v).toBeGreaterThanOrEqual(0))
      }
  })
  it('自动挡：从倒挡到六挡全覆盖，刹停后先停一下再倒', () => {
    const { s, run } = rig('auto', 43),
      seen = new Set<number>()
    run({ throttle: -1 }, 1.6, () => expect(s.v).toBeGreaterThanOrEqual(0))
    expect(s.v).toBe(0)
    run({ throttle: -1 }, 3, () => seen.add(s.gear))
    expect(s.v).toBeCloseTo(-CFG.gears.reverse)
    expect(s.gear).toBe(-1)
    run({ throttle: 1 }, 9, () => seen.add(s.gear))
    expect([...seen].sort()).toEqual([-1, 1, 2, 3, 4, 5, 6])
    expect(s.v).toBeGreaterThan(61)
    run({}, 3)
    expect(s.v).toBeGreaterThan(42)
    expect(s.v).toBeLessThan(46)
  })
  it('手自一体：不用离合，能挂倒挡，掉速自己降挡，来回换挡刷不了奖励', () => {
    const { s, run } = rig('semi', 13)
    s.shift(1)
    expect(s.gear).toBe(2)
    expect(run({}, 0.2)).toContainEqual({ type: 'shift', perfect: true, gear: 2 })
    s.shift(-1)
    run({}, 0.2)
    s.v = 13
    s.shift(1)
    expect(run({}, 0.2)).toContainEqual({ type: 'shift', perfect: false, gear: 2 })
    s.gear = 5
    s.v = 20
    run({}, 0.1)
    expect(s.gear).toBeLessThan(5)
    run({ throttle: -1 }, 2)
    expect([s.v, s.gear]).toEqual([0, 1])
    s.shift(-1)
    expect(s.gear).toBe(-1)
    run({}, 1)
    expect(s.v).toBe(0)
    run({ throttle: 1 }, 2)
    expect(s.v).toBeCloseTo(-CFG.gears.reverse)
    s.shift(1)
    expect(s.drain()).toContainEqual({ type: 'grind', why: 'moving' })
  })
  it('手动挡能从六挡一路降到空挡和倒挡，跑着挂倒挡会打齿', () => {
    const { s, run } = rig('manual', 40)
    s.gear = 1
    run({ clutch: true }, 0.05)
    s.shift(-1)
    expect(s.gear).toBe(0)
    run({ clutch: true }, 0.2)
    s.shift(-1)
    expect(s.gear).toBe(0)
    expect(s.drain()).toContainEqual({ type: 'grind', why: 'moving' })
    run({ throttle: -1 }, 2)
    run({ clutch: true }, 0.05)
    s.shift(-1)
    expect(s.gear).toBe(-1)
  })
  it('手刹只管停车，不会变成漂移', () => {
    const { s, run } = rig('auto', 43)
    run({ handbrake: true }, 2.5, () => expect(s.v).toBeGreaterThanOrEqual(0))
    expect(s.v).toBe(0)
    run({}, 3)
    expect(s.v).toBeGreaterThan(30)
    expect(s.drift).toBe(0)
    run({ handbrake: true, steer: 1 }, 0.3)
    expect(s.drift).toBe(0)
  })
  it('漂移键：按住并打方向才漂，松开立刻收；只按键不打方向什么都不会发生', () => {
    const { s, run } = rig('auto', 50)
    s.x = -5
    const free = rig('auto', 50)
    run({ drift: true }, 0.5)
    free.run({}, 0.5)
    expect([s.drift, s.v]).toEqual([0, free.s.v])
    s.v = 50
    s.nitro = 20
    s.combo = 3
    s.comboLeft = 0.1
    run({ drift: true, steer: 1 }, 0.5)
    expect(s.drift).toBe(1)
    expect(s.combo).toBe(3)
    expect(s.nitro).toBeGreaterThan(22)
    expect(run({ steer: 1 }, 1 / 60).map((e) => e.type)).toContain('drift')
    expect(s.drift).toBe(0)
  })
  /** 一条长急弯，车在路中间。 */
  const corner = (v: number, k = 0.005) => {
    const { s, run } = rig('auto', v)
    s.turns = [{ s: s.s, len: 260, k }]
    s.x = 0
    return { s, run }
  }
  it('急弯：巡航能稳住，冲太快会被甩到外侧蹭护栏掉速，但不扣车况', () => {
    for (const k of [0.005, -0.005]) {
      const a = corner(43, k)
      expect(a.run({ steer: Math.sign(k) }, 2).map((e) => e.type)).not.toContain('scrape')
      expect(a.s.x * Math.sign(k)).toBeGreaterThan(0)
      const b = corner(80, k)
      b.s.nitro = 100
      expect(b.run({ boost: true }, 2)).toContainEqual({ type: 'scrape', side: -Math.sign(k) })
      expect(b.s.x * Math.sign(k)).toBeLessThan(-5)
      expect(b.s.boosting).toBe(false)
      expect(b.s.armor).toBe(3)
    }
  })
  it('弯里按住漂移：不蹭墙、攒氮气，松开立刻收，每个弯给一次漂亮出弯', () => {
    for (const k of [0.005, -0.005]) {
      const { s, run } = corner(58, k),
        steer = Math.sign(k),
        D = { steer, drift: true }
      s.nitro = 10
      run({ steer }, 0.4)
      run(D, 0.1)
      expect(s.drift).toBe(steer)
      run(D, 1.2)
      run({ drift: true }, 0.3)
      expect(s.drift).toBe(steer)
      expect(s.nitro).toBeGreaterThan(35)
      const v = s.v,
        out = run({ steer }, 1 / 60)
      expect(s.drift).toBe(0)
      expect(out).toContainEqual({ type: 'drift', points: expect.any(Number), exit: true })
      expect(s.v).toBeGreaterThan(v + 4)
      run(D, 1)
      expect(run({ steer }, 0.1).filter((e) => e.type === 'drift' && e.exit)).toEqual([])
      const w = corner(58, k)
      w.run({ steer: -steer, drift: true }, 0.3)
      expect(w.s.drift).toBe(0)
    }
  })
  it('提前按住也行，出弯自动结算；一直按着能连过 S 弯，两个弯各给一次', () => {
    const { s, run } = rig('auto', 60)
    s.turns = [
      { s: s.s + 20, len: 130, k: 0.005 },
      { s: s.s + 180, len: 130, k: -0.005 },
    ]
    s.x = 0
    let exits = 0,
      t = 0
    while (s.s < s.turns[1]!.s + 160 && t++ < 900) {
      const near = s.turns.find((q) => q.s + q.len > s.s)
      exits += run({ drift: true, steer: near ? (near.s > s.s ? 0 : Math.sign(near.k)) : 0 }, 1 / 60).filter(
        (e) => e.type === 'drift' && e.exit,
      ).length
    }
    expect(exits).toBe(2)
    expect(s.drift).toBe(0)
  })
  it('弯道同一天每次都一样，不会压到收费站', () => {
    for (let day = 0; day < 7; day++) {
      const a = new Sim(u, 5),
        b = new Sim(u, 5, [], 99)
      a.startDay(day, true)
      b.startDay(day, true)
      expect(a.turns).toEqual(b.turns)
      expect(a.turns.length).toBeGreaterThan(3)
      for (const q of a.turns) expect(q.s + q.len).toBeLessThan(a.dayStart + a.dayLength - 150)
      if (day % 3 === 2) expect(a.turns.every((q) => Math.abs(q.k) < 0.0035)).toBe(true)
    }
  })
  it('来回倒车刷不了里程分，车停着也横移不了', () => {
    const { s, run } = rig('auto', 0)
    run({ throttle: 1 }, 3)
    let far = 0
    run({ throttle: -1 }, 5, () => {
      far = Math.max(far, s.s)
    })
    const score = s.score
    expect(s.s).toBeLessThan(far - 10)
    run({ throttle: 1 }, 1)
    expect(s.s).toBeLessThan(far)
    expect(s.score).toBe(score)
    s.v = 0
    s.vx = 0
    const x = s.x
    run({ handbrake: true, steer: 1 }, 1)
    expect(s.x).toBe(x)
  })
  it('停在路上时后车会刹住，再从旁边绕过去，不会撞上来', () => {
    for (let seed = 1; seed < 9; seed++) {
      const s = new Sim(u, seed)
      s.startDay(1, true)
      s.x = 0
      for (let k = 0; k < 60 * 15; k++) {
        s.vehicles = s.vehicles.filter((v) => v.s < s.s + 200)
        s.storm = 150
        s.step(1 / 60, { ...idle, handbrake: true })
      }
      expect(s.armor).toBe(3)
      expect(s.v).toBe(0)
    }
  })
  it('过站不停车：选人时自己往前开不撞车，选完车速、车流、里程都接得上', () => {
    for (let seed = 1; seed < 7; seed++) {
      const s = new Sim(u, seed)
      s.startDay(0)
      for (let k = 0; k < 60 * 5; k++) {
        s.invulnerable = 1
        s.step(1 / 60, idle)
      }
      const score = s.score,
        storm = s.storm
      for (let k = 0; k < 60 * 25; k++) {
        s.glide(1 / 60)
        for (const o of s.vehicles)
          expect(!o.fly && Math.abs(o.x - s.x) < 1.6 && Math.abs(o.s - s.s) < 3.5).toBe(false)
      }
      expect([s.score, s.storm]).toEqual([score, storm])
      const at = s.s,
        cars = s.vehicles.filter((o) => !o.rival).length
      s.drain()
      s.startDay(1, 'roll')
      expect(s.s).toBe(at)
      expect(s.v).toBeGreaterThanOrEqual(CFG.scene.glide * 0.85)
      expect(s.vehicles.length).toBe(cars)
      s.step(1 / 60, idle)
      for (const o of s.vehicles.slice(cars)) expect(o.s - s.s).toBeGreaterThan(250)
    }
  })
  it('场景按位置换：城市进山、山里出来都有隧道，大桥回城市没有', () => {
    const s = new Sim(u, 1)
    s.startDay(0)
    const seen: string[] = []
    for (let d = 1; d < 5; d++) {
      s.startDay(d, 'roll')
      seen.push(`${s.zone.from}>${s.zone.to}${s.zone.half ? ' 隧道' : ''}`)
      expect(s.themeHere).toBe(s.zone.from)
      s.s = s.zone.at + 1
      expect(s.themeHere).toBe(s.zone.to)
      expect(s.inTunnel).toBe(s.zone.half > 0)
    }
    expect(seen).toEqual(['city>mountain 隧道', 'mountain>bridge 隧道', 'bridge>city', 'city>mountain 隧道'])
  })
  it('起步匝道上风暴先不追', () => {
    const s = new Sim(u, 1)
    s.startDay(0, true)
    const at = s.storm
    for (let k = 0; k < 60 * 5; k++) {
      s.vehicles = []
      s.step(1 / 60, { ...idle, throttle: -1 })
    }
    expect(s.storm).toBe(at)
  })
  it('对手会追上来开比，慢慢开会输，冲刺撞飞他算赢', () => {
    const duel = (fast: boolean) => {
      const s = new Sim(u, 4)
      s.startDay(0)
      const out: string[] = []
      for (let k = 0; k < 60 * 60 && !out.includes('win') && !out.includes('lose'); k++) {
        s.vehicles = s.vehicles.filter((v) => v.rival)
        s.storm = 150
        if (fast) {
          s.nitro = 100
          s.x = 6
        }
        s.invulnerable = 0
        s.step(1 / 60, { ...idle, throttle: 1, boost: fast && out.includes('race') })
        for (const e of s.drain()) {
          if (e.type === 'rival') out.push(e.stage)
          if (e.type === 'hit') out.push('hit')
        }
        if (out.includes('ko')) return 'win'
      }
      return out.join()
    }
    expect(duel(false)).toMatch(/coming,race,(win|lose)$/)
    expect(duel(true)).toMatch(/win$/)
  })
  it('一直慢慢开会被风暴追上', () => {
    const s = new Sim(u, 1)
    s.startDay(0)
    for (let k = 0; k < 60 * 40 && !s.dead; k++) {
      s.vehicles = []
      s.step(1 / 60, { ...idle, throttle: -1 })
    }
    expect(s.dead).toBe('storm')
  })
  it('同一颗种子是同一条路', () => {
    const f = () => {
      const s = new Sim(u, 9)
      s.startDay(2)
      return (s.step(1 / 60, idle), s.vehicles.map((v) => [v.kind, v.lane, Math.round(v.s)]))
    }
    expect(f()).toEqual(f())
  })
})

describe('一局结束和比赛结算', () => {
  const car = (s: Sim, extra: object) =>
    ({
      id: 9001,
      kind: 'car',
      lane: 1,
      toLane: 1,
      x: s.x,
      s: s.s + 2,
      v: 10,
      tint: 0,
      signal: 0,
      passed: true,
      wasAhead: true,
      fly: null,
      ...extra,
    }) as Sim['vehicles'][number]
  it('撞毁那一刻不再捡罐子，风暴也不会改写死因', () => {
    const s = new Sim(u, 3)
    s.startDay(0)
    s.armor = 1
    s.storm = 0.01
    s.v = 20
    s.vehicles = [car(s, {})]
    s.cans = [{ id: 9002, x: s.x, s: s.s, from: member(0), live: false, taken: false }]
    s.step(1 / 60, idle)
    expect(s.dead).toBe('crash')
    expect(s.events.filter((e) => e.type === 'dead')).toHaveLength(1)
    expect(s.events.some((e) => e.type === 'can')).toBe(false)
  })
  it('你无敌时和对手碰上，不会一下把他撞没，你也不掉车况', () => {
    const s = new Sim(u, 3)
    s.startDay(0)
    s.invulnerable = 1
    s.vehicles = [car(s, { rival: { ...makeRival(s), finish: s.s + 900, state: 'race' }, v: s.v + 9 })]
    s.step(1 / 60, idle)
    expect(s.events.some((e) => e.type === 'clash')).toBe(true)
    expect([s.vehicles[0]!.fly, s.armor]).toEqual([null, 3])
  })
})
