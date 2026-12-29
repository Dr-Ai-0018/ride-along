import { demoUsage, type MemberUsage, type Usage } from '../game/usage'

/** 站点递给游戏的一周用量。只有次数的疏密，没有金额、额度、模型名和对话。 */
export interface Person {
  id: string
  name: string
  /** 7 天 × 24 小时的请求次数，第一天是 7 天前，最后一天是昨天，按浏览器当地时间。 */
  hours: number[][]
  /** 用重模型的次数占比 0–1。 */
  heavy: number
}
export interface Week {
  me: Person
  /** 同车的人，最多取前 4 位。单人站点给空数组。 */
  friends: Person[]
}
export const SEATS = 4
const DAYS = 7,
  /** 至少有几天用过，才谈得上习惯。 */ KNOWN = 3,
  COLORS = ['#3f9bff', '#ff7a33', '#22d3a5', '#ffc53d']

function person(x: unknown): Person | null {
  if (typeof x !== 'object' || !x) return null
  const { id, name, hours, heavy } = x as Record<string, unknown>
  if (typeof id !== 'string' || !id || id.length > 64 || typeof name !== 'string') return null
  if (!Array.isArray(hours) || hours.length !== DAYS) return null
  for (const d of hours as unknown[])
    if (!Array.isArray(d) || d.length !== 24 || !d.every((v) => Number.isFinite(v) && v >= 0 && v < 1e9))
      return null
  return {
    id,
    name: [...name.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, 12).join('') || '同车的人',
    hours: hours as number[][],
    heavy: typeof heavy === 'number' && Number.isFinite(heavy) ? Math.min(1, Math.max(0, heavy)) : 0,
  }
}
/** 外面来的东西先验一遍，形状不对就整份不要。 */
export function readWeek(x: unknown): Week | null {
  if (typeof x !== 'object' || !x) return null
  const { me, friends } = x as Record<string, unknown>,
    mine = person(me)
  if (!mine || !Array.isArray(friends)) return null
  const all = friends.slice(0, SEATS).map(person)
  if (all.some((f) => !f)) return null
  const ids = new Set([mine.id, ...all.map((f) => f!.id)])
  return ids.size === all.length + 1 ? { me: mine, friends: all as Person[] } : null
}

/** 变成游戏用的样子：真朋友先坐，空位由虚构角色补上。 */
export function toUsage(w: Week): Usage {
  const real = w.friends.map((f, i): MemberUsage => {
    const days = f.hours.filter((d) => d.some((v) => v > 0)).length
    return {
      id: f.id,
      name: f.name,
      color: COLORS[i]!,
      hours: f.hours,
      heavyShare: f.heavy,
      ...(days < KNOWN && { note: '这周用得还少，先随便坐' }),
    }
  })
  const guests = demoUsage()
    .friends.slice(0, SEATS - real.length)
    .map((g, i): MemberUsage => ({
      ...g,
      id: `guest:${g.id}`,
      color: COLORS[real.length + i]!,
      guest: true,
      note: '路上捎的，来补个空位',
    }))
  return {
    real: true,
    me: { id: w.me.id, name: '你', color: '#ffffff', hours: w.me.hours },
    friends: [...real, ...guests],
  }
}
