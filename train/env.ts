import { driveBot } from '../tests/bot'
import { SEES, look, type Brain } from '../src/game/brain'
import { CFG, laneX } from '../src/game/config'
import { DIFFICULTY, type Difficulty } from '../src/game/difficulty'
import { makeOffers, seat, type Passenger } from '../src/game/passengers'
import { makeRng } from '../src/game/rng'
import { Sim } from '../src/game/sim'
import { SIZE, type GameEvent, type Input, type Vehicle } from '../src/game/types'
import { assignHabits, demoUsage } from '../src/game/usage'

// 训练用的路：同一时间最多两个对手，每一步是 0.1 秒。用法见 README.md。

export interface Config {
  level: Difficulty
  /** 开车的是谁：bot 是自带的机器人，agent 是训练那头传动作进来。 */ player: 'bot' | 'agent'
  /** 机器人多久看一次路，每局在这两个数之间随机，越小越厉害。 */ react: [number, number]
  /** 玩家几格车况；null 按难度来。地狱只有 1 格，机器人死得快，想练后面几段就给多点。 */ armor: number | null
  /** 从哪一段开始，每局在 0 到这个数之间随机。 */ from: number
  seed: number
}
/** 前后差这么多米以内算并排。 */
const BESIDE = 9
export const DEFAULTS: Config = {
  level: 'hell',
  player: 'bot',
  react: [0.1, 0.3],
  armor: null,
  from: 0,
  seed: 1,
}

/** 每个对手这一步发生了什么。只给事实，怎么打分由训练那头定。 */
export const PARTS = [
  'near', // 离玩家 25 米内，1 或 0
  'far', // 落后 40 米以上
  'hurt', // 他撞掉了玩家一格车况
  'forced', // 他在 25 米内时，玩家自己撞了车
  'lost', // 他被撞掉几格
  'strike', // 他开始出招
  'lose', // 比完了，玩家赢
  'win', // 比完了，他赢
  'ko', // 他被撞翻
]
/** 一局结束时的成绩。 */
export const STATS = [
  'km',
  'stretches',
  'cleared',
  'seconds',
  'rivalHits',
  'ownHits',
  'beaten',
  'kos',
  'strikes',
  'clashWon',
  'clashLost',
]
/** 玩家那头看得见的东西，player 是 agent 时用。 */
export const ROAD = [
  ...['x', 'v', 'vx', 'nitro', 'boosting', 'armor', 'safe', 'storm', 'combo', 'yaw'],
  ...['bendNow', 'bendAway', 'bendDir', 'bendSharp', 'tunnel', 'left'],
  // 每条道前面最近的两辆车：多远、比你快多少、是不是货车
  ...Array.from({ length: CFG.lanes }, (_, l) =>
    [1, 2].flatMap((n) => [`lane${l}_${n}_gap`, `lane${l}_${n}_dv`, `lane${l}_${n}_truck`]),
  ).flat(),
  // 两个对手：在不在、前后、左右、车速差、喷没喷、作势、哪一招
  ...[0, 1].flatMap((n) =>
    ['on', 'lead', 'dx', 'dv', 'boost', 'wind', 'side', 'rear', 'block'].map((k) => `foe${n}_${k}`),
  ),
]
/** 玩家这一步发生了什么。 */
export const GAINS = ['meters', 'score', 'hits', 'smashed', 'beaten']

export const SLOTS = 2,
  /** 每步传进来：两个对手各 [act, gas]，再加玩家 [转向 -1..1, 油门 -1..1, 氮气, 漂移]。 */ TAKES =
    SLOTS * 2 + 4,
  /** 每步交出去：两个对手各 [SEES, 在不在, 完没完, PARTS]，再加 [ROAD, GAINS, 这局完没完, STATS]。 */ GIVES =
    SLOTS * (SEES.length + 2 + PARTS.length) + ROAD.length + GAINS.length + 1 + STATS.length
const SLOT = SEES.length + 2 + PARTS.length,
  STEP = 6

