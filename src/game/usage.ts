import { makeRng } from './rng'

/** 用量快照。单独打开时用 demoUsage；放进用量站时由页面递进来，见 src/bridge。 */
export type Habit = 'night' | 'burst' | 'steady' | 'heavy'
export interface Member {
  id: string
  name: string
  color: string
  /** 盖过习惯自带的那句说明：数据不够，或者是补位的。 */ note?: string
}
export interface MemberUsage extends Member {
  /** 7 天 × 24 小时的请求强度，单位无意义，只看形状。 */
  hours: number[][]
  /** 用重模型的请求占比 0–1。 */
  heavyShare: number
  /** 补空位的虚构角色，不算进这周的用量。 */ guest?: boolean
}
export interface Usage {
  me: Member & { hours?: number[][] }
  friends: MemberUsage[]
  /** 数据来自真实站点。 */ real?: boolean
}
/** 这周真正用过的人；试玩时就是那四位虚构的朋友。 */
export const riders = (u: Usage): (Member & { hours: number[][] })[] => [
  ...(u.me.hours ? [{ ...u.me, hours: u.me.hours }] : []),
  ...u.friends.filter((f) => !u.real || !f.guest),
]

const SHAPES: {
  member: Member
  heavyShare: number
  at: (hour: number, day: number, r: () => number) => number
}[] = [
  {
    member: { id: 'bei', name: '阿北', color: '#3f9bff' },
    heavyShare: 0.2,
    at: (h, _d, r) => (h <= 4 || h >= 22 ? 5 + r() * 4 : r() * 0.8),
  },
  {
    member: { id: 'zhou', name: '小舟', color: '#ff7a33' },
    heavyShare: 0.25,
    at: (h, d, r) => (h === 14 + (d % 3) || h === 20 ? 26 + r() * 10 : r() * 0.4),
  },
  {
    member: { id: 'feng', name: '南风', color: '#22d3a5' },
    heavyShare: 0.15,
    at: (h, _d, r) => (h >= 9 && h <= 22 ? 2.6 + r() * 0.5 : 0.7),
  },
  {
    member: { id: 'ye', name: '周野', color: '#ffc53d' },
    heavyShare: 0.85,
    at: (h, _d, r) => (h >= 10 && h <= 19 ? 1.5 + r() * 5 : r() * 0.6),
  },
]

export function demoUsage(seed = 20261226): Usage {
  const r = makeRng(seed)
  return {
    me: { id: 'me', name: '你', color: '#ffffff' },
    friends: SHAPES.map((s) => ({
      ...s.member,
      heavyShare: s.heavyShare,
      hours: Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => s.at(h, d, r))),
    })),
  }
}

/** 习惯只看“怎么用”，先把总量除掉，所以用得多不会更强。 */
export function habitScores(m: MemberUsage): Record<Habit, number> {
  const flat = m.hours.flat(),
    sum = flat.reduce((a, b) => a + b, 0)
  if (sum <= 0) return { night: 0, burst: 0, steady: 0, heavy: 0 }
  const share = flat.map((v) => v / sum)
  const night = share.reduce((a, v, i) => a + (i % 24 < 6 || i % 24 >= 22 ? v : 0), 0)
  const top = [...share]
    .sort((a, b) => b - a)
    .slice(0, Math.round(flat.length * 0.1))
    .reduce((a, b) => a + b, 0)
  const mean = 1 / flat.length,
    cv = Math.sqrt(share.reduce((a, v) => a + (v - mean) ** 2, 0) / flat.length) / mean
  return { night, burst: top * 1.05, steady: Math.max(0, 1 - cv) * 1.5, heavy: m.heavyShare }
}

/** 一人一种、互不重复：按最突出的先分。没有数据的人拿剩下的，不会空手。 */
export function assignHabits(friends: MemberUsage[]): Map<string, Habit> {
  const all: Habit[] = ['night', 'burst', 'steady', 'heavy']
  const pairs = friends
    .flatMap((f) => {
      const s = habitScores(f)
      // 有数据的先挑，补位和数据不够的拿剩下的
      return all.map((h) => ({ id: f.id, h, v: f.guest || f.note ? s[h] - 100 : s[h] }))
    })
    .sort((a, b) => b.v - a.v)
  const out = new Map<string, Habit>(),
    used = new Set<Habit>()
  for (const p of pairs) {
    if (out.has(p.id)) continue
    if (used.size === all.length) used.clear()
    if (used.has(p.h)) continue
    out.set(p.id, p.h)
    used.add(p.h)
  }
  return out
}

/** 每天 24 格路况 0–1：全车加起来，按当天自己的峰值归一，忙周闲周难度一样。 */
export function dayTraffic(u: Usage, day: number): number[] {
  const people = riders(u),
    sums = Array.from({ length: 24 }, (_, h) => people.reduce((a, f) => a + (f.hours[day]?.[h] ?? 0), 0))
  // 这天没人用过，借试玩那周的车流，路上不能一辆车都没有
  if (u.real && !sums.some((v) => v > 0)) return dayTraffic(demoUsage(), day)
  const max = Math.max(...sums, 1e-6)
  return sums.map((v) => Math.sqrt(v / max))
}
