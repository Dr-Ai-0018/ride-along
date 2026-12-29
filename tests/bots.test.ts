import { expect, it } from 'vitest'
import { playBot } from './bot'

it('难度：越熟练走得越远，新手也能过第一天，高手不会必胜', () => {
  const stat = (react: number, nitro = true) => {
    const r = Array.from({ length: 40 }, (_, i) => playBot(100 + i, react, nitro))
    return {
      days: r.reduce((a, b) => a + b.days, 0) / 40,
      day1: r.filter((x) => x.days >= 1).length / 40,
      clear: r.filter((x) => x.days === 7).length / 40,
      min: r.reduce((a, b) => a + b.sim.time, 0) / 40 / 60,
      score: Math.round(r.reduce((a, b) => a + b.sim.score, 0) / 40),
      near: r.reduce((a, b) => a + b.sim.near, 0) / 40,
      storm: r.filter((x) => x.sim.dead === 'storm').length,
    }
  }
  const good = stat(0.12),
    mid = stat(0.35),
    low = stat(1.4) // 走神的人；0.7 秒的和熟手差得不稳，靠运气
  console.log(JSON.stringify({ good, mid, low, midNoNitro: stat(0.35, false) }, null, 1))
  expect(Math.min(good.days, mid.days)).toBeGreaterThan(low.days)
  expect(low.day1).toBeGreaterThan(0.5)
  expect(good.clear).toBeLessThan(0.95)
}, 120000)
