import { expect, it } from 'vitest'
import { playBot } from './bot'

it('幼儿园最好开，极难和地狱依次更难，也不好刷分', () => {
  const [kids, hard, extreme, hell] = (['kids', 'hard', 'extreme', 'hell'] as const).map((level) => {
    const n = level === 'kids' ? 10 : 40,
      r = Array.from({ length: n }, (_, i) =>
        playBot(300 + i, 0.35, true, true, 'drizzle', i % 2 ? 'electric' : 'fuel', level),
      ),
      sum = (f: (x: (typeof r)[0]) => number) => r.reduce((a, b) => a + f(b), 0)
    return {
      days: sum((x) => x.days) / n,
      far: sum((x) => x.sim.s) / n,
      rate: sum((x) => x.sim.score) / sum((x) => x.sim.s),
    }
  })
  expect(kids!.days).toBeGreaterThan(5)
  expect(hard!.far).toBeGreaterThan(extreme!.far)
  expect(extreme!.far).toBeGreaterThan(hell!.far)
  expect(Math.max(extreme!.rate, hell!.rate)).toBeLessThan(hard!.rate * 1.3)
}, 90000)
