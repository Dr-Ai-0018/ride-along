import { asideLead, asideX } from './pincer'
import { CFG, ROAD_HALF, laneX } from './config'
import { STRETCH } from './stretch'
import { clamp } from './rng'
import { SIZE, type Rival, type Vehicle } from './types'
import { beside } from './traffic'
import { addCombo, award } from './scoring'
import type { Sim } from './sim'

// 对手：追上来，比到终点。每个都是随机拼出来的，越往后命越多、越凶。

const COLORS = ['#b06bff', '#ff4d5e', '#4dffb0', '#ffd23d', '#ff8a2b', '#46c8ff', '#f2f4f7', '#ff6fc0'],
  PLATE = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

/** 一眼能懂的提示：他最拿手什么。 */
export const tagOf = (r: Rival) =>
  r.ram >= r.gas && r.ram >= r.corner ? '爱撞人' : r.gas >= r.corner ? '氮气足' : '弯里快'

export function makeRival(sim: Sim): Rival {
  const r = sim.luck,
    // 三样本事分同一份点数，所以各有长短；总点数随天数涨。
    w = [r() + 0.15, r() + 0.15, r() + 0.15],
    sum = w[0]! + w[1]! + w[2]!,
    points = 1.05 + Math.min(1, sim.pace / 6) * 1.15,
    part = (i: number) => Math.min(1, (w[i]! / sum) * points),
    hp = CFG.rival.hp + Math.floor(sim.day / 2) + (r() < 0.3 ? 1 : 0)
  return {
    name: PLATE[Math.floor(r() * PLATE.length)]! + '·' + String(Math.floor(r() * 10000)).padStart(4, '0'),
    color: COLORS[Math.floor(r() * COLORS.length)]!,
    finish: 0,
    state: 'chase',
    hp,
    hpMax: hp,
    ram: part(0),
    gas: part(1),
    corner: part(2),
    nitro: 55,
    boosting: false,
    stun: 0,
    cool: 0,
    itch: 3 + r() * 2 + Math.max(0, 1.5 - sim.day), // 头两天的来得慢半拍
    move: null,
    push: 0,
    aside: 0,
  }
}

function enter(sim: Sim, lane: number, back: number) {
  const rival = makeRival(sim)
  sim.vehicles.push({
    id: sim.nextId++,
    kind: 'car',
    lane,
    toLane: lane,
    x: laneX(lane),
    s: sim.s - back,
    v: sim.v + 9,
    tint: 0,
    look: sim.luck(),
    signal: 0,
    passed: true,
    wasAhead: false,
    rival,
    fly: null,
  })
  sim.events.push({
    type: 'rival',
    stage: 'coming',
    name: rival.name,
    color: rival.color,
    tag: tagOf(rival),
    points: 0,
  })
}

/** 动手：先作势，再扑。作势那一下就是给你躲的时间。 */
function attack(sim: Sim, o: Vehicle, r: Rival, dt: number, lead: number) {
  const m = r.move
  if (m) {
    if (m.wind > 0) m.wind -= dt
    else if ((m.go -= dt) <= 0) {
      r.move = null
      r.itch = 3.4 - r.ram * 1.5 + sim.luck()
    }
    return
  }
  if (sim.rules.tame || r.aside) return
  r.itch -= dt
  if (r.itch > 0 || r.state !== 'race' || r.stun > 0 || sim.invulnerable > 0 || sim.inTunnel || !sim.merged)
    return
  // 会包夹的难度里，一次只许一个人动手，免得躲了这个撞那个。
  if (sim.rules.pincer && sim.vehicles.some((q) => q !== o && !q.fly && q.rival?.move)) return
  const wide = sim.x - o.x,
    wind = 0.62 - Math.min(1, sim.pace / 6) * 0.2
  if (Math.abs(lead) < 3.4 && Math.abs(wide) > 2.1 && Math.abs(wide) < 5.6)
    r.move = { kind: 'side', wind, go: 0.75, dir: Math.sign(wide) }
  else if (lead < -7 && lead > -24 && Math.abs(wide) < 2.2 && r.nitro > 25 && r.ram > 0.4)
    r.move = { kind: 'rear', wind: wind + 0.15, go: 1.3, dir: 0 }
  else return
  sim.events.push({ type: 'windup', side: r.move.kind === 'side' ? -r.move.dir : 0 })
}

