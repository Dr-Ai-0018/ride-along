import { CFG, ROAD_HALF, laneX } from './config'
import { clamp } from './rng'
import { STRETCH } from './stretch'
import { SIZE, type Kind, type Vehicle } from './types'
import type { Sim } from './sim'

// 车流：出车、变道、让行。

export function pullOut(sim: Sim, ramp: boolean) {
  sim.v = CFG.ramp.speed
  sim.vx = 0
  sim.storm = CFG.storm.max
  sim.calmUntil = sim.s + CFG.ramp.length // 起步这一段沙暴先不追，留时间换挡
  if (ramp) {
    sim.rampEnd = sim.s + CFG.ramp.length
    sim.x = ROAD_HALF + CFG.ramp.width / 2 - 0.2
    sim.merged = false
  }
  // 主路上本来就有车，会从旁边开过去。
  for (let i = 0; i < 5; i++) {
    const lane = ramp ? i % CFG.lanes : [0, 3, 0, 2, 3][i]!
    sim.vehicles.push({
      id: sim.nextId++,
      kind: i === 3 ? 'van' : 'car',
      lane,
      toLane: lane,
      x: laneX(lane),
      s: sim.s - 14 - i * 19,
      v: 27 + sim.luck() * 5,
      want: 27 + sim.luck() * 6,
      tint: sim.luck(),
      signal: 0,
      passed: true,
      wasAhead: false,
      fly: null,
    })
  }
}

/** 车流阵型：同一段路上的车不是撒豆子，而是一拨一拨的。 */
export interface Flock {
  type: 'convoy' | 'pack' | 'dash'
  left: number
  lane: number
  v: number
}
/** 出一拨新阵型；返回要先空出多少米。 */
function gather(sim: Sim, r: () => number) {
  const q = r()
  if (q > 0.17) return 0
  const lane = Math.floor(r() * CFG.lanes)
  if (q < 0.05) sim.flock = { type: 'convoy', left: 2 + Math.floor(r() * 2), lane, v: 17 + r() * 4 }
  else if (q < 0.095) sim.flock = { type: 'pack', left: 3 + Math.floor(r() * 3), lane, v: 21 + r() * 5 }
  else if (q < 0.13) sim.flock = { type: 'dash', left: 2 + Math.floor(r() * 2), lane, v: 33 + r() * 4 }
  else return 55 + r() * 80
  return 0
}

/** 会包夹的一对正在追你：前面少放车，他们挤得过来，你也有地方退。 */
const paired = (sim: Sim) =>
  sim.rules.team.length > 0 &&
  sim.vehicles.filter((o) => o.rival && !o.fly && o.rival.state !== 'done').length > 1

