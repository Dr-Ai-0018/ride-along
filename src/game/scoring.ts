import { CFG, tierOf } from './config'
import { STRETCH } from './stretch'
import type { Habit } from './usage'
import type { Sim } from './sim'

// 连击、奖金和乘客目标。

/** 目标进度只增不减。 */
export function achieve(sim: Sim, h: Habit, got: number) {
  const q = sim.quest
  if (!q || q.done || q.from.habit !== h || got <= q.got) return
  q.got = Math.min(q.need, got)
  if (q.got < q.need) return
  q.done = true
  const pts = CFG.quest.points * sim.stake
  sim.score += pts
  sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.quest.nitro)
  sim.events.push({ type: 'quest', from: q.from.member, points: Math.round(pts) })
}

/** 断连入账。 */
export function bank(sim: Sim) {
  const pts = sim.potValue
  if (pts >= 1) {
    sim.score += pts
    sim.events.push({ type: 'bank', points: Math.round(pts), combo: sim.combo })
  }
  sim.combo = 0
  sim.pot = 0
}

export function addCombo(sim: Sim, n: number) {
  const before = sim.combo
  sim.combo = Math.min(CFG.combo.max, sim.combo + n)
  sim.bestCombo = Math.max(sim.bestCombo, sim.combo)
  achieve(sim, 'steady', sim.combo)
  sim.comboLeft = sim.comboSpan
  const tier = tierOf(sim.combo)
  if (tier > tierOf(before)) {
    sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.pot.nitro)
    sim.events.push({ type: 'tier', tier })
  } else if (sim.combo >= 10 && Math.floor(sim.combo / 5) > Math.floor(before / 5))
    sim.events.push({ type: 'mark', combo: Math.floor(sim.combo / 5) * 5 })
  if (
    sim.combos.has('老司机') &&
    Math.floor(sim.combo / 15) > Math.floor(before / 15) &&
    sim.armor < sim.armorMax &&
    sim.time - sim.lastRepair > 12
  ) {
    sim.armor++
    sim.lastRepair = sim.time
    sim.events.push({ type: 'repair' })
  }
}

/** 穿针：前后脚擦过左右两辆车。 */
export function thread(sim: Sim, side: number) {
  const last = sim.lastNear
  sim.lastNear = { side, at: sim.time }
  if (last.side !== -side || sim.time - last.at > CFG.thread.window) return
  sim.lastNear = { side: 0, at: -9 }
  const pts = CFG.thread.points * STRETCH[sim.stretch].thread * sim.comboBonus * sim.stake
  sim.score += pts
  sim.pot += pts * CFG.pot.share
  sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.thread.nitro)
  addCombo(sim, 1)
  sim.events.push({ type: 'thread', points: Math.round(pts) })
}