export function driveRival(sim: Sim, dt: number) {
  const R = CFG.rival,
    end = sim.dayStart + sim.dayLength
  if (sim.rivalsLeft > 0 && sim.s >= sim.rivalAt && sim.merged) {
    if (sim.s + R.race + 160 >= end) sim.rivalsLeft = 0
    else if (!sim.vehicles.some((o) => o.rival && o.rival.state !== 'done' && !o.fly)) {
      const lane = sim.x > 0 ? 0 : CFG.lanes - 1
      enter(sim, lane, R.behind)
      sim.rivalsLeft--
      // 后几天会两个一起来。
      if (sim.day >= sim.rules.pairFrom && sim.rivalsLeft > 0 && sim.luck() < sim.rules.pair) {
        enter(sim, lane ? 2 : 1, R.behind + 16)
        sim.rivalsLeft--
      }
    }
  }
  for (const o of sim.vehicles) {
    const r = o.rival
    if (!r || o.fly) continue
    r.stun = Math.max(0, r.stun - dt)
    r.cool = Math.max(0, r.cool - dt)
    const lead = o.s - sim.s
    attack(sim, o, r, dt, lead)
    const m = r.move,
      rear = m?.kind === 'rear' && m.wind <= 0,
      block = (x: number) => {
        let d = 90
        for (const q of sim.vehicles)
          if (q !== o && !q.fly && Math.abs(q.x - x) < SIZE[q.kind].w + 1.15 && q.s > o.s - 7)
            d = Math.min(d, q.s - o.s - SIZE[q.kind].l - 2.2 - Math.max(0, o.v - q.v) * 0.5)
        if (!rear && Math.abs(sim.x - x) < 2.1 && sim.s > o.s - 7) d = Math.min(d, sim.s - o.s - 5)
        return d
      }
    // 想动手的会凑到你旁边那条道上，和你并排。
    const hunt = r.state === 'race' && r.itch < 1.6 && r.stun <= 0 && Math.abs(lead) < 30 && r.ram > 0.22
    let best = o.toLane,
      score = -1e9
    for (let l = 0; l < CFG.lanes; l++) {
      const off = Math.abs(laneX(l) - sim.x),
        v =
          Math.min(60, block(laneX(l))) -
          Math.abs(laneX(l) - o.x) * 2.2 +
          (l === o.toLane ? 7 : 0) +
          (hunt && off > 2.2 && off < 5.6 ? 14 : 0) -
          (r.aside ? Math.abs(laneX(l) - asideX(sim, r)) * 5 : 0)
      if (v > score) {
        score = v
        best = l
      }
    }
    const lim = ROAD_HALF - 1.1
    let step = clamp(
      (r.aside && Math.abs(lead) < 16 && block(asideX(sim, r)) > 14 ? asideX(sim, r) : laneX(best)) - o.x,
      -8 * dt,
      8 * dt,
    )
    if (r.stun > 0) step = 0
    else if (m?.kind === 'side') step = m.wind > 0 ? -m.dir * 0.9 * dt : m.dir * R.lunge * dt
    else if (rear) step = clamp(sim.x - o.x, -3 * dt, 3 * dt)
    // 平时蹭到你就让，动手的时候不让。
    const brushing =
      !m &&
      Math.abs(lead) < 5.2 &&
      Math.abs(o.x + step - sim.x) < 2.15 &&
      Math.sign(step) === Math.sign(sim.x - o.x)
    if (brushing) step = 0
    step += r.push * dt
    r.push *= Math.exp(-dt * 4)
    o.toLane = best
    o.lane = best
    const x = clamp(o.x + step, -lim, lim)
    if (!beside(sim, o, x)) o.x = x

    // 氮气：落后、被甩开、或者要从后面怼你时喷；弯急就收。
    const bendy = Math.abs(sim.turnAt(o.s + 20)) > 0.0035,
      room = rear ? 90 : block(o.x)
    if (r.boosting) {
      r.nitro -= 34 * dt
      if (r.nitro <= 0 || r.stun > 0 || (!rear && (lead > 22 || room < 26 || bendy || m))) r.boosting = false
    } else {
      r.nitro = Math.min(100, r.nitro + (3 + r.gas * 9) * dt)
      if (
        r.state === 'race' &&
        r.stun <= 0 &&
        (rear || (r.nitro > 45 && lead < 3 && room > 50 && !bendy && !hunt))
      )
        r.boosting = true
    }
    // 橡皮筋很轻：落后会追，领先太多会松油，喷氮气一定追得上。
    let pace =
      R.pace +
      sim.pace * CFG.speed.perDay -
      (bendy ? CFG.turn.rival * (1.15 - r.corner * 0.9) : 0) +
      (r.state === 'chase'
        ? Math.max(12, sim.v - R.pace + 13)
        : r.state === 'done'
          ? lead > 0
            ? 16
            : -16
          : lead > 45
            ? -7
            : lead < -8
              ? 13 + r.gas * 5
              : 0)
    if (r.boosting) pace += R.boost + r.gas * 7
    if ((hunt || m?.kind === 'side') && !rear) pace = clamp(sim.v - lead * 1.6, 24, pace + 9)
    if (r.aside)
      pace = clamp(
        sim.v - (lead - asideLead(sim, o, r)) * 1.6,
        24,
        Math.max(pace, sim.v) + (lead < -14 ? 24 : 14),
      )
    if (m?.hold && m.wind >= CFG.pincer.lock) m.hold = Math.max(1, sim.v)
    else if (m?.hold) pace = m.hold // 车速锁死，你刹车他们就冲过头
    if (rear) pace = Math.max(pace, sim.v + 11)
    if (r.stun > 0) pace = Math.min(pace, Math.max(20, sim.v - 12))
    const want = room < 12 ? Math.min(pace, o.v - 10) : pace
    o.v = Math.max(14, o.v + clamp(want - o.v, -38 * dt, (r.boosting || r.aside ? 26 : 15) * dt))
    // 再快也不会开进前车里。
    let go = o.v * dt
    for (const q of sim.vehicles)
      if (q !== o && !q.fly && q.s > o.s && Math.abs(q.x - o.x) < SIZE[q.kind].w + SIZE.car.w + 0.1) {
        const free = q.s - o.s - SIZE[q.kind].l - SIZE.car.l - 0.4
        if (free < go) {
          go = Math.max(0, free)
          o.v = Math.min(o.v, q.v)
        }
      }
    o.s += go
    if (lead > 6 && !o.wasAhead) {
      o.wasAhead = true
      o.passed = false
    }
    // 咬到车尾就开始比，不必等他真的超过去。
    if (r.state === 'chase' && lead > -9) {
      r.state = 'race'
      r.finish = Math.min(sim.s + R.race, end - 30)
      sim.events.push({ type: 'rival', stage: 'race', name: r.name, color: r.color, points: 0 })
    } else if (r.state === 'race' && Math.max(sim.s, o.s) >= r.finish)
      settle(sim, r, sim.s >= o.s ? 'win' : 'lose')
  }
}

export function settle(sim: Sim, r: Rival, stage: 'win' | 'lose' | 'ko') {
  if (r.state === 'done') return
  r.state = 'done'
  r.move = null
  sim.rivalAt = sim.s + CFG.rival.rest[0] + sim.luck() * CFG.rival.rest[1]
  const pts =
    stage === 'lose'
      ? 0
      : CFG.rival.points * sim.stake * STRETCH[sim.stretch].rival * (stage === 'ko' ? 1 + r.hpMax * 0.15 : 1)
  if (pts && !sim.closed) {
    award(sim, 'rival', pts)
    sim.beaten++
    // 把人撞下去才修车：主动招惹他，有风险也有回报。
    if (stage === 'ko' && sim.armor < sim.armorMax) {
      sim.armor++
      sim.events.push({ type: 'repair', why: 'ko' })
    }
    sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.rival.nitro)
    addCombo(sim, 2)
  }
  sim.events.push({ type: 'rival', stage, name: r.name, color: r.color, points: Math.round(pts) })
}
