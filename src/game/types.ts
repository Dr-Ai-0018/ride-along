import type { Mind } from './brain'
import type { Weather } from './weather'
import type { Member } from './usage'

export type Kind = 'car' | 'van' | 'truck'
export const SIZE: Record<Kind, { w: number; l: number }> = {
  car: { w: 0.93, l: 2.2 },
  van: { w: 1.02, l: 2.7 },
  truck: { w: 1.25, l: 5.4 },
}
export interface Vehicle {
  id: number
  kind: Kind
  lane: number
  x: number
  s: number
  v: number
  tint: number
  /** 长相，0 到 1：选车型和个头。 */ look?: number
  toLane: number
  signal: number
  passed: boolean
  wasAhead: boolean
  gold?: boolean
  want?: number
  hasty?: boolean
  rival?: Rival
  fly: null | { vx: number; vy: number; y: number; spin: number; rot: number; t: number }
}
/** 对手：从后面追上来，咬到车尾就开始比谁先到前面的终点。长相和本事都是随机拼的。 */
export interface Rival {
  name: string
  color: string
  finish: number
  state: 'chase' | 'race' | 'done'
  hp: number
  hpMax: number
  /** 本事，0 到 1：爱撞、氮气足、弯里快。 */
  ram: number
  gas: number
  corner: number
  /** 不喷氮气能跑多快，米每秒；要再快只能喷氮气。 */
  engine: number
  nitro: number
  boosting: boolean
  /** 被撞懵的时间、两次对撞之间的间隔、离下次动手还有多久。 */
  stun: number
  cool: number
  itch: number
  /** 正在动手：先作势 wind 秒，再扑 go 秒。 */
  move: null | {
    kind: 'side' | 'rear' | 'block' | 'wall'
    wind: number
    go: number
    dir: number
    /** 包夹时锁住的车速。 */ hold?: number
    /** 两个人一起动的手，方向定了就不改。 */ team?: boolean
  }
  /** 还在前面等你，没开始比。 */
  ahead: boolean
  /** 下一招想用什么，想了多久还没找到机会。 */
  plan: null | Plan
  tried: number
  /** 动手前要占的位置：你的哪一侧（0 是同一条道）、比你靠前几米。 */
  post: null | { side: number; lead: number }
  /** 被撞出去的横向速度。 */
  push: number
  /** 正在漂，正负是往哪边拐；out 是出弯后还能提早喷几秒。 */
  drift: number
  out: number
  /** 装了脑子时它在想什么，见 brain.ts。 */ mind: Mind | null
}
/** 单个对手的招：别车、从后面顶、堵在前面急刹、有车挡着时贴住你不让变道。 */
export type Plan = 'side' | 'rear' | 'block' | 'wall'
export interface Can {
  id: number
  x: number
  s: number
  from: Member
  live: boolean
  taken: boolean
}
export interface Wreck {
  id: number
  x: number
  s: number
  name: string
  words: string
  mine: boolean
  taken: boolean
}
export interface WreckNote {
  day: number
  at: number
  x: number
  name: string
  words: string
  mine?: boolean
}
export interface Input {
  steer: number
  throttle: number
  boost: boolean
  clutch?: boolean
  handbrake?: boolean
  drift?: boolean
}
export type GameEvent =
  | { type: 'tier'; tier: number }
  /** 两档之间每五连一次。 */
  | { type: 'mark'; combo: number }
  | { type: 'weather'; to: Weather }
  | { type: 'bank'; points: number; combo: number }
  | { type: 'lost'; points: number }
  | { type: 'thread'; points: number }
  | { type: 'goldAhead'; x: number }
  | {
      type: 'rival'
      stage: 'coming' | 'race' | 'win' | 'lose' | 'ko' | 'gone'
      tag?: string
      ahead?: boolean
      name: string
      color: string
      points: number
    }
  /** 对手要动手了；side 是从哪边来，0 是后面。 */
  | { type: 'windup'; side: number; what: 'side' | 'rear' | 'brake' }
  /** 堵在你前面、贴着你不让变道：还没动手，先告诉你。 */
  | { type: 'crowd'; what: 'block' | 'wall'; side: number }
  /** 两个对手一起夹过来；夹空了他俩互撞。 */
  | { type: 'pincer' }
  | { type: 'box' }
  /** 对手喷着氮气撞飞了挡路的车。 */
  | { type: 'bash'; x: number; s: number; side: number }
  | { type: 'sandwich'; points: number; x: number; s: number }
  /** 和对手撞上：谁赢，在哪。 */
  | { type: 'clash'; won: 1 | 0 | -1; points: number; x: number; s: number; left: number; braked: boolean }
  /** 试车版：湿滑路面给油太猛，车尾甩出去了。 */
  | { type: 'tail'; side: number }
  /** 甩尾扫到旁边的车。 */
  | { type: 'tap'; side: number }
  | { type: 'swallow' }
  | { type: 'escape'; points: number }
  | { type: 'honk'; side: number }
  | { type: 'launch'; charge: number }
  | { type: 'shift'; perfect: boolean; gear: number }
  | { type: 'grind'; why: 'clutch' | 'moving' }
  | { type: 'drift'; points: number; exit: boolean }
  | { type: 'scrape'; side: number }
  | { type: 'merge' }
  | { type: 'quest'; from: Member; points: number }
  | { type: 'near'; points: number; side: number; close: boolean; gold: boolean }
  | { type: 'smash'; points: number; x: number; s: number; kind: Kind; gold: boolean }
  /** why：撞了货车、氮气刚用完、蹭护栏断了氮气、输给对手、普通撞车；kept 是连击保住了。 */
  | {
      type: 'hit'
      armor: number
      why: 'truck' | 'spent' | 'cut' | 'rival' | 'plain'
      boosting: boolean
      kept: boolean
    }
  | { type: 'saved' }
  | { type: 'can'; from: Member; live: boolean }
  | { type: 'delivery'; from: Member; live: boolean }
  | { type: 'boost' }
  | { type: 'empty' }
  /** 氮气不够，按了喷不出来。 */
  | { type: 'dry' }
  | { type: 'repair'; why?: 'ko' }
  | { type: 'wreck'; name: string; words: string; points: number }
  | { type: 'sunrise'; points: number }
  | { type: 'golden' }
  | { type: 'dayEnd' }
  | { type: 'dead'; reason: 'crash' | 'storm' }
