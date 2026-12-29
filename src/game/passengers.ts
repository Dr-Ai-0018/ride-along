import type { Habit, Member } from './usage'

export interface Passenger {
  member: Member
  habit: Habit
  level: number
}
export const HABITS: Record<Habit, { title: string; why: string; levels: [string, string, string] }> = {
  night: {
    title: '夜猫子',
    why: '这周多半是半夜在用',
    levels: [
      '擦身白天 ×1.2，夜里 ×1.5',
      '擦身白天 ×1.4，夜里 ×2，氮气攒得更快',
      '擦身白天 ×1.6，夜里 ×2.5，夜里沙暴变慢',
    ],
  },
  burst: {
    title: '爆发型',
    why: '这周都挤在几天里用',
    levels: [
      '氮气烧得快一倍，但冲得更猛，撞飞得分 ×2',
      '撞飞得分 ×3，撞飞返还一点氮气',
      '撞飞得分 ×4，返还更多氮气',
    ],
  },
  steady: {
    title: '细水长流',
    why: '这周每天都用一点',
    levels: [
      '连击多留 1.5 秒，每段失误一次不断连',
      '连击多留 2.5 秒，氮气自己恢复更快',
      '连击多留 4 秒，每段失误两次不断连',
    ],
  },
  heavy: {
    title: '重装上路',
    why: '这周最爱用重模型',
    levels: ['车身变重，冲刺时能撞开卡车', '多一格车况，撞卡车得分翻倍', '再多一格车况，冲刺结束后短暂无敌'],
  },
}
const COMBOS: { need: [Habit, Habit]; title: string; text: string }[] = [
  { need: ['burst', 'heavy'], title: '推土机', text: '冲刺时撞飞的范围更宽' },
  { need: ['night', 'steady'], title: '守夜人', text: '夜里连击不会自己断' },
  { need: ['night', 'burst'], title: '流星', text: '夜里连喷过半秒，连击 +4' },
  { need: ['steady', 'heavy'], title: '老司机', text: '连击每满 15，修好一格车况' },
  { need: ['burst', 'steady'], title: '涡轮呼吸', text: '冲刺时擦身，氮气回得更多' },
  { need: ['night', 'heavy'], title: '夜班货车', text: '贴着卡车擦过去，得分 ×3' },
]
export type ComboTitle = (typeof COMBOS)[number]['title']
export const activeCombos = (p: Passenger[]) =>
  COMBOS.filter((c) => c.need.every((h) => p.some((x) => x.habit === h)))

/** 每段路由一位乘客提一个目标，正好练他那手本事。 */
export interface Quest {
  from: Passenger
  text: string
  need: number
  got: number
  done: boolean
}
export function makeQuest(from: Passenger, day: number): Quest {
  const late = day >= 3 ? 1 : 0,
    need = { night: 4 + day, burst: 2 + late, steady: 10 + day * 2, heavy: 1 + late }[from.habit]
  const text = {
    night: `贴脸擦过 ${need} 辆车`,
    burst: `一口氮气撞飞 ${need} 辆`,
    steady: `连击攒到 ${need}`,
    heavy: `撞翻 ${need} 辆卡车`,
  }[from.habit]
  return { from, text, need, got: 0, done: false }
}

/** 每站三张卡：还有空位就能上新人，已在车上的可以升级。 */
export interface Offer {
  passenger: Passenger
  upgrade: boolean
}
export const SEATS = 3
export function makeOffers(roster: Passenger[], seated: Passenger[], r: () => number): Offer[] {
  const fresh =
    seated.length < SEATS
      ? roster
          .filter((p) => !seated.some((s) => s.habit === p.habit))
          .map((passenger) => ({ passenger, upgrade: false }))
      : []
  const ups = seated
    .filter((p) => p.level < 3)
    .map((p) => ({ passenger: { ...p, level: p.level + 1 }, upgrade: true }))
  const mix = <T>(a: T[]) =>
    a
      .map((v) => [r(), v] as const)
      .sort((x, y) => x[0] - y[0])
      .map((x) => x[1])
  const picked = [...mix(fresh).slice(0, seated.length === 0 ? 3 : 2), ...mix(ups)]
  return picked.slice(0, 3)
}
export function seat(seated: Passenger[], o: Offer): Passenger[] {
  return o.upgrade
    ? seated.map((p) => (p.habit === o.passenger.habit ? o.passenger : p))
    : [...seated, o.passenger]
}
