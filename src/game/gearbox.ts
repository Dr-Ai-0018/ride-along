import { award, once } from './scoring'
import { wish } from './wish'
import { CFG } from './config'
import { clamp } from './rng'
import type { Input } from './types'
import type { Sim } from './sim'
import { slideDrag } from './drift'

// 变速箱：自动、手自一体、手动三种，共用一套加速逻辑。

/** 手自一体直接换；手动挡要踩住离合，并且中间隔着空挡。 */
export function shift(sim: Sim, dir: number) {
  if (sim.vehicle === 'electric' || sim.gearbox === 'auto' || sim.shiftLock > 0) return
  const G = CFG.gears,
    manual = sim.gearbox === 'manual'
  let next = clamp(sim.gear + dir, -1, G.max.length)
  if (!manual && next === 0) next = dir
  if (next === sim.gear) return
  const why =
    manual && !sim.clutch ? 'clutch' : (next < 0 && sim.v > 3) || (next > 0 && sim.v < -3) ? 'moving' : null
  if (why) {
    sim.shiftLock = G.grind
    if (why === 'clutch') sim.v *= 0.93
    sim.events.push({ type: 'grind', why })
    return
  }
  const r = sim.v / sim.gearMax(),
    perfect =
      dir > 0 &&
      sim.gear > 0 &&
      r >= G.green &&
      r <= 1.03 &&
      !sim.boosting &&
      sim.time - (sim.perfectAt[next] ?? -99) > G.again
  sim.gear = next
  sim.shiftLock = 0.12
  if (perfect) {
    sim.perfectAt[next] = sim.time
    sim.v += G.kick
    sim.nitro = Math.min(CFG.nitro.max, sim.nitro + G.nitro)
    if (once(sim, `shift${next}`)) award(sim, 'shift', G.points * sim.stake)
  }
  sim.events.push({ type: 'shift', perfect, gear: next })
}

/** 这一刻该往哪个车速去、最快多快到。三种变速箱共用。 */
export function pull(sim: Sim, dt: number, input: Input, burst: number) {
  const { speed: S, gears: G } = CFG,
    day = sim.pace * S.perDay,
    auto = sim.gearbox === 'auto',
    gas = input.throttle > 0,
    foot = input.throttle < 0,
    v = sim.v,
    stop = S.brake * sim.brake
  if (auto) {
    sim.gear = v < -0.1 ? -1 : 1
    while (sim.gear > 0 && sim.gear < G.max.length && v > sim.gearMax() * 0.93) sim.gear++
  }
  if (sim.gearbox === 'semi' && sim.gear > 0) {
    while (sim.gear > 1 && v < sim.gearMax() * G.low) sim.gear-- // 撞车、急刹后自己降挡，不会憋着
    while (sim.boosting && sim.gear < G.max.length && v > sim.gearMax()) sim.gear++
  }
  if (sim.handbrake) return { target: 0, rate: CFG.handbrake.brake * sim.brake }
  if (sim.drift) return slideDrag(sim)
  if (sim.boosting) return { target: (S.boost + day) * (burst ? 1.18 : 1), rate: 70 }
  // 踩着离合、挂空挡、打齿：发动机不带轮子，只会慢慢滑停，绝不会倒着走。
  if (!auto && (sim.clutch || sim.gear === 0 || sim.shiftLock > 0.12))
    return { target: 0, rate: foot ? stop : G.roll }
  const ramp = sim.s < sim.rampEnd ? CFG.ramp.accel : 99,
    drag = sim.rules.coast === null ? S.coast : CFG.pedal.drag
  if (auto) {
    // 刹停后继续按住，等一小会儿才倒车，免得急刹时误倒。
    sim.stopped = !foot ? 0 : v <= 0.01 ? sim.stopped + dt : 0
    if (foot) return sim.stopped > G.wait ? { target: -G.reverse, rate: G.back } : { target: 0, rate: stop }
    const target = wish(sim, sim.gearMax(G.max.length), S.cruise + day)
    return {
      target,
      rate:
        v < 0
          ? S.brake
          : v > target
            ? v > sim.gearMax(G.max.length)
              ? 26
              : drag
            : Math.min(ramp, v > S.fast + day ? S.top : S.accel),
    }
  }
  if (foot) return { target: 0, rate: stop }
  if (sim.gear < 0)
    return gas ? { target: -G.reverse, rate: v > 0 ? S.brake : G.back } : { target: 0, rate: G.back }
  const top = sim.gearMax(),
    r = v / top,
    target = Math.min(top, wish(sim, top, S.cruise + day))
  if (v > target) return { target, rate: v > top ? G.over : sim.rules.coast === null ? G.drag : drag }
  // 高挡低转没劲，接近绿区劲最大；一挡起步总是有劲。
  return {
    target,
    rate:
      v < 0
        ? S.brake
        : Math.min(
            ramp,
            sim.gear > 1 && r < 0.45
              ? 3.5
              : sim.gear > 1 && r < 0.7
                ? G.accel * 0.7
                : v > S.fast + day
                  ? S.top * 1.6
                  : G.accel,
          ),
  }
}
