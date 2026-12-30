import { CFG } from './config'

export type Difficulty = 'kids' | 'easy' | 'normal' | 'hard' | 'extreme' | 'hell'

/** 每一档改什么。普通就是原版，数值直接取自 config.ts。 */
export interface Rules {
  name: string
  how: string
  /** 到手分乘多少。 */ rate: number
  armor: number
  /** 车流密度的倍数。 */ traffic: number
  /** 散车里货车占多少。 */ truck: number
  /** 氮气收住后还能撞飞小车的时间，秒。 */ afterglow: number
  /** 沙暴比原版快多少，米每秒。 */ storm: number
  /** 被沙暴吞没时补到多少氮气。 */ rescue: number
  /** 喷着氮气撞货车，连击留不留。 */ keep: boolean
  /** 松手掉到多快；null 是自动巡航，0 是一直滑到停。 */ coast: number | null
  /** 过站修不修一格车。 */ mend: boolean
  /** 对手只比快慢，不来撞你。 */ tame: boolean
  /** 每段路多来几个对手。 */ foes: number
  /** 从第几段起（0 是第一段）会两个一起来，几成机会。 */ pairFrom: number
  pair: number
  /** 过站怎么选人：halt 时间暂停等你；safe 接着开，路是空的，不会出事；live 进站前就边开边选，车流沙暴都是真的。 */
  stop: 'halt' | 'safe' | 'live'
  /** 两个对手一起来时会哪些配合：pincer 左右包夹，box 一前一后。 */ team: ('pincer' | 'box')[]
  /** 对手的发动机快多少，米每秒。 */ engine: number
  /** 对手擦车能攒几成氮气，1 就跟你一样多。 */ graze: number
  /** 对手落后多远才算甩掉，米。 */ gone: number
  /** 追上你以后要比多远，米。 */ race: number
  /** 对手隔多久动一次手，按普通档的几成算。 */ itch: number
  /** 对手自己回氮气的快慢，按普通档的几倍算。 */ gas: number
  /** 对手会漂移过急弯，漂着每秒攒多少氮气；0 是不会。 */ slide: number
  /** 对手喷着氮气也能撞飞小车，跟你一样。 */ ram: boolean
  /** 撞翻对手能多攒几格车况，超出上限的。 */ bonus: number
  /** 两次出招之间至少隔几秒，给你喘口气。 */ lull: number
  /** 甩掉一拨后，隔多久来下一拨，按普通档的几成算。 */ rest: number
  /** 堵在前面的会不会故意急刹。 */ brake: boolean
  /** 解压用：氮气喷不完，货车也能撞飞，车撞不坏，沙暴不追。 */ free: boolean
}

const normal: Rules = {
  name: '普通',
  rate: 1,
  how: '车况 3 格，松手自动巡航',
  armor: CFG.car.armor,
  traffic: 1,
  truck: 0.17,
  afterglow: CFG.nitro.afterglow,
  storm: 0,
  rescue: CFG.storm.rescue,
  keep: false,
  coast: null,
  mend: true,
  tame: false,
  foes: 0,
  pairFrom: 3,
  pair: 0.45,
  team: [],
  engine: 0,
  graze: 0,
  slide: 0,
  ram: false,
  bonus: 0,
  lull: 0,
  gone: CFG.rival.gone,
  rest: 1,
  race: CFG.rival.race,
  itch: 1,
  gas: 1,
  brake: true,
  stop: 'safe',
  free: false,
}
export const DIFFICULTY: Record<Difficulty, Rules> = {
  kids: {
    ...normal,
    name: '幼儿园',
    rate: 0.2,
    how: '车况 6 格，车少，对手不撞你，过站时间暂停选人',
    armor: 6,
    traffic: 0.6,
    truck: 0.08,
    afterglow: 0.8,
    storm: -8,
    keep: true,
    tame: true,
    stop: 'halt',
  },
  easy: {
    ...normal,
    name: '简单',
    rate: 0.5,
    how: '车况 4 格，车少一些，喷氮气撞货车不断连击',
    armor: 4,
    traffic: 0.8,
    truck: 0.12,
    brake: false,
    afterglow: 0.6,
    storm: -4,
    keep: true,
  },
  normal,
  hard: {
    ...normal,
    name: '困难',
    rate: 1.8,
    how: '车更多，沙暴更快，边开边选人',
    traffic: 1.12,
    truck: 0.2,
    afterglow: 0.25,
    storm: 2,
    rescue: 30,
    coast: 25,
    team: ['box'],
    engine: 1,
    stop: 'live',
  },
  extreme: {
    ...normal,
    name: '极难',
    rate: 2.8,
    how: '车况 2 格，过站不修车；对手成对来，左右包夹、前后夹击，能撞飞挡路的车，撞翻他多给一格车况',
    armor: 2,
    traffic: 1.16,
    truck: 0.2,
    afterglow: 0.15,
    storm: 3,
    rescue: 25,
    coast: 0,
    mend: false,
    foes: 1,
    pairFrom: 0,
    pair: 0.7,
    team: ['pincer', 'box'],
    engine: 11,
    race: 1600,
    itch: 0.6,
    gas: 2.4,
    graze: 0.7,
    gone: 230,
    rest: 0.8,
    ram: true,
    bonus: 1,
    lull: 3,
    stop: 'live',
  },
  hell: {
    ...normal,
    name: '地狱',
    rate: 4.5,
    how: '车况只有 1 格，过站不修车；车最多，第一段就包夹，对手能撞飞挡路的车，撞翻他多给一格车况',
    armor: 1,
    traffic: 1.3,
    truck: 0.25,
    afterglow: 0,
    storm: 4,
    rescue: 20,
    coast: 0,
    mend: false,
    foes: 1,
    pairFrom: 0,
    pair: 0.85,
    team: ['pincer', 'box'],
    engine: 14,
    race: 2000,
    itch: 0.5,
    gas: 2,
    slide: 20,
    graze: 1,
    ram: true,
    bonus: 1,
    lull: 3,
    gone: 280,
    rest: 0.5,
    stop: 'live',
  },
}
/** 无限氮气：首页单独一个入口，不在六档里，也不记成绩。 */
export const ROMP: Rules = {
  ...DIFFICULTY.kids,
  name: '无限氮气',
  how: '氮气喷不完，撞不坏',
  rate: 1,
  traffic: 3,
  truck: 0.17,
  free: true,
}
/** 油门怎么踩；自动巡航的没有这句。 */
export const pedalOf = (r: Rules) =>
  r.coast === null ? '' : r.coast ? '油门自己踩，松手掉速' : '油门自己踩，松手会停'
/** 自己多操心就多拿：换挡自己来加分，开辅助少拿。电车没有挡位。 */
export const HANDS = { auto: 1, semi: 1.2, manual: 1.5, help: 0.9 } as const
export const handsOn = (s: {
  vehicle: string
  gearbox: 'auto' | 'semi' | 'manual'
  ease: boolean
  autoGas: boolean
  rules: Rules
}) =>
  (s.vehicle === 'electric' ? 1 : HANDS[s.gearbox]) *
  (s.ease ? HANDS.help : 1) *
  (s.autoGas && s.rules.coast !== null ? HANDS.help : 1) // 普通以下本来就自动巡航，不算辅助
export const difficulties = Object.keys(DIFFICULTY) as Difficulty[]
export const isDifficulty = (x: unknown): x is Difficulty =>
  typeof x === 'string' && Object.hasOwn(DIFFICULTY, x)
/** 分难度之前的老成绩没有这一项，都算普通。 */
export const levelOf = (r: { level?: Difficulty }): Difficulty => r.level ?? 'normal'
