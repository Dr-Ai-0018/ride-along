import { expect, it } from 'vitest'
import { checkBrain, netBrain, type BrainFile } from '../src/game/brain'
import { DIFFICULTY } from '../src/game/difficulty'
import file from '../src/game/hell-brain.json'
import { Sim } from '../src/game/sim'
import { demoUsage } from '../src/game/usage'

it('自带的地狱脑子装得上，咬得到你，车速不出格', () => {
  expect(checkBrain(file as BrainFile)).toBeNull()
  let near = 0,
    top = 0
  for (const seed of [6, 7]) {
    const s = new Sim(demoUsage(), seed)
    s.rules = DIFFICULTY.hell
    s.brain = netBrain(file as BrainFile)
    s.setPassengers([])
    s.startDay(0)
    for (let i = 0; i < 60 * 80; i++) {
      s.armor = 9
      s.storm = 150
      s.step(1 / 60, { steer: 0, throttle: 1, boost: false })
      for (const o of s.vehicles)
        if (o.rival?.state === 'race') {
          top = Math.max(top, o.v)
          if (Math.abs(o.s - s.s) < 25) near++
        }
    }
  }
  expect(near).toBeGreaterThan(60)
  expect(top).toBeGreaterThan(50)
  expect(top).toBeLessThan(110)
})
