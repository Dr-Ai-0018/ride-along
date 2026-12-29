import { launch } from './contact'
import { CFG, ROAD_HALF, laneX } from './config'
import { STRETCH } from './stretch'
import { clamp } from './rng'
import { SIZE, type Plan, type Rival, type Vehicle } from './types'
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
    engine:
      CFG.rival.pace + sim.rules.engine + r() * CFG.rival.spare + Math.min(1, sim.pace / 6) * CFG.rival.grow,
    nitro: 100,
    boosting: false,
    stun: 0,
    cool: 0,
    itch: (3 + r() * 2 + Math.max(0, 1.5 - sim.day)) * sim.rules.itch, // 头两天的来得慢半拍
    move: null,
    push: 0,
    ahead: false,
    plan: null,
    tried: 0,
    post: null,
  }
}

function enter(sim: Sim, lane: number, back: number) {
  const rival = makeRival(sim)
  rival.ahead = back < 0
  if (rival.ahead) {
    rival.plan = sim.luck() < 0.5 ? 'block' : null
    rival.itch = 0.6
  }
  sim.vehicles.push({
    id: sim.nextId++,
    kind: 'car',
    lane,
    toLane: lane,
    x: laneX(lane),
    s: sim.s - back,
    v: rival.ahead ? Math.max(20, sim.v - 24) : Math.min(CFG.speed.boost, sim.v + 9),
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
    ahead: rival.ahead,
    points: 0,
  })
}

/** 挑下一招：按本事偏心，跟上一招不重样。 */
function choose(sim: Sim, r: Rival): Plan {
  const odds: [Plan, number][] = [
    ['side', 0.4 + r.ram],
    ['rear', r.ram > 0.3 ? 0.2 + r.gas : 0],
    ['block', 0.5 + r.corner],
    ['wall', 0.6],
  ]
  const list = odds.filter(([p]) => p !== sim.lastPlan)
  let n = sim.luck() * list.reduce((a, [, w]) => a + w, 0)
  return (list.find(([, w]) => (n -= w) <= 0) ?? list[0]!)[0]
}

/** 你这条道上，前面 near 到 far 米有没有车。 */
const stuck = (sim: Sim, near: number, far: number) =>
  sim.vehicles.some(
    (q) => !q.rival && !q.fly && q.s > sim.s + near && q.s < sim.s + far && Math.abs(q.x - sim.x) < 2,
  )

/** 动手：先占位置，再作势，再扑。作势那一下就是给你躲的时间。 */
function attack(sim: Sim, o: Vehicle, r: Rival, dt: number, lead: number) {
  const m = r.move,
    B = CFG.rival
  if (m) {
    const was = m.wind
    if (m.wind > 0) {
      m.wind -= dt
      if (m.kind === 'block' && !m.team && was > B.lamp && m.wind <= B.lamp) {
        // 堵够了。会急刹的先亮灯，不会的就让开；你已经绕开了也算了。
        if (sim.rules.brake && Math.abs(o.x - sim.x) < 2.2 && lead > 6)
          sim.events.push({ type: 'windup', side: 0, what: 'brake' })
        else m.wind = m.go = 0
      }
    } else if ((m.go -= dt) <= 0) {
      r.move = null
      sim.lullAt = sim.time + sim.rules.lull
      r.itch = (3.4 - r.ram * 1.5 + sim.luck()) * sim.rules.itch
    }
    return
  }
  const team = !!sim.team && !!r.post
  if (!team) r.post = null
  if (sim.rules.tame || team) return
  // 同伙也在、正要一起上，就先别自己动手。
  if (
    sim.rules.team.length &&
    sim.time >= sim.pincerAt &&
    sim.vehicles.some((q) => q !== o && !q.fly && q.rival && q.rival.state !== 'done')
  )
    return
  r.itch -= dt
  if (r.itch > 1.6 || r.state !== 'race' || r.stun > 0 || !sim.merged) return
  if (!r.plan) {
    r.plan = choose(sim, r)
    r.tried = 0
  }
  // 找不到机会就换一招。
  if ((r.tried += dt) > 7) {
    sim.lastPlan = r.plan
    r.plan = null
    return
  }
  const wide = sim.x - o.x,
    plan = r.plan,
    flank = plan === 'side' || plan === 'wall',
    own = Math.sign(-wide) || 1,
    // 贴着护栏那侧没地方，就换另一侧。
    side = Math.abs(sim.x + own * 3.2) < ROAD_HALF - 0.9 ? own : -own
  r.post = { side: flank ? side : 0, lead: plan === 'block' ? 13 : plan === 'rear' ? -14 : 0 }
  if (r.itch > 0 || sim.invulnerable > 0 || sim.inTunnel || sim.time < sim.lullAt) return
  // 一次只许一个人动手，免得躲了这个撞那个。
  if (sim.vehicles.some((q) => q !== o && !q.fly && q.rival?.move)) return
  const wind = 0.62 - Math.min(1, sim.pace / 6) * 0.2,
    near = Math.abs(lead) < 3.4 && Math.abs(wide) > 2.1 && Math.abs(wide) < 5.6,
    dir = Math.sign(wide)
  if (plan === 'side' && near) r.move = { kind: 'side', wind, go: 0.75, dir }
  else if (plan === 'wall' && near && stuck(sim, 25, 110)) r.move = { kind: 'wall', wind: 0.4, go: 2.2, dir }
  else if (plan === 'rear' && lead < -7 && lead > -24 && Math.abs(wide) < 2.2 && r.nitro > 40)
    r.move = { kind: 'rear', wind: wind + 0.15, go: 1.3, dir: 0 }
  else if (plan === 'block' && lead > 8 && lead < 26 && Math.abs(wide) < 1.8 && !stuck(sim, 4, lead + 30))
    r.move = { kind: 'block', wind: B.block, go: 0.9, dir: 0 }
  else return
  sim.lastPlan = plan
  r.plan = r.post = null
  if (plan === 'side' || plan === 'rear')
    sim.events.push({ type: 'windup', side: plan === 'side' ? -dir : 0, what: plan })
  else sim.events.push({ type: 'crowd', what: plan, side: plan === 'wall' ? -dir : 0 })
}

