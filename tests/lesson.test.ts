import { expect, it } from 'vitest'
import { Lesson } from '../src/game/lesson'
import { Sim } from '../src/game/sim'
import type { VehicleType } from '../src/game/config'
import type { Input } from '../src/game/types'
import { demoUsage } from '../src/game/usage'

const idle = { steer: 0, throttle: 0, boost: false, drift: false } as Input
function take(
  how: (l: Lesson, s: Sim) => Partial<Input>,
  sec = 150,
  vehicle: VehicleType = 'fuel',
  auto = false,
) {
  const s = new Sim(demoUsage(), 7)
  s.vehicle = vehicle
  const l = new Lesson(s, auto, false),
    said = new Set<string>()
  let t = 0,
    hits = 0
  for (; t < sec && !l.done; t += 1 / 60) {
    const i = { ...idle, ...how(l, s) }
    if (l.flow(i) > 0) {
      s.step((1 / 60) * l.flow(i), i)
      const e = s.drain()
      hits += e.filter((x) => x.type === 'hit').length
      l.after(1 / 60, e)
    }
    said.add(l.text)
  }
  return { l, s, t, hits, said }
}
/** 照提示按键；靠车和绕车时自己看着打方向。 */
const follow = (l: Lesson, s: Sim): Partial<Input> => {
  const k = l.keys,
    car = s.vehicles.find((o) => !o.fly && o.s > s.s - 6)
  if (l.step === 'near' && car) {
    const to = car.x - Math.sign(car.x - s.x) * 2.6
    return { steer: Math.abs(to - s.x) < 0.15 ? 0 : Math.sign(to - s.x) * 0.5 }
  }
  if (l.step === 'truck' && car && car.s - s.s < 60)
    return { steer: Math.abs(car.x - s.x) < 2.6 ? (s.x > 0 ? -1 : 1) : 0 }
  if (l.step === 'truck') return {}
  return {
    steer: k.includes('left') ? -1 : k.includes('right') ? 1 : 0,
    throttle: k.includes('up') ? 1 : k.includes('down') ? -1 : 0,
    boost: k.includes('boost') && (!car || car.s - s.s < 60),
    drift: k.includes('drift'),
  }
}
it('照着按就能上完，一次没撞，一两分钟的事', () => {
  for (const vehicle of ['fuel', 'electric'] as const)
    for (const auto of [false, true]) {
      const r = take(follow, 150, vehicle, auto)
      expect(r.l.done, `${vehicle} 停在 ${r.l.step}：${r.l.text}`).toBe(true)
      expect(r.hits).toBe(0)
      expect(r.t).toBeLessThan(100)
      expect(r.l.steps.includes('gas')).toBe(!auto)
    }
})
it('什么都不按，世界停着等', () => {
  const { l, s } = take(() => ({}), 20)
  expect(l.step).toBe('gas')
  expect(l.sim.time).toBe(0)
  expect(s.dead).toBeNull()
})
it('该喷氮气时不按就停在车前面，撞不上', () => {
  const r = take((l, s) => (l.step === 'boost' ? {} : follow(l, s)), 80)
  expect(r.l.step).toBe('boost')
  expect(r.hits).toBe(0)
  expect(r.l.flow({ ...idle })).toBe(0)
  expect(r.l.flow({ ...idle, boost: true })).toBe(1)
})
it('乱开也撞不坏，不会到收费站', () => {
  for (const steer of [-1, 0, 1]) {
    const r = take(
      (l, s) => (l.step === 'truck' || l.step === 'near' ? { steer: steer * 0.2 || 0.001 } : follow(l, s)),
      120,
    )
    expect(r.s.dead).toBeNull()
    expect(r.s.armor).toBe(r.s.armorMax)
    expect(r.s.progress).toBeLessThan(0.4)
  }
})
it('靠车时撞飞几辆都会再来一辆，接着能上完', () => {
  for (const boost of [false, true]) {
    const rammed = new Set<number>()
    const r = take((l, s) => {
      const car = s.vehicles.find((o) => !o.fly && o.s > s.s - 6)
      if (l.step !== 'near' || !car || (rammed.size > 2 && !rammed.has(car.id))) return follow(l, s)
      rammed.add(car.id)
      const off = car.x - s.x
      return { steer: Math.abs(off) < 0.1 ? 0 : Math.sign(off) * 0.6, boost }
    })
    expect(rammed.size).toBe(3)
    expect(r.said.has('撞上了。教程里撞不坏，再来一辆')).toBe(true)
    expect(r.l.done, `停在 ${r.l.step}：${r.l.text}`).toBe(true)
  }
})
it('一头撞上货车，绕开以后再来一辆，接着能上完', () => {
  const trucks = new Set<number>()
  let since = 0
  const r = take((l, s) => {
    if (l.step !== 'truck') return follow(l, s)
    for (const o of s.vehicles) if (o.kind === 'truck') trucks.add(o.id)
    if (l.text.startsWith('撞上了')) since++
    return since < 90 ? { steer: 0.01 } : follow(l, s)
  })
  expect(r.hits).toBeGreaterThan(0)
  expect(trucks.size).toBe(2)
  expect(r.l.done, `停在 ${r.l.step}：${r.l.text}`).toBe(true)
})
