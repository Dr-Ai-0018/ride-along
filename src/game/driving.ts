import { CFG, ROAD_HALF } from './config'
import { clamp } from './rng'
import type { Input } from './types'
import { ease } from './ease'
import { motor } from './motor'
import { pull } from './gearbox'
import { tyre } from './tyre'
import { sliding } from './drift'
import { bank, addCombo, award } from './scoring'
import type { Sim } from './sim'

/** 车身此刻横着多少；画面和碰撞读同一个值。 */
export function settleYaw(sim: Sim, dt: number) {
  const to = -sim.vx * 0.012 - sim.drift * (0.42 + Math.min(0.3, Math.abs(sim.k) * 60)) - sim.tail * 0.3
  sim.yaw += (to - sim.yaw) * (1 - Math.exp(-dt * (sim.drift ? 7.5 : 12)))
}

// 玩家的车：方向、离心力、护栏、氮气和里程。

/** 氮气收住后的缓冲：真喷出去过才给，烧完、松手、蹭护栏断掉都一样。 */
function fade(sim: Sim) {
  if (sim.boostFor <= 0.4) return
  const sec = sim.level('heavy') === 3 ? 1.2 : sim.rules.afterglow
  sim.invulnerable = Math.max(sim.invulnerable, sec)
  sim.glowUntil = sim.time + sec
}
export function drive(sim: Sim, dt: number, pressed: Input) {
  const input = ease(sim, pressed)
  const C = CFG,
    burst = sim.level('burst'),
    heavy = sim.level('heavy'),
    wasBoosting = sim.boosting
  sim.handbrake = !!input.handbrake
  const electric = sim.vehicle === 'electric'
  const boost = input.boost && !sim.handbrake && (electric || sim.gearbox === 'auto' || sim.gear > 0)
  const { free } = sim.rules
  if (free) sim.nitro = C.nitro.max
  if (boost && !sim.boosting && (free || !sim.scraping) && sim.nitro >= C.nitro.min) {
    sim.boosting = true
    sim.boostSmash = 0
    sim.boostFor = 0
    sim.events.push({ type: 'boost' })
  }
  if (boost && !sim.asked && !sim.boosting && sim.nitro < C.nitro.min) sim.events.push({ type: 'dry' })
  sim.asked = boost
  if (sim.boosting) {
    sim.boostFor += dt
    // 真喷出去才算，点一下松开刷不了。
    if (
      sim.combos.has('流星') &&
      sim.isNight &&
      sim.boostFor > 0.5 &&
      sim.boostFor - dt <= 0.5 &&
      sim.time > sim.meteorAt
    ) {
      sim.meteorAt = sim.time + 6
      addCombo(sim, 4)
    }
    if (!free) sim.nitro -= C.nitro.drain * (burst ? 1.7 : 1) * dt
    if (sim.nitro <= 0 || !boost) {
      sim.boosting = false
      if (sim.nitro <= 0) {
        sim.nitro = 0
        sim.spentAt = sim.time
        sim.events.push({ type: 'empty' })
      }
    }
  } else
    sim.nitro = Math.min(C.nitro.max, sim.nitro + C.nitro.regen * (sim.level('steady') >= 2 ? 2 : 1) * dt)
  if (wasBoosting && !sim.boosting) fade(sim)
  sim.clutch = !electric && sim.gearbox === 'manual' && !!input.clutch
  sim.gas = input.throttle
  const { down, up } = C.pedal
  sim.pedal = clamp(sim.pedal + (sim.gas > 0 ? dt / down : -dt / up), 0, 1)
  sim.shiftLock = Math.max(0, sim.shiftLock - dt)
  if (electric) motor(sim, dt, burst)
  else {
    const { target, rate } = pull(sim, dt, input, burst)
    sim.v += clamp(target - sim.v, -rate * dt, rate * dt)
  }
  const bite = tyre(sim, dt, input)
  // 车不动就转不动；漂移时横着滑得更快。
  const want =
    input.steer *
    C.steer.speed *
    (heavy ? 0.93 : 1) *
    bite.turn *
    clamp(Math.abs(sim.v) / C.steer.full, 0, 1) *
    (!sim.drift ? 1 : sim.slide.bend > 0 ? C.drift.side / C.steer.speed : C.drift.straight.side)
  const quick = C.steer.accel * Math.min(1.2, sim.grip) * dt // 路越滑，打了方向车头越慢才跟上
  sim.vx += clamp(want - sim.vx, -quick, quick)
  settleYaw(sim, dt)
  // 离心力：抓地力以内车自己跟着弯走，超出的部分把车往外推；漂着的时候推得很轻。
  sim.k = sim.turnAt(sim.s)
  const over = sim.safe
      ? 0
      : Math.max(0, Math.abs(sim.k) * sim.v * sim.v - C.turn.grip * sim.grip * bite.hold),
    out = -Math.sign(sim.k)
  const push =
    out *
    (sim.drift && sim.slide.bend > 0
      ? (C.drift.push / sim.grip) * Math.min(1, over / 3)
      : Math.min(C.turn.max, over * C.turn.slip))
  sim.slip += (push + bite.out - sim.slip) * (1 - Math.exp(-dt * 6))
  sim.x += (sim.vx + sim.slip) * dt
  const lim = ROAD_HALF - C.car.halfW - 0.15,
    right = lim + sim.rampWidth(sim.s),
    was = sim.scraping,
    side = sim.x > right ? 1 : sim.x < -lim ? -1 : 0
  sim.scraping =
    side !== 0 && sim.merged && sim.slip * side > C.scrape.from && (sim.vx + sim.slip) * side > 0 ? side : 0
  if (side > 0) {
    sim.x = right
    sim.vx = Math.min(0, sim.vx)
  } else if (side < 0) {
    sim.x = -lim
    sim.vx = Math.max(0, sim.vx)
  }
  // 弯没过去，蹭着护栏掉速、断氮气，不扣车况。
  if (sim.scraping) {
    const plow = sim.rules.free && sim.boosting // 无限氮气：喷着就一路蹭过去
    if (!plow && sim.v > C.scrape.speed) sim.v = Math.max(C.scrape.speed, sim.v - C.scrape.rate * dt)
    if (sim.boosting && !plow) {
      sim.boosting = false
      sim.cutAt = sim.time
      fade(sim)
    }
    if (!was) sim.events.push({ type: 'scrape', side })
  }
  if (!sim.merged && sim.x < lim + 0.01) {
    sim.merged = true
    sim.events.push({ type: 'merge' })
  }
  sim.s += sim.v * dt
  sim.invulnerable = Math.max(0, sim.invulnerable - dt)
  if (sim.s < sim.dayStart - 20) {
    sim.s = sim.dayStart - 20
    sim.v = Math.max(0, sim.v)
  }
  // 里程只算没走过的路，来回倒车刷不了分。
  if (sim.s > sim.far) {
    award(sim, 'meter', (sim.s - sim.far) * C.score.meter * sim.stake)
    sim.far = sim.s
  }
  sliding(sim, dt, input, Math.abs(sim.x) < lim - 0.05)
  if (sim.combo > 0 && !sim.closed && !sim.drift && !(sim.combos.has('守夜人') && sim.isNight)) {
    sim.comboLeft -= dt
    if (sim.comboLeft <= 0) bank(sim)
  }
}
