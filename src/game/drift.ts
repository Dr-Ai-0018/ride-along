import { CFG, ROAD_HALF } from './config'
import { clamp } from './rng'
import { STRETCH } from './stretch'
import type { Input } from './types'
import { addCombo } from './scoring'
import type { Sim } from './sim'

// 漂移：按住才漂，每个弯结算一次。

/** 漂移：按住键才漂，松开就收，没有别的触发方式。弯里车尾总朝弯外甩，方向只管往里切还是往外放。 */
export function sliding(sim: Sim, dt: number, input: Input, clear: boolean) {
  const D = CFG.drift,
    inside = Math.sign(sim.k),
    bend = Math.abs(sim.k) > CFG.turn.gentle[0] * 0.5,
    id = sim.turns.findLast((q) => q.s < sim.s)?.s ?? -1
  // 一直按着过 S 弯：换到下一个弯时，先把上一个弯的奖励结掉。
  if (bend && sim.slide.bend > 0 && sim.slide.turn !== id) payDrift(sim, true)
  const w = sim.slide,
    held = !!input.drift && !input.boost && !sim.handbrake && sim.v > D.min && sim.merged && !sim.scraping
  if (held && (input.steer !== 0 || (sim.drift !== 0 && (bend || w.out < D.out)))) {
    if (bend) {
      if (input.steer === inside) sim.drift = inside
      else if (sim.drift !== inside) {
        sim.drift = 0
        if (w.t > 0) payDrift(sim, false)
        return
      }
    } else if (input.steer) sim.drift = Math.sign(input.steer)
    w.t += dt
    const P = bend ? D : D.straight,
      near = bend ? 1 + D.inner * clamp((sim.x * inside) / (ROAD_HALF - 2), 0, 1) : 1 // 越贴弯道内侧给得越多
    if (bend) {
      w.bend += dt
      w.turn = id
      w.out = 0
    } else {
      w.out += dt
      if (w.bend > 0 && w.out > D.out) {
        payDrift(sim, true)
        return
      }
    }
    if (bend || clear) {
      w.points += P.points * STRETCH[sim.stretch].drift * near * sim.comboBonus * sim.stake * dt
      sim.nitro = Math.min(CFG.nitro.max, sim.nitro + P.nitro * near * dt)
    }
    return
  }
  sim.drift = 0
  if (w.t > 0) payDrift(sim, !sim.scraping)
}

/** 漂着时掉速多快：路越滑掉得越慢，漂得越远。 */
export const slideDrag = (sim: Sim) => ({
  target: CFG.drift.min - 1,
  rate: (sim.slide.bend > 0 ? CFG.drift.drag : CFG.drift.straight.drag) * sim.grip,
})

/** 结算一次漂移；每个弯只给一次出弯加速。 */
function payDrift(sim: Sim, clean: boolean) {
  const D = CFG.drift,
    w = sim.slide,
    exit = !sim.safe && clean && w.bend >= D.exit && w.turn !== sim.paid
  if (exit) {
    sim.paid = w.turn
    if (sim.vehicle === 'electric') sim.exitUntil = sim.time + CFG.electric.exitWindow
    sim.v += Math.min(D.kickMax, D.kick + D.kickPer * w.bend)
    sim.nitro = Math.min(CFG.nitro.max, sim.nitro + D.bonus)
    addCombo(sim, 1)
  }
  if (w.t >= D.least && !sim.safe) {
    sim.score += w.points
    sim.pot += w.points * CFG.pot.share
    sim.events.push({ type: 'drift', points: Math.round(w.points), exit })
  }
  sim.slide = { t: 0, bend: 0, points: 0, out: 0, turn: -1 }
}
