import { expect, test } from 'vitest'
import { CFG } from '../src/game/config'
import { DIFFICULTY } from '../src/game/difficulty'
import { Sim } from '../src/game/sim'
import { demoUsage } from '../src/game/usage'

/** 前面空路、一个对手并排开进急弯，看他漂不漂、出弯时氮气和车速剩多少。 */
function bend(level: 'extreme' | 'hell', slide = DIFFICULTY[level].slide) {
  const sim = new Sim(demoUsage(), 11, [], 3)
  sim.rules = { ...DIFFICULTY[level], slide, foes: 0 }
  sim.setPassengers([])
  sim.startDay(0, true)
  sim.turns = [{ s: sim.s + 200, len: 400, k: 0.005 }] as typeof sim.turns
  sim.rivalAt = sim.s
  sim.rivalsLeft = 1
  let slid = 0,
    nitro = 0,
    seen = false,
    inside = 0,
    v = 0
  for (let i = 0; i < 60 * 12; i++) {
    sim.armor = 9
    sim.storm = 180
    sim.nitro = 0
    const foe = sim.vehicles.find((o) => o.rival)
    sim.vehicles = foe ? [foe] : []
    if (foe?.rival) {
      const r = foe.rival
      if (!seen) {
        seen = true
        foe.s = sim.s - 20
        r.state = 'race'
        r.ahead = false
        r.corner = 0.6
        r.finish = sim.s + 3000
      }
      r.itch = 9
      r.move = null
      foe.s = Math.min(foe.s, sim.s - 12) // 别跑到前面收油等人
      if (Math.abs(sim.turnAt(foe.s)) > 0.0035) {
        if (!inside) r.nitro = 5
        r.boosting = false
        inside++
        if (inside < 120) {
          // 只看进弯头两秒，出弯前就开始喷了
          v = foe.v
          nitro = r.nitro
        }
      }
      if (r.drift) slid += 1 / 60
    }
    sim.step(1 / 60, { steer: 0, throttle: 1, boost: false })
    sim.drain()
  }
  return { slid, nitro, v }
}

test('地狱的对手会漂过急弯，比不会漂的快，也攒得多', () => {
  const a = bend('hell'),
    b = bend('hell', 0)
  expect(a.slid).toBeGreaterThan(1)
  expect(b.slid).toBe(0)
  expect(a.v).toBeGreaterThan(b.v + 1)
  expect(a.nitro).toBeGreaterThan(b.nitro + 8)
})

test('极难和以下的对手不会漂', () => {
  for (const [name, rules] of Object.entries(DIFFICULTY)) expect(rules.slide > 0).toBe(name === 'hell')
  expect(bend('extreme').slid).toBe(0)
})

test('地狱对手白攒的氮气比极难少，仍比普通多', () => {
  expect(DIFFICULTY.hell.gas).toBeLessThan(DIFFICULTY.extreme.gas)
  expect(DIFFICULTY.hell.gas).toBeGreaterThan(DIFFICULTY.normal.gas)
  expect(CFG.rival.slide.keep).toBeLessThan(1)
})

test('你刹停时，前面的对手自己开走，也不会慢着车横过来', () => {
  for (const act of [4, 3]) {
    const sim = new Sim(demoUsage(), 11, [], 3)
    sim.rules = { ...DIFFICULTY.hell, foes: 0 }
    sim.brain = { every: 0.1, choose: () => [act, 0] }
    sim.setPassengers([])
    sim.startDay(0, true)
    sim.turns = [{ s: sim.s + 100, len: 3000, k: 0.005 }] as typeof sim.turns
    sim.rivalAt = sim.s
    sim.rivalsLeft = 1
    let slow = 99,
      far = 0,
      t = 0
    for (let i = 0; i < 60 * 14; i++) {
      sim.armor = 9
      sim.storm = 180
      const foe = sim.vehicles.find((o) => o.rival)
      sim.vehicles = foe ? [foe] : []
      if (foe?.rival) {
        const r = foe.rival
        if (!t++) {
          sim.v = foe.v = 60
          foe.s = sim.s + 25
          foe.x = sim.x + 4
          r.state = 'race'
          r.ahead = false
          r.finish = sim.s + 3000
        }
        r.itch = 9
        r.move = null
        if (t > 60) sim.v = 8
        slow = Math.min(slow, foe.v)
        far = Math.max(far, foe.s - sim.s)
        if (r.drift) expect(foe.v).toBeGreaterThan(CFG.rival.slide.min - 5)
      }
      sim.step(1 / 60, { steer: 0, throttle: t > 60 ? 0 : 1, boost: false })
      sim.drain()
    }
    expect(t).toBeGreaterThan(120)
    expect(slow).toBeGreaterThan(CFG.rival.wait - 2)
    expect(far).toBeGreaterThan(150)
  }
})
