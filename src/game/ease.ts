import { CFG } from './config'
import type { Input } from './types'
import type { Sim } from './sim'

// 辅助：入弯减速。急弯前替你收油、点刹，喷氮气和漂移时不管。

/** 这个弯开多快不会被甩出去太多。 */
export const safeSpeed = (sim: Sim, k: number) =>
  Math.sqrt((CFG.turn.grip * sim.grip * CFG.ease.over) / Math.abs(k))

export function ease(sim: Sim, input: Input): Input {
  if (!sim.ease || input.boost || input.drift || input.handbrake || input.throttle < 0) return input
  const turn = sim.turns.find((q) => q.s + q.len > sim.s)
  if (!turn || Math.abs(turn.k) <= 0.0035) return input
  const safe = safeSpeed(sim, turn.k),
    away = Math.max(0, turn.s - sim.s)
  if (sim.v <= safe || away > (sim.v ** 2 - safe ** 2) / (2 * CFG.ease.brake) + 6) return input
  return { ...input, throttle: sim.v > safe + 2 ? -1 : 0 }
}
