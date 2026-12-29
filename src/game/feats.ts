import { CFG } from './config'
import { difficulties, levelOf, type Difficulty } from './difficulty'
import type { Career, RunRecord } from './stats'

// 成就：只认本事和路程，不看用量，不做签到。每项五级，进度只增不减。

export const GRADES = ['木', '铁', '铜', '银', '金'] as const
interface Feat {
  name: string
  /** 一句话讲怎么拿，n 是这一级的门槛。 */
  how: (n: number) => string
  /** 木铁铜银金的门槛。 */
  need: readonly [number, number, number, number, number]
  /** 现有记录里的最好水平。 */
  of: (runs: readonly RunRecord[], career: Career) => number
}
const best = (runs: readonly RunRecord[], f: (r: RunRecord) => number) =>
  runs.reduce((m, r) => Math.max(m, f(r)), 0)
/** 一把里的本事看难度：幼儿园最高到铜，简单最高到银。累计的不限。 */
const CAPS: readonly { levels: readonly Difficulty[]; top: number }[] = [
  { levels: difficulties, top: 3 },
  { levels: difficulties.filter((l) => l !== 'kids'), top: 4 },
  { levels: difficulties.filter((l) => l !== 'kids' && l !== 'easy'), top: 5 },
]
const LIFETIME = ['sunrise', 'storm', 'road']
const DAYS = CFG.day.count
const n0 = (n: number) => n.toLocaleString('en-US')

export const FEATS = {
  clean: {
    name: '漆都没掉',
    how: (n) => (n >= DAYS ? '一整趟七段，一次都没撞' : `一把里连着 ${n} 段一次都没撞`),
    need: [1, 2, 3, 5, DAYS],
    of: (runs) => best(runs, (r) => r.clean ?? 0),
  },
  combo: {
    name: '停不下来',
    how: (n) => `一把里打到 ${n} 连击`,
    need: [12, 22, 45, 60, 100],
    of: (runs) => best(runs, (r) => r.combo),
  },
  far: {
    name: '一路向前',
    how: (n) => (n >= DAYS ? '七段路全部跑完' : `一把里开完 ${n} 段`),
    need: [1, 2, 3, 5, DAYS],
    of: (runs, c) =>
      Math.max(
        c.far,
        best(runs, (r) => r.stretches),
      ),
  },
  score: {
    name: '满载而归',
    how: (n) => `一把到手 ${n0(n)} 分`,
    need: [5000, 20000, 60000, 120000, 250000],
    of: (runs) => best(runs, (r) => r.score),
  },
  leave: {
    name: '见好就收',
    how: (n) => `开完 ${n} 段后平安下高速`,
    need: [1, 2, 3, 4, 6],
    of: (runs) => best(runs, (r) => (r.reason === 'exit' ? r.stretches : 0)),
  },
  thread: {
    name: '穿针引线',
    how: (n) => `一把里穿针 ${n} 次`,
    need: [1, 4, 8, 15, 25],
    of: (runs) => best(runs, (r) => r.threads),
  },
  drift: {
    name: '弯道诗人',
    how: (n) => `一把里漂移 ${n} 次`,
    need: [2, 6, 12, 20, 35],
    of: (runs) => best(runs, (r) => r.drifts),
  },
  rival: {
    name: '别想超我',
    how: (n) => `一把里赢下 ${n} 个对手`,
    need: [1, 3, 5, 8, 12],
    of: (runs) => best(runs, (r) => r.beaten),
  },
  both: {
    name: '两手都硬',
    how: (n) => `油车和电车都开完过 ${n} 段`,
    need: [1, 2, 3, 5, DAYS],
    of: (runs) =>
      Math.min(
        ...(['fuel', 'electric'] as const).map((v) => best(runs, (r) => (r.vehicle === v ? r.stretches : 0))),
      ),
  },
  sunrise: {
    name: '追光的人',
    how: (n) => `一共看过 ${n} 次日出`,
    need: [1, 3, 10, 30, 100],
    of: (_, c) => c.sunrises,
  },
  storm: {
    name: '沙里逃生',
    how: (n) => `一共冲出沙暴 ${n} 次`,
    need: [1, 5, 15, 40, 100],
    of: (_, c) => c.escapes,
  },
  road: {
    name: '老司机的里程',
    how: (n) => `一共开过 ${n0(n)} 公里`,
    need: [10, 50, 200, 600, 2000],
    of: (_, c) => c.km,
  },
} satisfies Record<string, Feat>
export type FeatId = keyof typeof FEATS
export const featIds = Object.keys(FEATS) as FeatId[]
export type Medals = Record<FeatId, number>

/** 到了第几级：0 是还没有，1 木……5 金。 */
export const gradeOf = (id: FeatId, value: number) => FEATS[id].need.filter((n) => value >= n).length

/** 旧进度和现有记录取高的那个，老记录被裁掉也不会掉级。 */
export function tally(runs: readonly RunRecord[], career: Career, old: Partial<Medals> = {}): Medals {
  return Object.fromEntries(
    featIds.map((id) => {
      const of = (rs: readonly RunRecord[]) => FEATS[id].of(rs, career)
      const got = LIFETIME.includes(id)
        ? of(runs)
        : Math.max(
            ...CAPS.map(({ levels, top }) =>
              Math.min(
                of(runs.filter((r) => levels.includes(levelOf(r)))),
                top === 5 ? Infinity : FEATS[id].need[top - 1]!,
              ),
            ),
          )
      return [id, Math.max(old[id] ?? 0, got)]
    }),
  ) as Medals
}
/** 这一把升了哪几级，级别高的在前。 */
export const promoted = (before: Medals, after: Medals) =>
  featIds
    .map((id) => ({ id, grade: gradeOf(id, after[id]), was: gradeOf(id, before[id]) }))
    .filter((f) => f.grade > f.was)
    .sort((a, b) => b.grade - a.grade)
