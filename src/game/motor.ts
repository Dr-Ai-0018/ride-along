import { CFG } from './config'
import { wish } from './wish'
import { slideDrag } from './drift'
import { clamp } from './rng'
import type { Sim } from './sim'

const { electric: E, speed: S, gears: G } = CFG

function traction(sim: Sim, dt: number, burst: number, max: number, day: number) {
  if (sim.handbrake) return { target: 0, rate: CFG.handbrake.brake * sim.brake }
  if (sim.drift) return slideDrag(sim)
  if (sim.boosting) return { target: (S.boost + day) * (burst ? 1.18 : 1), rate: 70 }
  sim.stopped = sim.gas < 0 && sim.v <= 0.01 ? sim.stopped + dt : 0
  if (sim.gas < 0)
    return sim.stopped > G.wait
      ? { target: -G.reverse, rate: G.back }
      : { target: 0, rate: S.brake * sim.brake }
  const target = wish(sim, max, S.cruise + day)
  if (sim.v > target) return { target, rate: sim.v > max ? 26 : E.coast }
  // 低速扭矩足，过了巡航速度逐渐收力。
  const taper = clamp((sim.v - S.cruise - day) / (S.fast - S.cruise), 0, 1)
  return { target, rate: E.accel + (E.top - E.accel) * taper }
}

export function motor(sim: Sim, dt: number, burst: number) {
  const day = sim.pace * S.perDay
  const max = E.max * (1 + day / S.fast)
  const { target, rate } = traction(sim, dt, burst, max, day)
  const before = sim.v
  sim.v += clamp(target - before, -rate * dt, rate * dt)

  // 只计驱动系统实际减掉的前进速度，碰撞、蹭墙和氮气退速不入账。
  const loss = Math.min(max, before) - Math.max(0, sim.v)
  const regen = loss > 0 && !sim.boosting && !sim.handbrake && (sim.gas <= 0 || sim.drift !== 0)
  if (regen) {
    // 每次连续减速先扣掉一小段，来回点刹不能拼成一次深刹。
    const skip = Math.max(0, E.deadband - sim.regenLoss)
    sim.regenLoss += loss
    sim.charge = Math.min(1, sim.charge + Math.max(0, loss - skip) / E.capacity)
  } else sim.regenLoss = 0

  const drive = sim.gas > 0 && !sim.drift && !sim.handbrake && !sim.boosting
  if (drive && before >= 0 && sim.v < max && sim.launchReady) {
    sim.events.push({ type: 'launch', charge: sim.charge })
    sim.v = Math.min(max, sim.v + E.kick * sim.charge)
    sim.charge = 0
    sim.exitUntil = 0
  }
  const output = sim.boosting ? 1 : drive ? 0.45 + (0.55 * rate) / E.accel : sim.v > before ? 0.25 : 0
  const power = regen ? -Math.min(1, rate / S.brake) : output
  sim.power += (power - sim.power) * (1 - Math.exp(-dt * 12))
}
