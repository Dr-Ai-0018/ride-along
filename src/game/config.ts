import type { Theme } from './themes'

/** 所有要靠试玩调的数都在这里。单位：米、秒。 */
export const CFG = {
  lanes: 4,
  laneW: 3.6,
  day: { count: 7, length: 3200, growth: 120 },
  speed: { cruise: 43, fast: 52, idle: 29, boost: 80, perDay: 1.8, accel: 16, top: 5, brake: 30, coast: 12 },
  electric: {
    accel: 32,
    top: 3.6,
    max: 60,
    coast: 21,
    deadband: 3,
    capacity: 15,
    kick: 9,
    exitWindow: 2,
  },
  /** 变速箱：每挡的最高车速，自动挡也走同一套；转速在绿区里升挡算完美换挡，同一挡隔 again 秒才再给奖励。 */
  gears: {
    max: [14, 24, 34, 44, 54, 62],
    reverse: 9,
    wait: 0.35,
    green: 0.84,
    low: 0.4,
    accel: 20,
    back: 6,
    drag: 9,
    over: 20,
    roll: 1.5,
    kick: 1.6,
    nitro: 6,
    points: 45,
    again: 6,
    grind: 0.45,
  },
  handbrake: { brake: 24 },
  /** 轮胎试车版。press 是刹车踩满要几秒；lift、dive、squat 是松油、点刹、给油时车头抓地的增减；brake、drive 是刹车、给油吃掉的抓地；后轮超过 limit 就甩尾，out 是甩开时往外推多快。 */
  tyre: {
    press: 0.6,
    lift: 0.15,
    dive: 0.25,
    squat: 0.16,
    boost: 0.6,
    brake: 0.8,
    drive: 0.55,
    wet: 0.9,
    limit: 1.16,
    snap: 6,
    loose: 2.6,
    catch: 5,
    out: 5,
    tell: 0.45,
  },
  /** 入弯减速辅助：弯里允许超出抓地多少倍，按每秒减多少来算提前量。 */
  ease: { over: 1.6, brake: 16 },
  /** 弯道：k 是曲率（1/半径）。超过 grip 的离心力会把车往外推；漂移时只剩 hold 那么多。 */
  turn: {
    gentle: [0.0017, 0.0026],
    sharp: [0.0042, 0.0055],
    angle: 0.75,
    ease: 35,
    grip: 6,
    slip: 0.85,
    max: 17,
    warn: 190,
    traffic: 0.35,
    rival: 14,
  },
  /** 漂移：按住漂移键并打方向才漂，松开就收。side 是弯里往里切的横向速度；直路上掉速快、给得少，出弯 out 秒后自动结算这个弯。 */
  drift: {
    min: 18,
    least: 0.35,
    side: 6.5,
    push: 3,
    drag: 5,
    out: 0.3,
    straight: { side: 1.35, drag: 13, nitro: 6, points: 60 },
    nitro: 20,
    points: 170,
    inner: 1,
    exit: 0.9,
    kick: 4,
    kickPer: 2.2,
    kickMax: 11,
    bonus: 10,
  },
  scrape: { speed: 26, rate: 34, from: 2.5 },
  /** 匝道：起步加速，然后收窄并入主路。 */
  /** 换场景：新的一天开出去 ahead 米后换景；进出山都走隧道，half 是隧道半长。glide 是下高速时的车速；choose 是高难度离站多远开始选；read 是选中后读条几秒定下来；过站选完人，再给 settle 秒保护，沙暴等 calm 米。 */
  scene: { ahead: 430, half: 130, glide: 40, gap: 16, choose: 420, read: 1.2, settle: 1.6, calm: 160 },
  ramp: { width: 4.6, length: 190, taper: 80, speed: 12, accel: 9 },
  /** 对手：每天来 1 个起，越往后越多、命越多。撞车比冲劲（车速 + 横着撞过去的劲），差 even 以内算平手，超过 heavy 掉两格。 */
  rival: {
    from: 0.12,
    spread: 0.2,
    rest: [180, 260],
    behind: 60,
    race: 950,
    pace: 57,
    /** 发动机随机多快几米每秒、越往后再快多少；gone 是落后多远就算甩掉；ahead 是在前面多远等你；front 是几成机会在前面等。 */
    spare: 3,
    grow: 4,
    gone: 140,
    ahead: 330,
    front: 0.35,
    /** 堵在前面：横着跟你多快，堵几秒，提前几秒亮刹车灯。 */
    shadow: 4.5,
    block: 2.4,
    lamp: 0.7,
    points: 900,
    nitro: 30,
    hp: 2,
    even: 1.5,
    heavy: 20,
    side: 0.8,
    points2: 260,
    lunge: 9.5,
    /** 漂移：急弯少掉几成速度，出弯多久内攒一点氮气就能喷，漂着被撞吃亏多少冲劲，低于 min 米每秒不漂。 */
    slide: { keep: 0.5, out: 1.2, weak: 5, min: 46 },
    /** 高难度的对手在你前面时，最慢收到多少米每秒。 */ wait: 36,
  },
  /** 两个对手配合包夹：亮灯多久再扑、最后多久锁住车速不再跟你、两次隔多久，让他俩互撞给多少。 */
  pincer: { wind: 1, lock: 0.55, rest: 11, points: 1500, nitro: 25, thin: 0.2 },
  /** 一前一后夹：前车离你多远、后车离你多远、亮灯多久。 */
  box: { front: 14, back: 14, wind: 1 },
  /** 困难档起的油门：踩满和松完各要几秒，松手时油车每秒掉多少。 */
  pedal: { down: 0.6, up: 0.4, drag: 8 },
  steer: { speed: 13.5, accel: 78, full: 12 },
  car: { halfW: 0.95, halfL: 2.15, armor: 3, invulnerable: 1.6, hitSpeed: 20 },
  nitro: { max: 100, low: 25, start: 45, drain: 36, regen: 1.6, min: 12, near: 9, can: 42, afterglow: 0.35 },
  combo: { window: 3.6, graze: 1.15, scoreStep: 0.12, full: 40, slowStep: 0.04, max: 999 },
  /** 连击分档：到档给一口氮气；奖金先挂着，断连才入账，撞车就没了。heat 是劲头，奖金、镜头和光都按它来，越往后涨得越少。 */
  tiers: [
    { at: 5, title: '起势', heat: 1 },
    { at: 12, title: '上头', heat: 2 },
    { at: 22, title: '疯了', heat: 3 },
    { at: 35, title: '无人能挡', heat: 4 },
    { at: 45, title: '封神', heat: 4.3 },
    { at: 60, title: '超神', heat: 4.7 },
    { at: 100, title: '天下无双', heat: 5 },
  ],
  pot: { share: 0.25, perTier: 0.25, nitro: 8 },
  thread: { window: 0.6, points: 150, nitro: 12 },
  gold: { gap: 380, spread: 900, near: 4, smash: 6, nitro: 25 },
  /** 乘客的小目标：做到有赏，做不到不罚。 */
  quest: { points: 700, nitro: 35 },
  /** 各种加成全部相乘。乘到 knee 倍以内照算；再往上按 bend 次方慢慢涨，凑得越多还是越多，不会封顶。 */
  stack: { knee: 15, bend: 0.6 },
  score: { meter: 1.5, near: 60, smash: 90, can: 80, wreck: 400 },
  /** near 起开始见沙；追上后 swallow 秒内要甩开 clear 米。 */
  storm: {
    start: 150,
    max: 190,
    speed: 45,
    perDay: 1.9,
    warn: 75,
    near: 120,
    swallow: 6,
    deep: 22,
    clear: 14,
    rescue: 42,
    points: 600,
  },
  cans: { perDay: 8, minGap: 220, ahead: 150 },
  traffic: { base: 15, peak: 37, perDay: 2.2, ahead: 330, minGap: 17 },
  stake: { perDay: 0.25, crashKeep: 0.35 },
} as const

/** 场景交界：at 之前是 from，之后是 to；half 大于 0 就是隧道。 */
export interface Zone {
  at: number
  from: Theme
  to: Theme
  half: number
}
export interface Turn {
  s: number
  len: number
  k: number
}
export type VehicleType = 'fuel' | 'electric'
export type Gearbox = 'auto' | 'semi' | 'manual'
export const gearName = (g: number) => (g < 0 ? 'R' : g === 0 ? 'N' : String(g))
export const ROAD_HALF = (CFG.lanes * CFG.laneW) / 2
export const laneX = (lane: number) => (lane - (CFG.lanes - 1) / 2) * CFG.laneW
export const tierOf = (combo: number) => CFG.tiers.filter((t) => combo >= t.at).length
export const heatOf = (combo: number) => CFG.tiers[tierOf(combo) - 1]?.heat ?? 0
