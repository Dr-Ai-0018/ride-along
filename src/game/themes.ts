import { makeRng } from './rng'

// 场景的玩法设定。加新场景：在这里加一项，再到 scene/looks.ts 配画面。

interface ThemeRule {
  name: string
  /** 弯道性格：急弯占比、S 弯占比、弯之间是不是挨得近、S 弯是不是急弯。sharp 为 0 就没有急弯。 */
  turns: { sharp: number; double: number; dense: boolean; hardDouble: boolean }
  /** 进出都要穿隧道。 */
  tunnel: boolean
}
export const THEMES = {
  city: { name: '城区', turns: { sharp: 0.35, double: 0.2, dense: false, hardDouble: false }, tunnel: false },
  mountain: {
    name: '盘山路',
    turns: { sharp: 0.5, double: 0.35, dense: true, hardDouble: true },
    tunnel: true,
  },
  bridge: {
    name: '跨海大桥',
    turns: { sharp: 0, double: 0.15, dense: false, hardDouble: false },
    tunnel: false,
  },
} satisfies Record<string, ThemeRule>

export type Theme = keyof typeof THEMES
/** 不指定时的场景顺序，测试和截图用它。 */
export const ROUTE: Theme[] = ['city', 'mountain', 'bridge']
/** 每把重排场景：相邻两天不重样，三天里三种都走到。 */
export function planRoute(seed: number, days: number): Theme[] {
  const r = makeRng(seed * 19 + 5),
    out: Theme[] = []
  while (out.length < days) {
    const bag = [...ROUTE].sort(() => r() - 0.5)
    if (bag[0] === out.at(-1)) bag.push(bag.shift()!)
    out.push(...bag)
  }
  return out.slice(0, days)
}
