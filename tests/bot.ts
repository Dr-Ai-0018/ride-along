import { CFG, ROAD_HALF, laneX, type VehicleType } from '../src/game/config'
import { DIFFICULTY, type Difficulty } from '../src/game/difficulty'
import { makeOffers, seat, type Passenger } from '../src/game/passengers'
import { makeRng } from '../src/game/rng'
import { Sim } from '../src/game/sim'
import type { WeatherPick } from '../src/game/weather'
import { SIZE, type GameEvent } from '../src/game/types'
import { assignHabits, demoUsage } from '../src/game/usage'

/** 开一局到底；机器人怎么开见 driveBot。 */
export function playBot(
  seed: number,
  react: number,
  useNitro = true,
  drifts = react < 0.5,
  weather: WeatherPick = 'drizzle',
  vehicle: VehicleType = 'fuel',
  level: Difficulty = 'normal',
  /** 想数点什么就从这里听。 */
  hear: (e: GameEvent, sim: Sim) => void = () => {},
) {
  const sim = new Sim(demoUsage(), seed)
  sim.vehicle = vehicle
  sim.rules = DIFFICULTY[level]
  sim.weatherPick = weather
  const run = driveBot(sim, seed, react, useNitro, drifts)
  for (;;) {
    const { done, value } = run.next()
    if (done) return { sim, days: value }
    for (const e of value) hear(e, sim)
  }
}
/** 会犯错的机器人：每隔 react 秒才看一次路，用来粗略模拟不同水平的人。每走 1/60 秒停一下，把这一步的事交出来。 */
export function* driveBot(
  sim: Sim,
  seed: number,
  react: number,
  useNitro = true,
  drifts = react < 0.5,
  /** 从第几段开始，0 是第一段。 */ from = 0,
): Generator<GameEvent[], number> {
  const usage = demoUsage(),
    habits = assignHabits(usage.friends),
    r = makeRng(seed + 5)
  const roster: Passenger[] = usage.friends.map((m) => ({ member: m, habit: habits.get(m.id)!, level: 1 }))
  let seated: Passenger[] = [],
    day = from,
    days = 0,
    think = 0,
    tx = sim.x,
    boost = false,
    // 看见对手作势，过一个反应时间才应对；side 0 是从后面来。
    alarm = { at: 1e9, until: -1, side: 0 },
    // 被两个人夹：急刹
    squeezed = { at: 1e9, until: -1 }
  const pick = () => {
    const o = makeOffers(roster, seated, r)
    if (o.length) seated = seat(seated, o[Math.floor(r() * o.length)]!)
    sim.setPassengers(seated)
  }
  pick()
  sim.startDay(from, true)
  for (let i = 0; i < 60 * 900 && !sim.dead; i++) {
    think -= 1 / 60
    if (think <= 0) {
      think = react * (0.7 + r() * 0.6)
      let best = -1e9
      for (let l = 0; l < CFG.lanes; l++)
        for (const off of [-0.8, 0, 0.8]) {
          const x = Math.max(-ROAD_HALF + 1.2, Math.min(ROAD_HALF - 1.2, laneX(l) + off))
          let v = -Math.abs(x - sim.x) * 0.6 + (Math.abs(x - tx) < 0.1 ? 4 : 0)
          const at = (t: number) =>
            sim.x + Math.sign(x - sim.x) * Math.min(Math.abs(x - sim.x), Math.max(0, t - 0.08) * 11)
          for (const o of sim.vehicles) {
            if (o.fly || (sim.boosting && o.kind !== 'truck')) continue
            const rel = Math.max(4, sim.v - o.v),
              reach = SIZE[o.kind].l + 2.6,
              t0 = Math.max(0, (o.s - sim.s - reach) / rel),
              t1 = (o.s - sim.s + reach) / rel
            if (t1 < 0 || t0 > 2.6) continue
            for (const q of [t0, (t0 + t1) / 2, t1])
              for (const ox of o.lane === o.toLane ? [o.x] : [o.x, laneX(o.toLane)])
                if (Math.abs(at(q) - ox) < SIZE[o.kind].w + 1.15) {
                  v -= 80 / (t0 + 0.3)
                  break
                }
          }
          for (const c of sim.cans) if (c.s > sim.s && Math.abs(c.x - x) < 1) v += 6
          if (v > best) {
            best = v
            tx = x
          }
        }
      const turn = sim.nextTurn,
        hard = !!turn?.sharp && turn.away < 90
      boost =
        useNitro &&
        !hard &&
        (sim.nitro > 70 || (boost && sim.nitro > 5) || (sim.storm < 70 && sim.nitro > 15))
    }
    const d = tx - sim.x,
      turn = sim.nextTurn,
      inside = turn?.dir ?? 0,
      slide = drifts && !!turn?.sharp && turn.away === 0 && Math.abs(sim.k) > 0.002 && sim.v > 30
    const dodge = sim.time > alarm.at && sim.time < alarm.until
    sim.step(1 / 60, {
      drift: slide && !dodge,
      steer: dodge
        ? alarm.side || (sim.x > 0 ? -1 : 1) // 旁边来的迎上去，后面来的让开
        : slide
          ? d * inside > -0.6 || !sim.drift
            ? inside
            : 0
          : Math.max(-1, Math.min(1, d * 1.6 - sim.vx * 0.06)),
      // 要自己踩油门时一直踩着，急弯里收着踩，别掉到太慢
      throttle:
        sim.time > squeezed.at && sim.time < squeezed.until
          ? -1
          : sim.rules.coast === null
            ? sim.storm < 120 && !sim.nextTurn?.sharp
              ? 1
              : 0
            : !sim.nextTurn?.sharp || sim.v < CFG.speed.cruise
              ? 1
              : 0,
      boost: boost && sim.time > squeezed.until,
    })
    const events = sim.drain()
    yield events
    for (const e of events) {
      if (e.type === 'windup')
        alarm = { at: sim.time + react * (0.7 + r() * 0.6), until: sim.time + 1.25, side: e.side }
      if (e.type === 'box')
        alarm = { at: sim.time + react * (0.7 + r() * 0.6), until: sim.time + 1.6, side: 0 }
      if (e.type === 'pincer') squeezed = { at: sim.time + react * (0.7 + r() * 0.6), until: sim.time + 1.5 }
      if (e.type === 'dayEnd') {
        days++
        if (++day >= CFG.day.count) return days
        pick()
        for (let k = 0; k < 90; k++) sim.glide(1 / 60)
        sim.startDay(day, 'roll')
      }
    }
  }
  return days
}