/** 占位置时该开到哪：要去你前面或后面，先走旁边那条道过去，再并进来。 */
function postX(sim: Sim, o: Vehicle, post: NonNullable<Rival['post']>) {
  const lim = ROAD_HALF - 1.1
  if (post.side) return clamp(sim.x + post.side * 3.2, -lim, lim)
  const lead = o.s - sim.s
  if (Math.sign(post.lead) * lead > 7.5) return clamp(sim.x, -lim, lim)
  const own = Math.sign(o.x - sim.x) || 1
  return sim.x + (Math.abs(sim.x + own * 3.4) < lim ? own : -own) * 3.4
}
/** 站错边的先落到你后面再换过去。 */
const postLead = (sim: Sim, o: Vehicle, post: NonNullable<Rival['post']>) =>
  post.side && (o.x - sim.x) * post.side <= 1.9 ? -9 : post.lead

/** 对手登场：从后面追上来，或者在前面等你；后几天会两个一起来。 */
function arrive(sim: Sim) {
  const R = CFG.rival
  if (sim.s + R.race + 160 >= sim.dayStart + sim.dayLength) {
    sim.rivalsLeft = 0
    return
  }
  if (sim.vehicles.some((o) => o.rival && o.rival.state !== 'done' && !o.fly)) return
  const lane = sim.x > 0 ? 0 : CFG.lanes - 1,
    two = sim.day >= sim.rules.pairFrom && sim.rivalsLeft > 1 && sim.luck() < sim.rules.pair,
    front = sim.luck() < R.front,
    way = sim.luck()
  // 两个人来：都在后面、一前一后、都在前面等你开进来，各三成多。
  enter(sim, lane, (two ? way < 0.35 : front) ? -R.ahead : R.behind)
  sim.rivalsLeft--
  if (!two) return
  enter(sim, lane ? 2 : 1, way < 0.68 ? -R.ahead - 6 : R.behind + 12)
  sim.rivalsLeft--
}

