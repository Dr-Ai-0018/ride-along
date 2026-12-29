import { makeRng } from './rng'
import type { Theme } from './themes'

// 路段类型：同样的路，各有各的开法。

export type Stretch = 'mixed' | 'weave' | 'bends' | 'duel'
interface Rule {
  name: string
  tip: string
  /** 车有多密、穿针和漂移和对手的得分倍率、多来几个对手。 */
  dense: number
  thread: number
  drift: number
  rival: number
  extra: number
}
export const STRETCH: Record<Stretch, Rule> = {
  mixed: { name: '普通路段', tip: '什么都有一点', dense: 1, thread: 1, drift: 1, rival: 1, extra: 0 },
  weave: { name: '车流密', tip: '穿针得分 ×3', dense: 1.22, thread: 3, drift: 1, rival: 1, extra: 0 },
  bends: { name: '连续弯', tip: '漂移得分 ×1.6', dense: 0.72, thread: 1, drift: 1.6, rival: 1, extra: 0 },
  duel: { name: '对手多', tip: '赢对手得分 ×1.5', dense: 0.8, thread: 1, drift: 1, rival: 1.5, extra: 1 },
}
/** 第一天普通，之后三种轮着来，相邻不重样；大桥没有急弯，不排连续弯。 */
export function planStretch(seed: number, route: readonly Theme[]): Stretch[] {
  const r = makeRng(seed * 23 + 11),
    left: Record<string, number> = { weave: 0, bends: 0, duel: 0 }
  return route.reduce<Stretch[]>((out, theme, day) => {
    if (day === 0) return ['mixed']
    const can = (['weave', 'bends', 'duel'] as const).filter(
      (k) => k !== out.at(-1) && !(k === 'bends' && theme === 'bridge'),
    )
    const pick = can.map((k) => [left[k]! + r() * 0.9, k] as const).sort((a, b) => a[0] - b[0])[0]![1]
    left[pick]!++
    return [...out, pick]
  }, [])
}
