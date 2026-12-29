import { expect, it } from 'vitest'
import { Sim } from '../src/game/sim'
import type { Input } from '../src/game/types'
import { demoUsage } from '../src/game/usage'
import type { Weather } from '../src/game/weather'

/** 空的急弯里保持 45 米/秒开一阵，看被推出去多远、甩没甩尾。 */
function corner(tyre: boolean, weather: Weather, input: Partial<Input>, frames = 90, x = 0) {
  const s = new Sim(demoUsage(), 1)
  s.weatherPick = weather
  s.setPassengers([])
  s.startDay(0)
  s.tyre = tyre
  s.spawnAt = 1e9
  s.rivalsLeft = 0
  s.vehicles = []
  s.x = x
  s.pedal = input.throttle === 1 ? 1 : 0
  s.turns = [{ ...s.turns[0]!, s: s.s - 60, len: 400, k: 0.0045 }]
  s.drain()
  let tail = 0
  for (let i = 0; i < frames; i++) {
    s.v = 45
    s.storm = 150
    s.step(1 / 60, { steer: 0, throttle: 0, boost: false, ...input })
    tail = Math.max(tail, Math.abs(s.tail))
  }
  return { x: s.x, vx: s.vx, tail, s, seen: s.drain().map((e) => e.type) }
}

it('急弯踩满往外推得多，松油收回来', () => {
  const gas = corner(true, 'drizzle', { throttle: 1 }),
    lift = corner(true, 'drizzle', {}),
    old = corner(false, 'drizzle', { throttle: 1 })
  expect(gas.x).toBeLessThan(old.x - 0.4)
  expect(lift.x).toBeGreaterThan(old.x + 0.2)
})
it('猛刹时方向变钝', () => {
  const turn = (throttle: number) => corner(true, 'drizzle', { steer: 1, throttle }, 45, -6).vx
  expect(turn(-1)).toBeLessThan(turn(0) * 0.8)
})
it('雪地给油甩尾，松油就回正；干地不会', () => {
  const snow = corner(true, 'snow', { throttle: 1 })
  expect(snow.tail).toBeGreaterThan(0.6)
  expect(snow.seen).toContain('tail')
  for (let i = 0; i < 60; i++) snow.s.step(1 / 60, { steer: 0, throttle: 0, boost: false })
  expect(Math.abs(snow.s.tail)).toBeLessThan(0.05)
  expect(corner(true, 'clear', { throttle: 1 }).tail).toBe(0)
  expect(corner(true, 'snow', {}).tail).toBe(0)
})
it('关着就是原版', () => {
  const s = corner(false, 'snow', { throttle: 1 })
  expect(s.tail).toBe(0)
  expect(s.seen).not.toContain('tail')
})
