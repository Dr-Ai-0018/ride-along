import { expect, it } from 'vitest'
import { demoUsage } from '../src/game/usage'
import { CFG } from '../src/game/config'
import { takeHome } from '../src/game/stats'
import { DIFFICULTY, difficulties } from '../src/game/difficulty'
import { Sim } from '../src/game/sim'
import { SOURCES, addCombo, award, bank, once, total, worth } from '../src/game/scoring'
import { playBot } from './bot'

it('总分永远等于账本各项之和，每项都是非负的有限数', () => {
  for (const level of ['kids', 'extreme'] as const) {
    const { sim } = playBot(41, 0.3, true, true, 'snow', 'fuel', level)
    expect(sim.score).toBeGreaterThan(1000)
    expect(sim.score).toBe(total(sim.ledger))
    for (const k of SOURCES) {
      expect(sim.ledger[k]).toBeGreaterThanOrEqual(0)
      expect(Number.isFinite(sim.ledger[k])).toBe(true)
    }
  }
}, 30000)

it('坏数进不了账，奖金兑过一次就没了', () => {
  const s = new Sim(demoUsage(), 1)
  for (const n of [-5, 0, NaN, Infinity]) expect(award(s, 'near', n, true)).toBe(0)
  expect([s.score, s.pot]).toEqual([0, 0])
  addCombo(s, 12)
  award(s, 'near', 1000, true)
  bank(s)
  const once = s.score
  expect(once).toBeGreaterThan(1000)
  bank(s)
  expect(s.score).toBe(once)
})

it('过站不选人一直开，分数、连击、超车数都不涨', () => {
  const s = new Sim(demoUsage(), 5)
  s.rules = DIFFICULTY.hell
  s.startDay(0, true)
  s.merged = true
  s.combo = 20
  s.comboLeft = 3
  s.waiting = true
  const was = [s.score, s.combo, s.near, s.smashed, s.beaten],
    from = s.s
  for (let i = 0; i < 60 * 40; i++) {
    s.armor = 3
    s.storm = 150
    s.nitro = 100
    s.step(1 / 60, { steer: Math.sin(i / 40), throttle: 1, boost: i % 90 < 45 })
    // 撞车断连是真的，涨不了
    expect(s.combo).toBeLessThanOrEqual(20)
  }
  expect(s.s - from).toBeGreaterThan(1000)
  expect([s.score, s.near, s.smashed, s.beaten]).toEqual([was[0], was[2], was[3], was[4]])
})

it('加成全部相乘：每多凑一样都更多，十五倍以内原样，叠满也不离谱', () => {
  const s = new Sim(demoUsage(), 1)
  s.combo = 5
  expect(worth(s, 2)).toBeCloseTo(2 * s.comboBonus * s.stake, 9)
  let last = 0
  for (const act of [1, 2, 4, 8, 24, 48]) {
    s.combo = 999
    s.day = 6
    const now = worth(s, act)
    expect(now).toBeGreaterThan(last * 1.3)
    last = now
  }
  // 满连击、第七段，喷着氮气撞金车，一下不到两万
  expect(CFG.score.smash * worth(s, 24)).toBeLessThan(20000)
})

it('同一段路里，反复换挡和逃沙暴只给一次分，下一段再给', () => {
  const s = new Sim(demoUsage(), 1)
  expect([once(s, 'escape'), once(s, 'escape'), once(s, 'shift3')]).toEqual([true, false, true])
  s.startDay(1, 'roll')
  expect(once(s, 'escape')).toBe(true)
})

it('难度倍率逐档上升，到手分只乘一次', () => {
  const rates = difficulties.map((l) => DIFFICULTY[l].rate)
  expect(rates).toEqual([...rates].sort((a, b) => a - b))
  expect(DIFFICULTY.normal.rate).toBe(1)
  expect(takeHome(1000, 'clear', DIFFICULTY.extreme.rate)).toBe(4200)
  expect(takeHome(1000, 'crash', DIFFICULTY.kids.rate)).toBe(70)
})

it('自己换挡多拿，开辅助少拿；中途切手动不算数', () => {
  const s = new Sim(demoUsage(), 1),
    go = () => s.step(1 / 60, { steer: 0, throttle: 0, boost: false })
  s.fresh()
  s.gearbox = 'manual'
  go()
  expect(s.rate).toBe(1.5)
  s.gearbox = 'auto'
  go()
  s.gearbox = 'manual'
  go()
  expect(s.rate).toBe(1)
  s.fresh()
  s.gearbox = 'semi'
  s.ease = s.autoGas = true // 普通档本来就自动巡航，自动油门不扣
  go()
  expect(s.rate).toBeCloseTo(1.08)
  s.rules = DIFFICULTY.hard
  expect(s.rate).toBeCloseTo(1.8 * 1.08 * 0.9)
  s.fresh()
  s.ease = s.autoGas = false
  s.vehicle = 'electric'
  s.gearbox = 'manual'
  expect(s.rate).toBe(1.8)
})
