import { CFG, ROAD_HALF } from './config'
import { launch } from './contact'
import { settle } from './rival'
import { addCombo, award, worth } from './scoring'
import type { Sim } from './sim'
import { STRETCH } from './stretch'
import { SIZE, type Rival, type Vehicle } from './types'

// 两个对手配合包夹：先一左一右靠过来，亮灯，再一起往中间撞。
// 你急刹或者喷氮气离开那条缝，他俩就撞到一起。
// 另一招是一前一后：前面的急刹，后面的喷氮气顶上来，你变道躲开，他俩追尾。

type Foe = Vehicle & { rival: Rival }
const isFoe = (o: Vehicle): o is Foe => !!o.rival && !o.fly && o.rival.state !== 'done'

/** 夹之前先留好退路：直路、沙暴不近、身前身后这条道都空着。 */
function fair(sim: Sim) {
  const turn = sim.nextTurn
  return (
    sim.merged &&
    !sim.inTunnel &&
    sim.invulnerable <= 0 &&
    sim.time >= sim.lullAt &&
    sim.v > 25 &&
    sim.storm > 60 &&
    Math.abs(sim.x) < ROAD_HALF - 3.4 &&
    !(turn?.sharp && turn.away < 40) &&
    !sim.vehicles.some(
      (o) => !o.rival && !o.fly && o.s > sim.s - 24 && o.s < sim.s + 32 && Math.abs(o.x - sim.x) < 2.2,
    )
  )
}

/** 一前一后夹之前：旁边至少有一条道是空的，你能躲出去。 */
const way = (sim: Sim) =>
  [-1, 1].some((d) => {
    const x = sim.x + d * CFG.laneW
    return (
      Math.abs(x) < ROAD_HALF - 0.9 &&
      !sim.vehicles.some(
        (o) => !o.fly && o.s > sim.s - 14 && o.s < sim.s + 45 && Math.abs(o.x - x) < SIZE[o.kind].w + 1.1,
      )
    )
  })

/** 两个人商量好一起动手；左右包夹还是一前一后，看他俩当时站在哪。 */
export function pincer(sim: Sim) {
  const moves = sim.rules.team
  if (!moves.length) return
  const foes = sim.vehicles.filter(isFoe),
    [p, q] = foes
  if (p && q && p.rival.move?.team && q.rival.move?.team) return meet(sim, p, q)
  if (foes.length !== 2) return stop(sim, foes)
  // 装了脑子的，两个人都想一起上才商量
  if (sim.brain && foes.some((o) => o.rival.mind?.act !== 'team')) return stop(sim, foes)
  if (foes.some((o) => o.rival.ahead)) {
    sim.pincerAt = sim.time // 人还没到齐，到齐了马上商量
    return stop(sim, foes)
  }
  if (foes.some((o) => o.rival.move || o.rival.stun > 0) || sim.time < sim.pincerAt) return stop(sim, foes)
  // 凑不成就先算了，各打各的，过几秒再试。
  if (sim.time > sim.pincerAt + 12 * sim.rules.itch) {
    sim.pincerAt = sim.time + 3
    return stop(sim, foes)
  }
  // 站位变了就换一招：前面那个被你超了，或者有一个冲到你前面去了。
  const leads = [p!.s - sim.s, q!.s - sim.s],
    low = Math.min(...leads),
    high = Math.max(...leads)
  if ((sim.team === 'box' && high < -4) || (sim.team === 'pincer' && low < -10 && high > 10)) sim.team = null
  if (!sim.team) {
    // 已经一前一后了就前后夹，都在一头就左右包；偶尔反着来，免得猜得到。
    const split = low * high < 0,
      fit = split !== sim.luck() < 0.2 ? 'box' : 'pincer'
    sim.team = moves.includes(fit) ? fit : moves[0]!
  }
  const ready = sim.team === 'box' ? box(sim, p!, q!) : flank(sim, p!, q!)
  if (!ready) return
  sim.pincerAt = sim.time + CFG.pincer.rest * sim.rules.itch
  sim.events.push({ type: sim.team })
  stop(sim, foes)
}
function stop(sim: Sim, foes: Foe[]) {
  if (!sim.team) return
  sim.team = null
  for (const o of foes) o.rival.post = null
}

function flank(sim: Sim, p: Foe, q: Foe) {
  // 谁左谁右定下来就不换，除非两个人已经明显错开。
  const [a, b] = (Math.abs(p.x - q.x) > 1.5 ? p.x < q.x : p.id < q.id) ? [p, q] : [q, p]
  a.rival.post = { side: -1, lead: 0 }
  b.rival.post = { side: 1, lead: 0 }
  const set = (o: Foe, side: number) => {
    const wide = (o.x - sim.x) * side
    return Math.abs(o.s - sim.s) < 3.4 && wide > 2.1 && wide < 5.6
  }
  if (!set(a, -1) || !set(b, 1) || !fair(sim)) return false
  const move = { kind: 'side', wind: CFG.pincer.wind, go: 0.75, hold: sim.v, team: true } as const
  a.rival.move = { ...move, dir: 1 }
  b.rival.move = { ...move, dir: -1 }
  return true
}

function box(sim: Sim, p: Foe, q: Foe) {
  const B = CFG.box,
    [front, back] = p.s > q.s ? [p, q] : [q, p]
  front.rival.post = { side: 0, lead: B.front }
  back.rival.post = { side: 0, lead: -B.back }
  const set = (o: Foe, side: number) => {
    const lead = (o.s - sim.s) * side
    return lead > 8.5 && lead < 23 && Math.abs(o.x - sim.x) < 1.6
  }
  if (!set(front, 1) || !set(back, -1) || !fair(sim) || !way(sim)) return false
  front.rival.move = { kind: 'block', wind: B.wind, go: 1.2, dir: 0, team: true }
  back.rival.move = { kind: 'rear', wind: B.wind, go: 1.2, dir: 0, team: true }
  return true
}

/** 两个都扑出来了，中间没有你，就是他俩互撞。 */
function meet(sim: Sim, p: Foe, q: Foe) {
  if (p.rival.move!.wind > 0 || q.rival.move!.wind > 0) return
  const [a, b] = p.x < q.x ? [p, q] : [q, p],
    long = p.rival.move!.kind !== 'side',
    wide = Math.abs(a.x - b.x),
    apart = Math.abs(a.s - b.s)
  if (wide > SIZE.car.w * 2 + (long ? -0.2 : 0.45) || apart > SIZE.car.l * 2 + (long ? 0.9 : 0)) return
  addCombo(sim, 2)
  const points = CFG.pincer.points * worth(sim, STRETCH[sim.stretch].rival)
  award(sim, 'pincer', points, true)
  sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.pincer.nitro)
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
    if (!sim.closed) sim.smashed++
    settle(sim, r, 'ko')
  }
}
