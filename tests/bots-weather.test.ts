import { expect, it } from 'vitest'
import { WEATHERS, type Weather } from '../src/game/weather'
import { playBot } from './bot'

it('六种天气机器人都跑得通', () => {
  const days = (w: Weather) =>
    Array.from({ length: 36 }, (_, i) => playBot(300 + i, 0.35, true, true, w).days).reduce((a, b) => a + b) /
    36
  const all = Object.fromEntries(WEATHERS.map((w) => [w, days(w)])) as Record<Weather, number>
  console.log(JSON.stringify(all))
  expect(Math.min(...Object.values(all))).toBeGreaterThan(0.9) // 36 局的均值上下能晃两三成
  // 机器人雪天和晴夜的天数差不出高下（90 把也分不开），滑不滑由 weather.test 直接量刹车和抓地。
}, 120000)
