import { CFG, ROAD_HALF } from './config'
import { launch } from './contact'
import { clamp } from './rng'
import { settle } from './rival'
import { addCombo } from './scoring'
import type { Sim } from './sim'
import { STRETCH } from './stretch'
import { SIZE, type Rival, type Vehicle } from './types'

// 两个对手配合包夹：先一左一右靠过来，亮灯，再一起往中间撞。
// 你急刹或者喷氮气离开那条缝，他俩就撞到一起。

type Foe = Vehicle & { rival: Rival }
const isFoe = (o: Vehicle): o is Foe => !!o.rival && !o.fly && o.rival.state !== 'done'

/** 夹之前先留好退路：直路、沙暴不近、身前身后这条道都空着。 */
function fair(sim: Sim) {
  const turn = sim.nextTurn
  return (
    sim.merged &&
    !sim.inTunnel &&
    sim.invulnerable <= 0 &&
    sim.v > 25 &&
    sim.storm > 60 &&
    Math.abs(sim.x) < ROAD_HALF - 3.4 &&
    !(turn?.sharp && turn.away < 40) &&
    !sim.vehicles.some(
      (o) => !o.rival && !o.fly && o.s > sim.s - 24 && o.s < sim.s + 32 && Math.abs(o.x - sim.x) < 2.2,
    )
  )
}

export function pincer(sim: Sim) {
  if (!sim.rules.pincer) return
  const foes = sim.vehicles.filter(isFoe)
  for (const o of foes) o.rival.aside = 0
  if (foes.length < 2) return
  // 谁左谁右定下来就不换，除非两个人已经明显错开。
  const [a, b] = foes.sort((p, q) => (Math.abs(p.x - q.x) > 1.5 ? p.x - q.x : p.id - q.id)) as [Foe, Foe]
  if (a.rival.move?.hold && b.rival.move?.hold) return meet(sim, a, b)
  if (foes.some((o) => o.rival.move || o.rival.stun > 0) || sim.time < sim.pincerAt) return
  // 凑不成就先算了，各打各的，过几秒再试。
  if (sim.time > sim.pincerAt + 12) {
    sim.pincerAt = sim.time + 3
    return
  }
  a.rival.aside = -1
  b.rival.aside = 1
  const set = (o: Foe, side: number) => {
    const wide = (o.x - sim.x) * side
    return Math.abs(o.s - sim.s) < 3.4 && wide > 2.1 && wide < 5.6
  }
  if (!set(a, -1) || !set(b, 1) || !fair(sim)) return
  const wind = CFG.pincer.wind
  a.rival.move = { kind: 'side', wind, go: 0.75, dir: 1, hold: sim.v }
  b.rival.move = { kind: 'side', wind, go: 0.75, dir: -1, hold: sim.v }
  sim.pincerAt = sim.time + CFG.pincer.rest
  sim.events.push({ type: 'pincer' })
}

/** 两个都扑出来了，中间没有你，就是他俩互撞。 */
function meet(sim: Sim, a: Foe, b: Foe) {
  if (a.rival.move!.wind > 0 || b.rival.move!.wind > 0) return
  if (b.x - a.x > SIZE.car.w * 2 + 0.45 || Math.abs(a.s - b.s) > SIZE.car.l * 2) return
  const points = CFG.pincer.points * sim.comboBonus * sim.stake * STRETCH[sim.stretch].rival
  sim.score += points
  sim.pot += points * CFG.pot.share
  sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.pincer.nitro)
  addCombo(sim, 2)
  sim.events.push({ type: 'sandwich', points: Math.round(points), x: (a.x + b.x) / 2, s: (a.s + b.s) / 2 })
  for (const [o, dir] of [
    [a, -1],
    [b, 1],
  ] as const) {
    const r = o.rival
    r.hp--
    r.move = null
    r.boosting = false
    r.stun = 1.2
    r.cool = 0.9
    r.itch = 2.5 + sim.luck()
    r.push = dir * 9
    if (r.hp > 0) continue
    launch(sim, o)
    o.fly!.vx = dir * Math.abs(o.fly!.vx) // 往外飞，别砸向中间
    sim.smashed++
    settle(sim, r, 'ko')
  }
}

/** 往自己那一侧靠；站错边的先落到你后面再换过去。 */
export const asideX = (sim: Sim, r: Rival) => clamp(sim.x + r.aside * 3.2, -ROAD_HALF + 1.1, ROAD_HALF - 1.1)
export const asideLead = (sim: Sim, o: Vehicle, r: Rival) => ((o.x - sim.x) * r.aside > 1.9 ? 0 : -9)
