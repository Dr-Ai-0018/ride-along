import { expect, it, vi } from 'vitest'
import { CFG } from '../src/game/config'
import { drive } from '../src/game/driving'
import { Sim } from '../src/game/sim'
import { demoUsage } from '../src/game/usage'

function car(v: number, vehicle: Sim['vehicle'] = 'electric') {
  const sim = new Sim(demoUsage(), 1)
  sim.vehicle = vehicle
  sim.startDay(0)
  sim.turns = []
  sim.v = v
  return sim
}

function pedal(sim: Sim, throttle: number, frames: number, clutch = false) {
  for (let i = 0; i < frames; i++) {
    sim.time += 1 / 60
    drive(sim, 1 / 60, { steer: 0, throttle, boost: false, clutch })
  }
  return sim.v
}

it('油车自动挡仍按原曲线跑，电车起步快、高速收力、极速稍低，松油回电', () => {
  expect(pedal(car(0, 'fuel'), 1, 60)).toBeCloseTo(16)
  expect(pedal(car(0), 1, 60)).toBeGreaterThan(24)
  expect(pedal(car(53, 'fuel'), 1, 60)).toBeCloseTo(58)
  expect(pedal(car(53), 1, 60)).toBeLessThan(58)
  const ev = car(53)
  expect(pedal(ev, 1, 180)).toBeLessThan(pedal(car(53, 'fuel'), 1, 180))
  expect(ev.power).toBeGreaterThan(0)
  expect(pedal(ev, 0, 30)).toBeLessThan(pedal(car(60, 'fuel'), 0, 30))
  expect(ev.power).toBeLessThan(0)
  expect(ev.charge).toBeGreaterThan(0)
})

it('电车忽略手动挡、离合和换挡', () => {
  const ev = car(12)
  ev.gearbox = 'manual'
  ev.shift(1)
  pedal(ev, 1, 30, true)
  ev.shift(-1)
  expect(ev.v).toBeCloseTo(pedal(car(12), 1, 30))
  expect(ev.gear).toBe(1)
  expect(ev.clutch).toBe(false)
  expect(ev.drain()).toEqual([])
})

it('点刹不能攒电，深刹充满后给油只弹一次，不送分和氮气', () => {
  const ev = car(40)
  for (let i = 0; i < 15; i++) {
    pedal(ev, -1, 5)
    pedal(ev, 1, 5)
  }
  expect(ev.charge).toBe(0)
  pedal(ev, -1, 48)
  expect(ev.charge).toBe(1)
  const before = ev.v
  const control = car(before)
  control.nitro = ev.nitro
  const score = ev.score
  const start = ev.s
  expect(pedal(ev, 1, 2)).toBeGreaterThan(pedal(control, 1, 2) + 5)
  expect(ev.charge).toBe(0)
  expect(ev.nitro).toBeCloseTo(control.nitro)
  expect(ev.score - score).toBeCloseTo((ev.s - start) * CFG.score.meter * ev.stake)
  expect(ev.drain()).toEqual([{ type: 'launch', charge: 1 }])
})

it('漂亮出弯不用攒满，收漂后给油能花掉这一弯回收的电', () => {
  const ev = car(45)
  ev.turns = [{ s: -50, len: 200, k: 0.004 }]
  for (let i = 0; i < 90; i++) {
    ev.time += 1 / 60
    drive(ev, 1 / 60, { throttle: 1, steer: i === 0 ? 1 : 0, drift: true, boost: false })
  }
  const charge = ev.charge
  expect(charge).toBeGreaterThan(0)
  expect(charge).toBeLessThan(1)
  pedal(ev, 1, 1)
  const stored = ev.charge
  pedal(ev, 1, 1)
  expect(ev.drain()).toContainEqual({ type: 'launch', charge: stored })
  expect(ev.charge).toBe(0)
})

it('旧存档默认开油车，换电车保留原变速箱和最好成绩', async () => {
  const saved = new Map([
    ['nc:gearbox', '"manual"'],
    ['nc:best', '12345'],
  ])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => saved.set(k, v),
  })
  try {
    const { useGame, live, setVehicle } = await import('../src/session')
    expect(live.sim.vehicle).toBe('fuel')
    expect(useGame.getState()).toMatchObject({ gearbox: 'manual', best: 12345 })
    setVehicle('electric')
    expect(saved.get('nc:vehicle')).toBe('"electric"')
    expect(saved.get('nc:gearbox')).toBe('"manual"')
  } finally {
    vi.unstubAllGlobals()
  }
})
