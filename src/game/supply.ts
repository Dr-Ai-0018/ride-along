import { CFG, laneX } from './config'
import type { Member } from './usage'
import { addCombo, award } from './scoring'
import type { Sim } from './sim'

// 氮气罐和路上的残骸。

export function deliver(sim: Sim) {
  if (sim.cansLeft <= 0) return
  const end = sim.dayStart + sim.dayLength,
    due = sim.s >= sim.nextCan,
    live = sim.live[0]
  const early = live && sim.s >= sim.nextCan - CFG.cans.minGap * 0.75
  if ((!due && !early) || sim.s + CFG.cans.ahead > end - 30) return
  const friends = sim.usage.friends,
    h = sim.hour,
    y = Math.max(0, sim.day - 1)
  // 没有真人请求，就按记录里这个钟点最可能在线的人来送。
  const weights = friends.map((f) => (f.hours[y]?.[h] ?? 0) + 0.2),
    sum = weights.reduce((a, b) => a + b, 0)
  let pick = sim.rng() * sum,
    from: Member = friends[0]!
  for (let i = 0; i < friends.length; i++) {
    pick -= weights[i]!
    if (pick <= 0) {
      from = friends[i]!
      break
    }
  }
  if (live) {
    from = live
    sim.live.shift()
  }
  sim.cansLeft--
  const lane = Math.floor(sim.rng() * CFG.lanes),
    at = sim.s + CFG.cans.ahead
  sim.cans.push({ id: sim.nextId++, x: laneX(lane), s: at, from, live: !!live, taken: false })
  sim.events.push({ type: 'delivery', from, live: !!live })
  const left = end - sim.s - CFG.cans.ahead
  sim.nextCan = sim.s + Math.max(CFG.cans.minGap, sim.cansLeft > 0 ? left / (sim.cansLeft + 0.4) : 0)
}

export function pickups(sim: Sim) {
  for (const c of sim.cans)
    if (!c.taken && Math.abs(c.s - sim.s) < 3 && Math.abs(c.x - sim.x) < 1.9) {
      c.taken = true
      sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.nitro.can)
      award(sim, 'can', CFG.score.can * sim.stake)
      addCombo(sim, 1)
      sim.events.push({ type: 'can', from: c.from, live: c.live })
    }
  for (const w of sim.wrecks)
    if (!w.taken && Math.abs(w.s - sim.s) < 4 && Math.abs(w.x - sim.x) < 2.6) {
      w.taken = true
      const pts = CFG.score.wreck * sim.stake
      award(sim, 'wreck', pts)
      sim.events.push({ type: 'wreck', name: w.name, words: w.words, points: Math.round(pts) })
    }
  sim.cans = sim.cans.filter((c) => !c.taken && c.s > sim.s - 12)
}
