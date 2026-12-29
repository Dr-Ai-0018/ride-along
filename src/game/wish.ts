import type { Sim } from './sim'

/** 油门想把车带到多快。自动巡航的难度松手有巡航速度，困难按踩的深浅给。 */
export function wish(sim: Sim, top: number, cruise: number) {
  const { coast } = sim.rules
  if (coast === null) return sim.gas > 0 ? top : cruise
  return coast + (top - coast) * sim.pedal
}
