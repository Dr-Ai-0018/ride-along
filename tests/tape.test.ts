import { expect, it } from 'vitest'
import { digest, jot, reel, rewind, setTape, taped, watch } from '../src/tape'
import { DIFFICULTY } from '../src/game/difficulty'
import { Sim } from '../src/game/sim'
import { bank } from '../src/game/scoring'
import { demoUsage } from '../src/game/usage'

function drive(on: boolean) {
  const u = demoUsage(),
    s = new Sim(u, 5)
  setTape(on)
  rewind()
  s.rules = DIFFICULTY.hell
  s.setPassengers([])
  s.startDay(0)
  const input = { steer: 0, throttle: 1, boost: false }
  for (let i = 0; i < 60 * 60; i++) {
    s.armor = 9
    s.storm = 150
    s.step(1 / 60, input)
    watch(s, input)
    for (const e of s.drain()) jot(s, e)
  }
  return u
}
it('关着什么都不记', () => {
  drive(false)
  expect(taped()).toBe(false)
  expect(digest()).toEqual([])
})
it('开着记下走位和对手，不带朋友的名字', () => {
  const u = drive(true),
    tape = reel('测试'),
    text = JSON.stringify(tape)
  expect(tape.me.length).toBeGreaterThan(500)
  expect(tape.me.length).toBeLessThan(620)
  expect(tape.foes.length).toBeGreaterThan(50)
  expect(digest().length).toBe(tape.who.length)
  expect(digest()[0]).toMatch(/^1\. 第 1 段/)
  for (const m of u.friends) expect(text).not.toContain(m.name)
  setTape(false)
})
it('到站时入账的连击也算进总分', () => {
  setTape(true)
  rewind()
  const s = new Sim(demoUsage(), 5),
    input = { steer: 0, throttle: 1, boost: false }
  s.setPassengers([])
  s.startDay(0)
  s.step(1 / 60, input)
  watch(s, input)
  s.drain()
  Object.assign(s, { combo: 9, pot: 5000 })
  bank(s)
  for (const e of s.drain()) jot(s, e)
  const file = reel('测试') as { score?: number }
  expect(file.score).toBe(Math.round(s.score))
  expect(file.score).toBeGreaterThan(4000)
  setTape(false)
})
it('装了脑子就记下名字', () => {
  setTape(true)
  rewind()
  const s = new Sim(demoUsage(), 5)
  s.brain = { every: 1, name: '试试', choose: () => [0, 0] }
  s.setPassengers([])
  s.startDay(0)
  watch(s, { steer: 0, throttle: 1, boost: false })
  expect(reel('测试')).toMatchObject({ brain: true, brainName: '试试' })
})