export class Road {
  sim!: Sim
  private run!: Generator<GameEvent[], number>
  private game = 0
  private slot: (Vehicle | null)[] = [null, null]
  private orders = new Int8Array(TAKES)
  private stats = new Float32Array(STATS.length)
  private ended: Float32Array<ArrayBuffer>[] = []
  private over = false

  constructor(
    readonly cfg: Config,
    /** 第几条路，种子靠它错开。 */ readonly index = 0,
    /** 不传就由外面一步步给动作。 */ readonly brain: Brain | 'given' | null = 'given',
  ) {
    this.reset()
  }
  reset() {
    const { cfg } = this,
      seed = cfg.seed + this.index * 100_003 + this.game++ * 7,
      r = makeRng(seed * 3 + 1),
      sim = new Sim(demoUsage(), seed)
    sim.rules = cfg.armor === null ? DIFFICULTY[cfg.level] : { ...DIFFICULTY[cfg.level], armor: cfg.armor }
    if (this.brain === 'given')
      sim.brain = {
        every: 0,
        choose: (_, o) => {
          const i = this.slot.indexOf(o)
          return i < 0 ? [0, 0] : [this.orders[i * 2]!, this.orders[i * 2 + 1]!]
        },
      }
    else sim.brain = this.brain
    const react = cfg.react[0] + r() * (cfg.react[1] - cfg.react[0]),
      from = Math.floor(r() * (cfg.from + 1))
    this.sim = sim
    this.slot = [null, null]
    this.stats.fill(0)
    this.over = false
    this.run =
      cfg.player === 'bot'
        ? driveBot(sim, seed, react, true, react < 0.5, from)
        : this.driveAgent(sim, seed, from)
  }
  /** 听训练那头的，选人还是随便选。 */
  private *driveAgent(sim: Sim, seed: number, from: number): Generator<GameEvent[], number> {
    const usage = demoUsage(),
      habits = assignHabits(usage.friends),
      r = makeRng(seed + 5),
      roster: Passenger[] = usage.friends.map((m) => ({ member: m, habit: habits.get(m.id)!, level: 1 }))
    let seated: Passenger[] = [],
      days = 0
    const pick = () => {
      const o = makeOffers(roster, seated, r)
      if (o.length) seated = seat(seated, o[Math.floor(r() * o.length)]!)
      sim.setPassengers(seated)
    }
    pick()
    sim.startDay(from, true)
    for (let i = 0; i < 60 * 900 && !sim.dead; i++) {
      const [steer, throttle, boost, drift] = this.orders.subarray(SLOTS * 2) as unknown as number[]
      sim.step(1 / 60, { steer: steer!, throttle: throttle!, boost: boost! > 0, drift: drift! > 0 } as Input)
      const events = sim.drain()
      yield events
      if (!events.some((e) => e.type === 'dayEnd')) continue
      days++
      if (from + days >= CFG.day.count) return days
      pick()
      for (let k = 0; k < 90; k++) sim.glide(1 / 60)
      sim.startDay(from + days, 'roll')
    }
    return days
  }

