import { describe, expect, it } from 'vitest'
import { CFG } from '../src/game/config'
import { Sim } from '../src/game/sim'
import type { Input } from '../src/game/types'
import { demoUsage } from '../src/game/usage'
import { planWeather, type Weather } from '../src/game/weather'

const idle: Input = { steer: 0, throttle: 0, boost: false },
  u = demoUsage()

describe('天气', () => {
  const at = (w: Weather, v = 50) => {
    const s = new Sim(u, 5)
    s.weatherPick = w
    s.startDay(0)
    s.v = v
    return s
  }
  const stopIn = (w: Weather, tunnel = false) => {
    const s = at(w)
    if (tunnel) s.zone = { at: s.s + 100, from: 'city', to: 'city', half: 400 }
    const from = s.s
    for (let i = 0; i < 900 && s.v > 0.5; i++) {
      s.vehicles = []
      s.step(1 / 60, { ...idle, throttle: -1 })
    }
    return s.s - from
  }
  const pushed = (w: Weather) => {
    const s = at(w, 45)
    s.x = 0
    s.turns = [{ s: s.s + 5, len: 200, k: 0.0045 }]
    for (let i = 0; i < 90; i++) {
      s.vehicles = []
      s.v = 45
      s.step(1 / 60, idle)
    }
    return -s.x
  }
  it('路越滑，同一个弯推得越远，刹得越长；隧道里不受影响', () => {
    expect(stopIn('snow')).toBeGreaterThan(stopIn('downpour') * 1.15)
    expect(stopIn('downpour')).toBeGreaterThan(stopIn('clear') * 1.15)
    expect(stopIn('snow', true)).toBeCloseTo(stopIn('clear', true), 5)
    expect(pushed('downpour')).toBeGreaterThan(pushed('drizzle') + 0.3)
    expect(pushed('drizzle')).toBeGreaterThan(pushed('clear') + 0.3)
  })
  it('手选的雾到日出也不改', () => {
    const s = at('fog')
    s.startDay(2)
    expect(s.weather).toBe('fog')
  })
  it('一趟里前六种不重样，过站接着上一段，半路慢慢变', () => {
    for (let i = 0; i < 50; i++) {
      const p = planWeather(i, CFG.day.count)
      expect(p[2]).toBe('clear')
      expect(new Set(p.slice(0, 6)).size).toBe(6)
      expect(p.length).toBeGreaterThan(CFG.day.count)
      p.forEach((w, k) => k && expect(w).not.toBe(p[k - 1]))
    }
    const s = new Sim(u, 5)
    s.weatherPick = 'auto'
    s.startDay(0)
    s.vehicles = []
    let last = s.sky.fog + s.sky.wet + s.sky.snow,
      jump = 0
    while (!s.events.some((e) => e.type === 'dayEnd')) {
      s.vehicles = []
      s.storm = 150
      s.step(1 / 60, idle)
      const now = s.sky.fog + s.sky.wet + s.sky.snow
      jump = Math.max(jump, Math.abs(now - last))
      last = now
    }
    expect(jump).toBeLessThan(0.02)
    expect(s.weather).toBe(s.weatherPlan[1])
    const before = { ...s.sky }
    s.startDay(1, 'roll')
    expect(s.sky).toEqual(before)
  })
})