export function spawn(sim: Sim) {
  const T = CFG.traffic
  while (sim.spawnAt < sim.s + T.ahead && (sim.waiting || sim.spawnAt < sim.dayStart + sim.dayLength - 60)) {
    const p = clamp((sim.spawnAt - sim.dayStart) / sim.dayLength, 0, 0.999),
      busy = sim.traffic[Math.floor(p * 24)] ?? 0
    const perKm =
        (T.base + (T.peak - T.base) * busy + sim.day * T.perDay) *
        STRETCH[sim.stretch].dense *
        sim.rules.traffic *
        (paired(sim) ? CFG.pincer.thin : 1),
      r = sim.rng
    if (!sim.flock) {
      const open = gather(sim, r)
      if (open) {
        sim.spawnAt += open
        continue
      }
    }
    const f = sim.flock,
      k = r(),
      kind: Kind =
        f?.type === 'convoy'
          ? 'truck'
          : f?.type === 'dash'
            ? 'car'
            : k < sim.rules.truck
              ? 'truck'
              : k < sim.rules.truck + 0.19
                ? 'van'
                : 'car'
    const recent = sim.vehicles.filter(
      (v) => Math.abs(v.s - sim.spawnAt) < T.minGap + SIZE[v.kind].l + (kind === 'truck' ? 3 : 0),
    )
    const free = Array.from({ length: CFG.lanes }, (_, i) => i).filter(
      (l) => !recent.some((v) => v.lane === l || v.toLane === l),
    )
    // 永远至少留一条空车道，路不会被堵死。
    if (free.length > 1) {
      const lane =
        f?.type === 'convoy' && free.includes(f.lane) ? f.lane : free[Math.floor(r() * free.length)]!
      // 金色出租车：位置每把都不一样，只顶替普通小车，不改变路况难度。
      const gold = kind === 'car' && !f && sim.spawnAt >= sim.nextGold
      if (gold) {
        sim.nextGold = sim.spawnAt + CFG.gold.gap + sim.luck() * CFG.gold.spread
        sim.events.push({ type: 'goldAhead', x: laneX(lane) })
      }
      const mood = temper(kind, lane, r(), sim.sky.pace)
      if (f) {
        mood.want = f.v + r() * 1.5
        mood.v = mood.want * sim.sky.pace
        mood.hasty = f.type === 'dash'
      }
      sim.vehicles.push({
        id: sim.nextId++,
        gold,
        kind,
        lane,
        toLane: lane,
        x: laneX(lane),
        s: sim.spawnAt,
        ...mood,
        tint: r(),
        look: r(),
        signal: 0,
        passed: false,
        wasAhead: true,
        fly: null,
      })
    }
    const near = f ? { convoy: 30 + r() * 12, pack: 17 + r() * 11, dash: 20 + r() * 16 }[f.type] : 0
    let breath = 0
    if (f && --f.left <= 0) {
      sim.flock = null
      breath = 12 + r() * 36 // 一拨过去，喘口气
    }
    // 急弯里车少一些，留出漂移的地方。
    sim.spawnAt +=
      breath +
      (near || (1000 / perKm) * (0.5 + r())) /
        (Math.abs(sim.turnAt(sim.spawnAt)) > 0.0035 ? CFG.turn.traffic : 1)
  }
}

/** 车速各不相同：左边快、右边慢，货车最慢，还有急性子会钻缝超车。 */
function temper(kind: Kind, lane: number, k: number, pace: number) {
  const v = kind === 'truck' ? 17 + k * 6 : 20 + (CFG.lanes - 1 - lane) * 2 + k * 8
  return { v: v * pace, want: v, hasty: kind === 'car' && k > 0.72 }
}

/** 两车首尾之间至少留这么多。 */
const ROOM = 0.8
/** 横着挪过去会不会蹭到旁边的车。 */
export const beside = (sim: Sim, o: Vehicle, x: number) =>
  sim.vehicles.some(
    (q) =>
      q !== o &&
      !q.fly &&
      Math.abs(q.s - o.s) < SIZE[q.kind].l + SIZE[o.kind].l + ROOM &&
      Math.abs(q.x - x) < SIZE[q.kind].w + SIZE[o.kind].w + 0.2 &&
      Math.abs(q.x - x) < Math.abs(q.x - o.x),
  )

