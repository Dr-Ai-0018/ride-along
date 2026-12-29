import { expect, it } from 'vitest'
import { DIFFICULTY } from '../src/game/difficulty'
import { playBot } from './bot'

it('难度逐档上升，越难每公里也不会多出一大截分', () => {
  const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map((level) => {
    const r = Array.from({ length: 30 }, (_, i) =>
        playBot(300 + i, 0.35, true, true, 'drizzle', i % 2 ? 'electric' : 'fuel', level),
      ),
      sum = (f: (x: (typeof r)[0]) => number) => r.reduce((a, b) => a + f(b), 0)
    return {
      name: DIFFICULTY[level].name,
      days: sum((x) => x.days) / r.length,
      rate: sum((x) => x.sim.score) / sum((x) => x.sim.s),
    }
  })
  expect(easy!.days).toBeGreaterThan(normal!.days + 0.5)
  expect(normal!.days).toBeGreaterThan(hard!.days)
  expect(hard!.rate).toBeLessThan(normal!.rate * 1.2)
}, 90000)
