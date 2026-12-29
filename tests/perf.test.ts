import { describe, expect, it } from 'vitest'
import { deviceOf, scrubError } from '../src/feedback'
import { LEVELS, frameStats, governor } from '../src/perf'

/** 按级别给帧时间，跑若干秒，返回最后停在哪级。 */
const play = (start: number, cost: (level: number) => number, seconds = 60) => {
  const g = governor(start)
  for (let t = 0; t < seconds;) {
    const dt = cost(g.level)
    g.feed(dt)
    t += dt
  }
  return g.level
}
describe('自动画质', () => {
  it('不卡就不降', () => expect(play(0, () => 1 / 60)).toBe(0))
  it('降到不卡为止', () => expect(play(0, (l) => [0.04, 0.028, 0.016, 0.012][l]!)).toBe(2))
  it('一直卡但有好转，留在最省的一级', () => {
    expect(play(0, (l) => [0.09, 0.07, 0.05, 0.035][l]!, 120)).toBe(LEVELS.length - 1)
  })
  it('手机限 30 帧时降了没用，还回去', () => expect(play(1, () => 1 / 30)).toBe(1))
  it('偶尔顿一下、切后台回来不降', () => {
    let n = 0
    expect(play(0, () => (++n % 200 === 0 ? 0.1 : n % 900 === 0 ? 3 : 1 / 60))).toBe(0)
  })
})
it('帧率：平均和最卡的二十分之一', () => {
  const bins = new Uint32Array(121)
  expect(frameStats(bins)).toBeNull()
  bins[16] = 900
  bins[50] = 100
  const f = frameStats(bins)!
  expect(f.low).toBe(20)
  expect(f.fps).toBeGreaterThan(48)
})
it('报错里不带本机路径和网址', () => {
  for (const s of [
    'x at file:///C:/Users/Zhang%20San/night.html:1:2',
    'fail C:\\Users\\Zhang San\\Downloads\\a.html',
    'https://a.example/Zhang?q=1 broke',
    'open /Users/Zhang/a.html',
  ])
    expect(scrubError(s)).not.toMatch(/Zhang|San/)
})
it('认得出常见设备', () => {
  const ios =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
  expect(deviceOf(`${ios} Mobile/15E148 MicroMessenger/8.0.50`)).toBe('iPhone iOS 18，微信 8')
  expect(deviceOf(`${ios} Version/18.2 Mobile/15E148 Safari/604.1`)).toBe('iPhone iOS 18，Safari 18')
  expect(
    deviceOf(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
    ),
  ).toBe('Windows，Edge 143')
  expect(deviceOf('Mozilla/5.0 (Linux; Android 15; K) Chrome/143.0.0.0 Mobile Safari/537.36')).toBe(
    '安卓 15，Chrome 143',
  )
})