export function moveTraffic(sim: Sim, dt: number) {
  for (const o of sim.vehicles) {
    if (o.rival && !o.fly) continue
    const want = (o.want ?? 0) * sim.sky.pace
    if (o.fly) {
      const f = o.fly
      f.t += dt
      f.vy -= 22 * dt
      f.y = Math.max(0, f.y + f.vy * dt)
      f.rot += f.spin * dt
      o.x += f.vx * dt
      // 矮的时候护栏挡得住，飞得高就越过去，落在路边的绿化带里。
      const wall = ROAD_HALF + (f.y < 1.1 && Math.abs(o.x) < ROAD_HALF + 1.2 ? 0.5 : 8)
      if (Math.abs(o.x) > wall && o.x * f.vx > 0) f.vx *= -0.3
      o.s += o.v * dt
      continue
    }
    // 前车：正在变道的，两条车道都要看。取最近的一辆。
    let lead: Vehicle | undefined,
      room = 14
    for (const q of sim.vehicles) {
      if (q === o || q.fly || q.s <= o.s) continue
      if (
        q.lane !== o.lane &&
        q.toLane !== o.lane &&
        ((o.signal > 0 && !q.rival) || (q.lane !== o.toLane && q.toLane !== o.toLane)) &&
        Math.abs(q.x - o.x) > SIZE[q.kind].w + SIZE[o.kind].w + 0.1
      )
        continue
      const d = q.s - o.s - SIZE[q.kind].l - SIZE[o.kind].l
      if (d < Math.max(room, 0) && d < (lead ? room : 14 + Math.max(0, o.v - q.v) * 0.8)) {
        lead = q
        room = d
      }
    }
    // 也会给玩家让：你慢的时候，后车会刹住而不是撞上来。
    const mine =
      sim.s > o.s &&
      Math.min(Math.abs(o.x - sim.x), Math.abs(laneX(o.toLane) - sim.x)) <
        SIZE[o.kind].w + CFG.car.halfW + 0.25 &&
      sim.s - o.s < 12 + SIZE[o.kind].l + Math.max(0, o.v - sim.v) * 0.9
    if (mine && sim.v < o.v) o.v = Math.max(0, sim.v - 1, o.v - 28 * dt)
    else if (lead && lead.v < o.v) o.v = Math.max(lead.v, o.v - (room < 6 ? 30 : 9) * dt)
    else if (want && o.v < want) o.v = Math.min(want, o.v + 3 * dt)
    else if (want && sim.sky.pace < 1) o.v = Math.max(want, o.v - 3 * dt) // 天气差，大家都放慢
    const stuck = mine && !!want && sim.v < want - 6,
      held = stuck || (!!lead && !!want && want > lead.v + 1.5)
    // 再怎么急也不会开进前车里。
    if (lead && o.v * dt > room - ROOM) {
      o.v = Math.min(o.v, lead.v)
      o.s += Math.max(0, Math.min(o.v * dt, room - ROOM + lead.v * dt))
    } else o.s += o.v * dt
    if (o.signal > 0) {
      o.signal -= dt
      if (o.signal <= 0) o.signal = 0
    } else if (
      o.lane === o.toLane &&
      o.kind !== 'truck' &&
      sim.whim() < dt * (0.03 + sim.day * 0.012 + (held && o.hasty ? 0.9 : held ? 0.12 : 0))
    ) {
      const l = o.lane + (sim.whim() < 0.5 ? -1 : 1),
        gap = o.s - sim.s
      // 贴脸的车不会突然变道；变道前先打灯。
      if (
        l >= 0 &&
        l < CFG.lanes &&
        (gap > 55 || gap < (stuck ? -8 : -14)) &&
        !sim.vehicles.some((q) => q !== o && (q.lane === l || q.toLane === l) && Math.abs(q.s - o.s) < 16)
      ) {
        o.toLane = l
        o.signal = 0.9
      }
    }
    if (o.lane !== o.toLane && o.signal === 0) {
      const tx = laneX(o.toLane),
        step = clamp(tx - o.x, -2.6 * dt, 2.6 * dt)
      // 旁边忽然有车就缩回去，不硬挤。
      if (!beside(sim, o, o.x + step)) o.x += step
      else [o.lane, o.toLane] = [o.toLane, o.lane]
      if (Math.abs(tx - o.x) < 0.02) {
        o.x = tx
        o.lane = o.toLane
      }
    }
  }
  sim.vehicles = sim.vehicles.filter(
    (o) =>
      o.s > sim.s - (o.rival ? (o.rival.state === 'done' ? 60 : 1e6) : o.want && sim.v < 32 ? 110 : 45) &&
      o.s < sim.s + 520 &&
      !(o.fly && o.fly.t > 2.6),
  )
}
