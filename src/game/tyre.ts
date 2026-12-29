import { CFG } from './config'
import { clamp } from './rng'
import type { Input } from './types'
import type { Sim } from './sim'

// 轮胎试车版：前后轮分开算抓地。油门把重量压到车尾，松油和点刹把重量压到车头；
// 刹车和转向共用前轮的抓地，给油和过弯共用后轮的抓地。开关关着时这里什么都不做。

export interface Bite {
  /** 弯里能扛多少离心力，1 是原版。 */ hold: number
  /** 方向还剩多少劲。 */ turn: number
  /** 车尾甩开时往外推多快，米每秒，带方向。 */ out: number
}
const SAME: Bite = { hold: 1, turn: 1, out: 0 }

export function tyre(sim: Sim, dt: number, input: Input): Bite {
  if (!sim.tyre) return SAME
  const T = CFG.tyre,
    foot = input.throttle < 0 && sim.v > 0
  sim.foot = clamp(sim.foot + (foot ? dt / T.press : -dt / 0.15), 0, 1)
  if (sim.drift || !sim.merged || sim.handbrake) {
    sim.tail *= Math.exp(-dt * T.catch)
    return SAME
  }
  const gas = sim.boosting ? T.boost : input.throttle > 0 ? sim.pedal : 0,
    load = foot ? T.dive * sim.foot : T.lift * (1 - gas) - T.squat * gas,
    front = (1 + load) * Math.sqrt(1 - (T.brake * sim.foot) ** 2),
    // 后轮：弯越急、方向打得越多、油给得越猛、路越滑，越容易撑不住
    k = sim.turnAt(sim.s),
    side = Math.min(1, (Math.abs(k) * sim.v * sim.v) / (CFG.turn.grip * 1.2) + Math.abs(input.steer) * 0.25),
    rear = Math.hypot((gas * T.drive) / sim.grip, side),
    wet = sim.grip < T.wet && Math.abs(sim.v) > 15,
    dir = Math.sign(Math.abs(k) > 0.001 ? k : input.steer),
    counter = input.steer !== 0 && Math.sign(input.steer) === -Math.sign(sim.tail),
    to = wet && gas > 0.5 ? dir * clamp((rear - T.limit) * T.snap, 0, 1) * (counter ? 0.4 : 1) : 0,
    was = Math.abs(sim.tail)
  sim.tail += (to - sim.tail) * (1 - Math.exp(-dt * (Math.abs(to) > was ? T.loose : T.catch)))
  if (Math.abs(sim.tail) < 0.001) sim.tail = 0
  if (was <= T.tell && Math.abs(sim.tail) > T.tell && sim.time > sim.tailAt) {
    sim.tailAt = sim.time + 3
    sim.events.push({ type: 'tail', side: -Math.sign(sim.tail) })
  }
  return { hold: front, turn: clamp(front, 0.55, 1.08), out: -sim.tail * T.out }
}
