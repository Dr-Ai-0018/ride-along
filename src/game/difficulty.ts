import { CFG } from './config'

export type Difficulty = 'easy' | 'normal' | 'hard'

/** 每一档改什么。普通就是原版，数值直接取自 config.ts。 */
export interface Rules {
  name: string
  how: string
  armor: number
  /** 车流密度的倍数。 */ traffic: number
  /** 散车里货车占多少。 */ truck: number
  /** 氮气收住后还能撞飞小车的时间，秒。 */ afterglow: number
  /** 沙暴比原版快多少，米每秒。 */ storm: number
  /** 被沙暴吞没时补到多少氮气。 */ rescue: number
  /** 喷着氮气撞货车，连击留不留。 */ keep: boolean
  /** 松手掉到多快；null 是自动巡航。 */ coast: number | null
}

const normal: Rules = {
  name: '普通',
  how: '车况 3 格，松手自动巡航',
  armor: CFG.car.armor,
  traffic: 1,
  truck: 0.17,
  afterglow: CFG.nitro.afterglow,
  storm: 0,
  rescue: CFG.storm.rescue,
  keep: false,
  coast: null,
}
export const DIFFICULTY: Record<Difficulty, Rules> = {
  easy: {
    ...normal,
    name: '简单',
    how: '车况 4 格，车少一些，喷氮气撞货车不断连击',
    armor: 4,
    traffic: 0.8,
    truck: 0.12,
    afterglow: 0.6,
    storm: -4,
    keep: true,
  },
  normal,
  hard: {
    ...normal,
    name: '困难',
    how: '油门自己踩，松手会掉速；车更多，沙暴更快',
    traffic: 1.12,
    truck: 0.2,
    afterglow: 0.25,
    storm: 2,
    rescue: 30,
    coast: 25,
  },
}
export const difficulties = Object.keys(DIFFICULTY) as Difficulty[]
export const isDifficulty = (x: unknown): x is Difficulty =>
  typeof x === 'string' && Object.hasOwn(DIFFICULTY, x)
/** 分难度之前的老成绩没有这一项，都算普通。 */
export const levelOf = (r: { level?: Difficulty }): Difficulty => r.level ?? 'normal'
