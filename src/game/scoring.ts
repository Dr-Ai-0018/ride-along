import { CFG, tierOf } from './config'
import { STRETCH } from './stretch'
import type { Habit } from './usage'
import type { Sim } from './sim'

// 得分、连击、奖金和乘客目标。

/** 分从哪来。新玩法先在这里起名，再走 award。 */
export const SOURCES = [
  'meter',
  'near',
  'smash',
  'thread',
  'drift',
  'clash',
  'rival',
  'pincer',
  'shift',
  'escape',
  'can',
  'wreck',
  'quest',
  'sunrise',
  'bank',
] as const
export type Source = (typeof SOURCES)[number]
export const SOURCE_NAME: Record<Source, string> = {
  meter: '跑路',
  near: '擦身',
  smash: '撞飞',
  thread: '穿针',
  drift: '漂移',
  clash: '撞对手',
  rival: '赢对手',
  pincer: '破包夹',
  shift: '完美换挡',
  escape: '冲出沙暴',
  can: '氮气罐',
  wreck: '残骸',
  quest: '乘客目标',
  sunrise: '日出',
  bank: '连击奖金',
}
export type Ledger = Record<Source, number>
export const emptyLedger = () => Object.fromEntries(SOURCES.map((k) => [k, 0])) as Ledger
export const total = (l: Ledger) => SOURCES.reduce((sum, k) => sum + l[k], 0)

/** 加成相乘：技巧、乘客、路段放在 act 里，再乘连击、天数、天气和金色时刻。叠高了涨得慢一些，见 CFG.stack。 */
export function worth(sim: Sim, act = 1) {
  const { knee, bend } = CFG.stack,
    all = act * sim.comboBonus * sim.stake
  return all > knee ? knee * (all / knee) ** bend : all
}
/** 能反复做的事，每段路只给一次分。 */
export function once(sim: Sim, what: string) {
  if (sim.given.has(what)) return false
  sim.given.add(what)
  return true
}
/**
 * 所有得分只走这里，总分就是账本各项之和。combo 为真的，按 pot.share 另挂一份进连击奖金。
 * 过了站还没选人时关账，不进分。返回实际进账。
 */
export function award(sim: Sim, from: Source, points: number, combo = false) {
  if (sim.closed || !(points > 0) || !Number.isFinite(points)) return 0
  sim.ledger[from] += points
  if (combo) sim.pot += points * CFG.pot.share
  return points
}

/** 目标进度只增不减。 */
export function achieve(sim: Sim, h: Habit, got: number) {
  const q = sim.quest
  if (sim.closed || !q || q.done || q.from.habit !== h || got <= q.got) return
  q.got = Math.min(q.need, got)
  if (q.got < q.need) return
  q.done = true
  const pts = award(sim, 'quest', CFG.quest.points * sim.stake)
  sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.quest.nitro)
  sim.events.push({ type: 'quest', from: q.from.member, points: Math.round(pts) })
}

/** 断连入账。 */
export function bank(sim: Sim) {
  const pts = sim.potValue
  if (pts >= 1) {
    award(sim, 'bank', pts)
    sim.events.push({ type: 'bank', points: Math.round(pts), combo: sim.combo })
  }
  sim.combo = 0
  sim.pot = 0
}

export function addCombo(sim: Sim, n: number) {
  if (sim.closed) return
  const before = sim.combo
  sim.combo = Math.min(CFG.combo.max, sim.combo + n)
  sim.bestCombo = Math.max(sim.bestCombo, sim.combo)
  achieve(sim, 'steady', sim.combo)
  sim.comboLeft = sim.comboSpan
  const tier = tierOf(sim.combo)
  if (tier > tierOf(before)) {
    sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.pot.nitro)
    sim.events.push({ type: 'tier', tier })
  } else if (sim.combo >= 10 && Math.floor(sim.combo / 5) > Math.floor(before / 5))
    sim.events.push({ type: 'mark', combo: Math.floor(sim.combo / 5) * 5 })
  if (
    sim.combos.has('老司机') &&
    Math.floor(sim.combo / 15) > Math.floor(before / 15) &&
    sim.armor < sim.armorMax &&
    sim.time - sim.lastRepair > 12
  ) {
    sim.armor++
    sim.lastRepair = sim.time
    sim.events.push({ type: 'repair' })
  }
}

/** 穿针：前后脚擦过左右两辆车。 */
export function thread(sim: Sim, side: number) {
  const last = sim.lastNear
  sim.lastNear = { side, at: sim.time }
  if (last.side !== -side || sim.time - last.at > CFG.thread.window) return
  sim.lastNear = { side: 0, at: -9 }
  addCombo(sim, 1)
  const pts = CFG.thread.points * worth(sim, STRETCH[sim.stretch].thread)
  award(sim, 'thread', pts, true)
  sim.nitro = Math.min(CFG.nitro.max, sim.nitro + CFG.thread.nitro)
  sim.events.push({ type: 'thread', points: Math.round(pts) })
}