export function driveRival(sim: Sim, dt: number) {
  const R = CFG.rival,
    S = CFG.speed,
    end = sim.dayStart + sim.dayLength,
    today = sim.pace * S.perDay
  if (sim.rivalsLeft > 0 && sim.s >= sim.rivalAt && sim.merged) arrive(sim)
  for (const o of sim.vehicles) {
    const r = o.rival
    if (!r || o.fly) continue
    r.stun = Math.max(0, r.stun - dt)
    r.cool = Math.max(0, r.cool - dt)
    const lead = o.s - sim.s
    attack(sim, o, r, dt, lead)
    const m = r.move,
      post = r.post,
      rear = m?.kind === 'rear' && m.wind <= 0,
      braking = m?.kind === 'block' && m.wind <= 0,
      // 喷着氮气能撞飞小车，货车和别的对手不行；气不够就老实绕。
      soft = (q: Vehicle) =>
        sim.rules.ram && !q.rival && q.kind !== 'truck' && r.stun <= 0 && r.nitro > (r.boosting ? 1 : 22),
      room = (x: number) => {
        let d = 90
        for (const q of sim.vehicles)
          if (q !== o && !q.fly && !soft(q) && Math.abs(q.x - x) < SIZE[q.kind].w + 1.15 && q.s > o.s - 7)
            d = Math.min(d, q.s - o.s - SIZE[q.kind].l - 2.2 - Math.max(0, o.v - q.v) * 0.5)
        if (!rear && Math.abs(sim.x - x) < 2.1 && sim.s > o.s - 7) d = Math.min(d, sim.s - o.s - 5)
        return d
      },
      goal = post && postX(sim, o, post)
    let best = o.toLane,
      score = -1e9
    for (let l = 0; l < CFG.lanes; l++) {
      const v =
        Math.min(60, room(laneX(l))) -
        Math.abs(laneX(l) - o.x) * 2.2 +
        (l === o.toLane ? 7 : 0) -
        (goal !== null ? Math.abs(laneX(l) - goal) * 5 : 0) -
        (r.state === 'done' && Math.abs(laneX(l) - sim.x) < 2.2 ? 25 : 0)
      if (v > score) {
        score = v
        best = l
      }
    }
    const lim = ROAD_HALF - 1.1,
      // 从后面顶你的，跟在你身后是故意的，别当成前面有车去躲。
      tail = post?.lead === -14 && !post.side && lead < -7,
      free = goal !== null && Math.abs(lead) < 30 && (tail || room(goal) > 14)
    let step = clamp((free ? goal : laneX(best)) - o.x, -8 * dt, 8 * dt)
    if (r.stun > 0) step = 0
    else if (m?.kind === 'side') step = m.wind > 0 ? -m.dir * 0.9 * dt : m.dir * R.lunge * dt
    else if (m?.kind === 'wall') step = clamp(sim.x - m.dir * 2.7 - o.x, -6 * dt, 6 * dt)
    else if (m?.kind === 'block')
      step = m.wind > (m.team ? 0.55 : 0.3) ? clamp(sim.x - o.x, -R.shadow * dt, R.shadow * dt) : 0
    else if (m?.kind === 'rear') step = m.team && m.wind < 0.55 ? 0 : clamp(sim.x - o.x, -3 * dt, 3 * dt)
    // 平时蹭到你就让，动手的时候不让。
    const brushing =
      (!m || m.kind === 'wall') &&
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

    // 想开多快由这一招定，能开多快由车定：极速、加速度、刹车和氮气跟你一样。
    const bendy = Math.abs(sim.turnAt(o.s + 20)) > 0.0035,
      open = rear || braking ? 90 : room(o.x),
      engine = r.engine + today - (bendy ? CFG.turn.rival * (1.15 - r.corner * 0.9) : 0),
      flat = 200
    let want = lead > 45 ? engine - 7 : engine
    // 高难度的冲到前面不急着跑远，收着油等你，快到终点再全力冲。
    const hard = sim.rules.graze > 0,
      linger = hard && r.state === 'race' && lead > 18 && r.finish - o.s > 260
    if (linger) want = clamp(sim.v - 5, 30, engine)
    if (post && !r.ahead && r.stun <= 0 && Math.abs(lead) < 60 && r.state !== 'done')
      want = Math.max(24, sim.v - (lead - postLead(sim, o, post)) * 1.6)
    else if (r.state === 'chase') {
      // 同伙还在前面等着，就先远远跟着，等你开到他跟前再一起上。
      const mate = sim.vehicles.some((q) => q !== o && q.rival?.ahead && !q.fly)
      want = r.ahead
        ? clamp(sim.v - (hard ? clamp((lead - 25) / 5, 0, 24) : 24), 20, engine)
        : mate
          ? Math.max(24, sim.v - (lead + 35))
          : flat
    } else if (r.state === 'done') want = lead > 0 && sim.v < engine - 6 ? engine : engine - 16
    else if (m?.hold) {
      if (m.wind >= CFG.pincer.lock) m.hold = Math.max(1, sim.v)
      want = m.wind >= CFG.pincer.lock ? sim.v - lead * 1.6 : m.hold // 车速锁死，你刹车他们就冲过头
    } else if (m?.kind === 'block') want = braking ? 14 : Math.max(24, sim.v - (lead - 12) * 1.2)
    else if (m?.kind === 'rear') want = rear ? flat : Math.max(24, sim.v - (lead + 14) * 1.6)
    else if (m) want = Math.max(24, sim.v - lead * 1.6)
    else if (!linger && (r.boosting || (lead < 3 && r.nitro > 45))) want = lead > 22 ? engine : flat
    if (r.stun > 0) want = Math.min(want, Math.max(20, sim.v - 12))
    if (open < 12) want = Math.min(want, o.v - 10)

    // 挡路的小车就在眼前，喷着撞过去。
    const plough = sim.vehicles.some(
      (q) =>
        q !== o &&
        !q.fly &&
        soft(q) &&
        q.s > o.s &&
        q.s - o.s < 9 + Math.max(0, o.v - q.v) * 0.35 &&
        Math.abs(q.x - o.x) < SIZE[q.kind].w + SIZE.car.w + 0.3,
    )
    // 比发动机还快的部分只能靠氮气，喷着就耗，用完就没。
    if (plough) r.boosting = true
    if (r.boosting) {
      r.nitro = Math.max(0, r.nitro - CFG.nitro.drain * dt)
      if (r.nitro <= 0) r.boosting = false
      else if (!plough && (want <= engine || (!rear && (open < 26 || bendy)))) r.boosting = false
    } else {
      r.nitro = Math.min(100, r.nitro + (6 + r.gas * 10) * sim.rules.gas * dt)
      if (want > engine + 2 && (rear || (r.nitro > 30 && open > 40 && !bendy))) r.boosting = r.nitro > 0
    }
    const reach = Math.min(want, r.boosting ? S.boost + today : engine),
      up = r.boosting ? 70 : o.v > S.fast + today ? S.top : S.accel
    o.v = Math.max(14, o.v + clamp(reach - o.v, -S.brake * dt, up * dt))
    // 再快也不会开进前车里。
    let go = o.v * dt
    for (const q of sim.vehicles)
      if (q !== o && !q.fly && q.s > o.s && Math.abs(q.x - o.x) < SIZE[q.kind].w + SIZE.car.w + 0.1) {
        const gap = q.s - o.s - SIZE[q.kind].l - SIZE.car.l - 0.4
        if (gap < go && r.boosting && soft(q)) {
          launch(sim, q, o)
          sim.events.push({ type: 'bash', x: q.x, s: q.s, side: Math.sign(q.x - o.x) || 1 })
        } else if (gap < go) {
          go = Math.max(0, gap)
          o.v = Math.min(o.v, q.v)
        }
      }
    // 贴着别的车超过去就攒氮气，跟你擦车一个道理。
    if (sim.rules.graze && !r.boosting)
      for (const q of sim.vehicles)
        if (q !== o && !q.rival && !q.fly && q.s > o.s && q.s <= o.s + go)
          if (Math.abs(q.x - o.x) < SIZE[q.kind].w + CFG.car.halfW + CFG.combo.graze)
            r.nitro = Math.min(100, r.nitro + CFG.nitro.near * sim.rules.graze)
    o.s += go
    if (lead > 6 && !o.wasAhead) {
      o.wasAhead = true
      o.passed = false
    }
    // 咬到车尾就开始比，不必等他真的超过去；在前面等的，等你靠近了才走。
    if (r.state === 'chase' && (r.ahead ? lead < 60 : lead > -9)) {
      r.state = 'race'
      r.ahead = false
      r.finish = Math.min(sim.s + sim.rules.race, end - 30)
      sim.events.push({ type: 'rival', stage: 'race', name: r.name, color: r.color, points: 0 })
    } else if (r.state === 'race' && Math.max(sim.s, o.s) >= r.finish)
      settle(sim, r, sim.s >= o.s ? 'win' : 'lose')
    else if (r.state !== 'done' && lead < -sim.rules.gone) settle(sim, r, r.state === 'race' ? 'win' : 'gone')
  }
}

export function settle(sim: Sim, r: Rival, stage: 'win' | 'lose' | 'ko' | 'gone') {
  if (r.state === 'done') return
  r.state = 'done'
  r.move = r.plan = r.post = null
  sim.rivalAt = sim.s + (CFG.rival.rest[0] + sim.luck() * CFG.rival.rest[1]) * sim.rules.rest
  const pts =
    stage === 'lose' || stage === 'gone'
      ? 0
      : CFG.rival.points * sim.stake * STRETCH[sim.stretch].rival * (stage === 'ko' ? 1 + r.hpMax * 0.15 : 1)
  if (pts && !sim.closed) {
    award(sim, 'rival', pts)
    sim.beaten++
    // 把人撞下去才修车：主动招惹他，有风险也有回报。
    if (stage === 'ko' && sim.armor < sim.armorMax + sim.rules.bonus) {
      sim.armor++
      sim.events.push({ type: 'repair', why: 'ko' })
    }
    sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.rival.nitro)
    addCombo(sim, 2)
  }
  sim.events.push({ type: 'rival', stage, name: r.name, color: r.color, points: Math.round(pts) })
}
