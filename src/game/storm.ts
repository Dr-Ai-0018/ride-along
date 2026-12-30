import { CFG } from './config'
import { die } from './ending'
import { clamp } from './rng'
import { addCombo, award, once } from './scoring'
import type { Sim } from './sim'

// 身后的沙暴：越近越看不清路，追上了先被吞进去，冲不出来才算输。

/** 沙有多近：0 是还远，1 是已经到车尾。画面、声音、界面都读它。 */
export const sandNear = (sim: Sim) => clamp(1 - sim.storm / CFG.storm.near, 0, 1)

export function chase(sim: Sim, dt: number) {
  if (sim.rules.free) {
    sim.storm = CFG.storm.max
    return
  }
  const C = CFG.storm,
    slow = sim.isNight && sim.level('night') === 3 ? 0.88 : 1
  const gain = (sim.v - (C.speed + sim.rules.storm + sim.pace * C.perDay) * slow) * dt
  if (gain < 0 && sim.s < sim.calmUntil) return
  sim.storm = clamp(sim.storm + gain, -C.deep, C.max)
  if (sim.storm <= 0) {
    if (!sim.swallowed) {
      sim.swallowed = true
      // 每段路给一口救命的氮气，够冲一次。
      if (!sim.rescued) sim.nitro = Math.max(sim.nitro, sim.rules.rescue)
      sim.rescued = true
      sim.events.push({ type: 'swallow' })
    }
    sim.engulf += dt / C.swallow
    if (sim.engulf >= 1) {
      sim.engulf = 1
      die(sim, 'storm')
    }
    return
  }
  sim.engulf = Math.max(0, sim.engulf - dt / 3)
  if (sim.swallowed && sim.storm > C.clear) {
    sim.swallowed = false
    const pts = !sim.closed && once(sim, 'escape') ? award(sim, 'escape', C.points * sim.stake) : 0
    addCombo(sim, 2)
    if (!sim.closed) sim.events.push({ type: 'escape', points: Math.round(pts) })
  }
}
