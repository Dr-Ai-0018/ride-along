import { expect, it } from 'vitest'
import { CFG } from '../src/game/config'
import { safeSpeed } from '../src/game/ease'
import { Sim } from '../src/game/sim'
import { WEATHER, type Weather } from '../src/game/weather'
import { demoUsage } from '../src/game/usage'

/** 空路，前面 200 米一个急弯，一直踩油门、不打方向。 */
function bend(ease: boolean, weather: Weather, extra = {}) {
  const s = new Sim(demoUsage(), 1)
  s.weatherPick = weather
  s.setPassengers([])
  s.startDay(0)
  s.ease = ease
  s.spawnAt = 1e9
  s.rivalsLeft = 0
  s.vehicles = []
  s.v = 60
  s.x = 0
  const at = s.s + 200
  s.turns = [{ ...s.turns[0]!, s: at, len: 160, k: 0.0052 }]
  let entry = 0,
    scraped = false
  for (let i = 0; i < 60 * 12 && s.s < at + 160; i++) {
    s.storm = 150
    s.nitro = 90
    s.step(1 / 60, { steer: 0, throttle: 1, boost: false, ...extra })
    if (!entry && s.s >= at) entry = s.v
    scraped ||= s.scraping !== 0
  }
  return { s, entry, scraped }
}

it.each(['clear', 'drizzle', 'snow'] as const)('入弯前减到安全车速，关着就不管：%s', (w) => {
  expect(WEATHER[w]).toBeTruthy()
  const on = bend(true, w),
    off = bend(false, w)
  expect(on.entry).toBeLessThan(safeSpeed(on.s, 0.0052) + 3)
  expect(on.entry).toBeGreaterThan(20)
  expect(off.entry).toBeGreaterThan(on.entry + 5)
})
it('喷氮气、漂移时不插手', () => {
  expect(bend(true, 'drizzle', { boost: true }).entry).toBeGreaterThan(CFG.speed.fast)
})