  /** 走 1/60 秒，把发生的事记到 out 里。 */
  private tick(out: Float32Array | null, at: number) {
    const { sim, stats } = this,
      foes = this.slot.map((o) => ({
        hp: o?.rival!.hp ?? 0,
        moving: !!o?.rival!.move,
        state: o?.rival!.state,
      })),
      armor = sim.armor,
      was = { s: sim.s, score: sim.score, smashed: sim.smashed, beaten: sim.beaten },
      { done, value } = this.run.next(),
      add = (i: number, part: string, n = 1) => {
        if (out) out[at + i * SLOT + SEES.length + 2 + PARTS.indexOf(part)]! += n
      }
    if (done) return this.finish()
    stats[0]! += Math.max(0, sim.s - was.s) / 1000
    stats[3]! += 1 / 60
    let own = false,
      soft = false
    for (const e of value) {
      if (e.type === 'dayEnd') {
        stats[1]!++
        if (sim.day >= CFG.day.count - 1) stats[2] = 1
      }
      if (e.type === 'hit') {
        if (e.why === 'rival') soft = true
        else own = true
      }
      if (e.type === 'clash' && e.won > 0) stats[9]!++
      if (e.type === 'clash' && e.won < 0) stats[10]!++
    }
    if (soft) stats[4]!++
    if (own) stats[5]!++
    const near = (o: Vehicle) => Math.abs(o.s - sim.s) < 25
    // 撞赢你的是刚对撞过、离你最近的那个
    const hitter = soft
      ? this.slot.reduce<number>((best, o, i) => {
          if (!o || o.rival!.cool < 0.8) return best
          const b = best < 0 ? null : this.slot[best]!
          return !b || Math.abs(o.s - sim.s) < Math.abs(b.s - sim.s) ? i : best
        }, -1)
      : -1
    this.slot.forEach((o, i) => {
      if (!o || foes[i]!.state !== 'race') return
      const r = o.rival!,
        lead = o.s - sim.s
      if (near(o)) add(i, 'near', 1 / STEP)
      if (lead < -40) add(i, 'far', 1 / STEP)
      if (i === hitter) add(i, 'hurt')
      if (own && near(o)) add(i, 'forced')
      if (r.hp < foes[i]!.hp) add(i, 'lost', foes[i]!.hp - r.hp)
      if (r.move && !foes[i]!.moving) {
        add(i, 'strike')
        stats[8]!++
      }
      if (r.state !== 'done') return
      if (r.hp <= 0) {
        add(i, 'ko')
        stats[7]!++
      } else add(i, sim.beaten > was.beaten ? 'lose' : 'win')
    })
    if (out) {
      const g = at + SLOTS * SLOT + ROAD.length
      out[g]! += Math.max(0, sim.s - was.s)
      out[g + 1]! += sim.score - was.score
      out[g + 2]! += Math.max(0, armor - sim.armor)
      out[g + 3]! += sim.smashed - was.smashed
      out[g + 4]! += sim.beaten - was.beaten
    }
    stats[6] = sim.beaten
    if (sim.dead) this.finish()
  }
  private finish() {
    if (this.over) return
    this.over = true
    this.ended.push(this.stats.slice())
  }
  private get racing() {
    return this.sim.vehicles.some((o) => !o.fly && o.rival?.state === 'race')
  }
  /** 新来的对手排进空位。 */
  private seat() {
    for (const o of this.sim.vehicles)
      if (!o.fly && o.rival?.state === 'race' && !this.slot.includes(o)) {
        const i = this.slot.indexOf(null)
        if (i >= 0) this.slot[i] = o
      }
  }
  /** 照动作走 0.1 秒。没有对手在比的时候，机器人自己往前开，一路开到下一个对手咬上来。 */
  step(orders: Int8Array, out: Float32Array, at = 0) {
    this.orders.set(orders)
    out.fill(0, at, at + GIVES)
    const had = this.slot.map(Boolean)
    for (let k = 0; k < STEP && !this.over; k++) this.tick(out, at)
    this.slot.forEach((o, i) => {
      const done =
        !!o && (this.over || !!o.fly || o.rival!.state !== 'race' || !this.sim.vehicles.includes(o))
      if (had[i] && done) {
        out[at + i * SLOT + SEES.length + 1] = 1
        this.slot[i] = null
      }
    })
    if (this.over) this.reset()
    if (this.cfg.player === 'bot') this.skip()
    this.seat()
    this.show(out, at)
    const e = this.ended.shift()
    if (e) {
      const g = at + SLOTS * SLOT + ROAD.length + GAINS.length
      out[g] = 1
      out.set(e, g + 1)
    }
  }
  /** 从头开到这局完，给考场用：成绩、PARTS 合计、有对手在比的秒数（两个一起算两份），还有他在玩家前面、并排、后面各多少秒。 */
  whole(out: Float32Array) {
    const parts = PARTS.map(() => 0)
    const place = [0, 0, 0]
    let time = 0
    while (!this.over) {
      this.seat()
      out.fill(0)
      for (const o of this.slot) {
        if (!o) continue
        const lead = o.s - this.sim.s
        time += 1 / 60
        place[lead > BESIDE ? 0 : lead < -BESIDE ? 2 : 1]! += 1 / 60
      }
      this.tick(out, 0)
      for (let i = 0; i < SLOTS; i++)
        PARTS.forEach((_, k) => (parts[k]! += out[i * SLOT + SEES.length + 2 + k]!))
      this.slot = this.slot.map((o) => (o && !o.fly && o.rival!.state === 'race' ? o : null))
    }
    const n = parts.map((v, k) => (k < 2 ? v / 10 : v)) // near、far 换成秒
    return { stats: Array.from(this.ended.shift()!), parts: n, time, place }
  }
  private skip() {
    while (!this.racing) {
      this.tick(null, 0)
      if (this.over) this.reset()
    }
  }
  /** 一开始先看一眼，还没走。 */
  first(out: Float32Array, at = 0) {
    out.fill(0, at, at + GIVES)
    if (this.cfg.player === 'bot') this.skip()
    this.seat()
    this.show(out, at)
  }
  private show(out: Float32Array, at: number) {
    this.slot.forEach((o, i) => {
      if (!o) return
      look(this.sim, o, out, at + i * SLOT)
      out[at + i * SLOT + SEES.length] = 1
    })
    out.set(road(this.sim, this.slot), at + SLOTS * SLOT)
  }
}

