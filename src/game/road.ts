import { CFG, type Turn } from './config'
import { makeRng } from './rng'
import type { Stretch } from './stretch'
import { THEMES, type Theme } from './themes'

// 路形：弯道怎么铺、某处有多弯。

/** 一天的脾气：弯之间隔多远、急弯和连弯多加多少。 */
const MOODS = [
  { gap: [150, 170], sharp: 0, link: 0 },
  { gap: [120, 90], sharp: -0.1, link: 0.3 }, // 流畅：连弯多，一个接一个
  { gap: [85, 90], sharp: 0.2, link: 0.1 }, // 扭：急弯密
  { gap: [170, 200], sharp: -0.15, link: 0 }, // 快：直路长
] as const
const TWISTY = { gap: [70, 70], sharp: 0.25, link: 0.25 } as const,
  OPEN = { gap: [190, 190], sharp: -0.2, link: 0 } as const

/** 铺弯道。单独的随机数，不影响车流；同一颗种子、同一天永远一样。 */
export function layTurns(
  seed: number,
  day: number,
  theme: Theme,
  start: number,
  length: number,
  onRamp: boolean,
  stretch: Stretch = 'mixed',
) {
  const turns: Turn[] = []
  const T = CFG.turn,
    r = makeRng(seed * 17 + day * 331 + 7),
    { sharp, double, dense, hardDouble } = THEMES[theme].turns,
    roll = MOODS[Math.floor(r() * MOODS.length)]!,
    mood = stretch === 'bends' ? TWISTY : stretch === 'weave' ? OPEN : roll,
    end = start + length - 160
  const bend = (at: number, dir: number, tight: boolean, long = 1) => {
    const [a, b] = tight ? T.sharp : T.gentle,
      k = a + (b - a) * r(),
      len = tight ? (T.angle * (0.85 + r() * 0.4)) / k : (150 + r() * 130) * long
    turns.push({ s: at, len, k: dir * k })
    return at + len
  }
  let at = start + (onRamp ? 330 : 210) + r() * 130,
    n = 0
  while (at < end - 200) {
    const dir = r() < 0.5 ? -1 : 1,
      q = r(),
      shape = r(),
      linked = double + mood.link,
      hard = sharp > 0 ? sharp + mood.sharp : 0
    // 第一个弯总是急弯（大桥除外），早点让人漂起来。
    if (n > 0 && q < linked) {
      if (shape < 0.45) at = bend(bend(at, dir, hardDouble) + 30, -dir, hardDouble)
      else if (shape < 0.72)
        // 三连弯：左右左，短而快
        at = bend(bend(bend(at, dir, false, 0.6) + 22, -dir, false, 0.6) + 22, dir, false, 0.6)
      // 同向两连弯：先缓后急，以为过去了其实还没完
      else at = bend(bend(at, dir, false, 0.7) + 40, dir, sharp > 0)
    } else if (sharp > 0 && (n === 0 || q < linked + hard)) at = bend(at, dir, true)
    else at = bend(at, dir, false, shape < 0.35 ? 1.7 : 1)
    n++
    at += (mood.gap[0] + r() * mood.gap[1]) * (dense ? 0.72 : 1)
  }
  return turns.filter((t) => t.s + t.len < end)
}

/** 某处的曲率，进出弯各有一段过渡。 */
export function curveAt(turns: Turn[], s: number) {
  for (const t of turns)
    if (s > t.s && s < t.s + t.len)
      return t.k * Math.min(1, (s - t.s) / CFG.turn.ease, (t.s + t.len - s) / CFG.turn.ease)
  return 0
}
