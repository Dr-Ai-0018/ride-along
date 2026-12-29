import type { Sim } from './sim'

// 一局怎么结束：撞毁或被沙暴追上。

export function die(sim: Sim, reason: 'crash' | 'storm') {
  sim.dead = reason
  sim.boosting = false
  sim.events.push({ type: 'dead', reason })
}