function road(sim: Sim, slot: (Vehicle | null)[]) {
  const turn = sim.nextTurn,
    row = [
      sim.x / 7.2,
      sim.v / 100,
      sim.vx / 10,
      sim.nitro / 100,
      +sim.boosting,
      sim.armor / 6,
      +(sim.invulnerable > 0),
      sim.storm / 190,
      Math.min(sim.combo, 100) / 100,
      sim.yaw,
      sim.turnAt(sim.s + 20) * 200,
      turn ? 1 - turn.away / 190 : 0,
      turn ? turn.dir : 0,
      +!!turn?.sharp,
      +sim.inTunnel,
      1 - sim.progress,
    ]
  for (let l = 0; l < CFG.lanes; l++) {
    const q = sim.vehicles
      .filter(
        (o) => !o.fly && !o.rival && o.s > sim.s - 6 && Math.abs(o.x - laneX(l)) < SIZE[o.kind].w + 1.15,
      )
      .sort((a, b) => a.s - b.s)
    for (const n of [0, 1]) {
      const o = q[n]
      row.push(
        o ? Math.min(1, (o.s - sim.s) / 160) : 1,
        o ? (o.v - sim.v) / 50 : 0,
        o?.kind === 'truck' ? 1 : 0,
      )
    }
  }
  // 还没咬上的对手也看得见，挑最近的两个；已经在比的占原来的位置
  const others = sim.vehicles
    .filter((o) => !o.fly && o.rival && o.rival.state !== 'done' && !slot.includes(o))
    .sort((a, b) => Math.abs(a.s - sim.s) - Math.abs(b.s - sim.s))
  for (const o of slot.map((q) => q ?? others.shift())) {
    const m = o?.rival!.move
    if (!o) row.push(0, 0, 0, 0, 0, 0, 0, 0, 0)
    else
      row.push(
        1,
        Math.max(-2, Math.min(2, (o.s - sim.s) / 100)),
        (o.x - sim.x) / 5,
        (o.v - sim.v) / 30,
        +o.rival!.boosting,
        m ? Math.max(0, m.wind) : 0,
        +(m?.kind === 'side' || m?.kind === 'wall'),
        +(m?.kind === 'rear'),
        +(m?.kind === 'block'),
      )
  }
  return row
}
