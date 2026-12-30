import { expect, it } from 'vitest'
import { DIFFICULTY, ROMP } from '../src/game/difficulty'
import { Sim } from '../src/game/sim'
import { demoUsage } from '../src/game/usage'

/** 全程按住氮气，方向左右乱打。 */
function rampage(seed: number, boost: boolean) {
  const s = new Sim(demoUsage(), seed)
  s.rules = ROMP
  s.setPassengers([])
  s.fresh()
  s.startDay(0)
  let trucks = 0,
    empty = 0,
    hits = 0,
    low = 100,
    gap = 0
  for (let t = 0; t < 90 && !s.dead; t += 1 / 60) {
    s.step(1 / 60, { steer: Math.sin(t * 1.3 + seed), throttle: 1, boost, drift: false })
    low = Math.min(low, s.nitro)
    if (t > 8 && boost && !s.boosting) gap++
    for (const e of s.drain()) {
      if (e.type === 'smash' && e.kind === 'truck') trucks++
      if (e.type === 'empty' || e.type === 'dry') empty++
      if (e.type === 'hit') hits++
    }
  }
  return { s, trucks, empty, hits, low, gap }
}
it('无限氮气：一直喷不断，货车也撞飞，车撞不坏，沙暴不来', () => {
  let trucks = 0
  for (const seed of [1, 2, 3, 4]) {
    const r = rampage(seed, true)
    trucks += r.trucks
    expect(r.empty).toBe(0)
    expect(r.hits).toBe(0)
    expect(r.gap).toBe(0)
    expect(r.low).toBe(100)
    expect(r.s.smashed).toBeGreaterThan(15)
    expect(r.s.dead).toBeNull()
    expect(r.s.engulf).toBe(0)
  }
  expect(trucks).toBeGreaterThan(0)
})
it('不喷的时候撞上去也不坏，连击留着', () => {
  const rs = [1, 2, 3, 4].map((n) => rampage(n, false))
  expect(rs.reduce((n, r) => n + r.hits, 0)).toBeGreaterThan(0)
  for (const { s } of rs) {
    expect(s.armor).toBe(s.armorMax)
    expect(s.dead).toBeNull()
  }
})
it('六档难度都没有这些', () => {
  for (const r of Object.values(DIFFICULTY)) expect(r.free).toBe(false)
})
