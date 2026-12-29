import { CFG, laneX } from './config'
import { DIFFICULTY, type Rules } from './difficulty'
import { clamp } from './rng'
import type { Sim } from './sim'
import { SIZE, type GameEvent, type Input, type Kind, type Vehicle } from './types'

// 新手教程：在真的路上开，一次教一件事。该按键时世界停住，按对了才接着走；怎么撞都不会坏。

export type Press = 'left' | 'right' | 'up' | 'down' | 'drift' | 'boost'
type Step = 'gas' | 'left' | 'right' | 'brake' | 'near' | 'boost' | 'truck' | 'drift'
const ORDER: Step[] = ['gas', 'left', 'right', 'brake', 'near', 'boost', 'truck', 'drift']
const PRAISE: Record<Step, string> = {
  gas: '就这样，一直踩着',
  left: '好',
  right: '好',
  brake: '停得住了',
  near: '擦过去了，氮气涨了',
  boost: '撞飞了',
  truck: '绕过去了',
  drift: '漂起来了。漂够了松手，出弯会加速',
}
const KEYS: Record<Exclude<Step, 'drift'>, Press[]> = {
  gas: ['up'],
  left: ['left'],
  right: ['right'],
  brake: ['down'],
  near: ['left', 'right'],
  boost: ['boost'],
  truck: ['left', 'right'],
}
/** 教程里用简单档的规矩，路上空着，只放教程要用的车。 */
const RULES: Rules = { ...DIFFICULTY.easy, foes: 0, tame: true }

export class Lesson {
  at = 0
  /** 夸一句的时间，过了才教下一件。 */ private cheer = 0
  /** 这一步摆过几辆车、撞飞几辆。 */ private tries = 0
  private hits = 0
  private from = 0
  private car: Vehicle | null = null
  private miss = ''
  /** 眼前这辆挨过撞了。 */ private bumped = false
  private slid = 0
  readonly steps: Step[]

  constructor(
    readonly sim: Sim,
    /** 自动油门开着，就不教踩油门。 */ autoGas: boolean,
    readonly touch: boolean,
  ) {
    this.steps = ORDER.filter((s) => s !== 'gas' || !autoGas)
    sim.rules = RULES
    sim.gearbox = 'auto'
    sim.weatherPick = 'clear'
    sim.route = Array.from({ length: CFG.day.count }, () => 'city' as const)
    sim.setPassengers([])
    sim.fresh()
    sim.startDay(3) // 上午，看得清
    sim.x = laneX(1)
    this.clear()
  }
  /** 路上不来别的车，也没有弯。 */
  private clear() {
    const s = this.sim
    s.turns = []
    s.vehicles = []
    s.cans = []
    s.wrecks = []
    s.quest = null
    s.spawnAt = s.nextCan = s.nextGold = s.frontAt = 1e9
    s.rivalsLeft = 0
  }
  get step(): Step | null {
    return this.steps[this.at] ?? null
  }
  get done() {
    return this.at >= this.steps.length
  }
  get cheering() {
    return this.cheer > 0
  }
  /** 这会儿要按哪几个键。 */
  get keys(): Press[] {
    const s = this.step
    if (!s || this.cheering) return []
    if (s === 'drift') return this.inBend ? [this.dir > 0 ? 'right' : 'left', 'drift'] : []
    return KEYS[s]
  }
  /** 进弯了。提前按会一头扎到护栏上，所以到了才说。 */
  private get inBend() {
    const t = this.sim.turns.at(-1)
    return !!t && this.sim.s > t.s - 4 && this.sim.s < t.s + t.len
  }
  private get dir() {
    return Math.sign(this.sim.turns.at(-1)?.k ?? 1)
  }
  get text(): string {
    const s = this.step,
      b = this.touch
    if (!s) return ''
    if (this.cheering) return PRAISE[s]
    if (this.miss) return this.miss
    switch (s) {
      case 'gas':
        return b ? '按住油门加速' : '按住 ↑ 踩油门'
      case 'left':
        return '往左换一条道'
      case 'right':
        return '再往右换回来'
      case 'brake':
        return b ? '按住刹车，慢下来' : '按住 ↓ 刹车，慢下来'
      case 'near':
        return '往旁边那辆车靠，贴着它超过去，攒氮气'
      case 'boost':
        return this.hits ? '按住别松，前面还有' : '前面堵住了。按住喷氮气，喷的时候撞不坏，小车直接撞飞'
      case 'truck':
        return '大货车撞不开，喷着氮气也不行，往旁边绕'
      case 'drift':
        return this.inBend
          ? `往${this.dir > 0 ? '右' : '左'}打，两个一起按住，漂过去`
          : `前面是急${this.dir > 0 ? '右' : '左'}弯，到了再按`
    }
  }

  /** 世界走多快：0 是停着等你按。 */
  flow(i: Input): number {
    const s = this.sim
    if (this.done || this.cheering) return 1
    const near = this.car && !this.car.fly ? this.car.s - s.s : 1e9
    switch (this.step) {
      case 'gas':
        return i.throttle > 0 ? 1 : 0
      case 'left':
        return i.steer < 0 ? 1 : 0
      case 'right':
        return i.steer > 0 ? 1 : 0
      case 'brake':
        return i.throttle < 0 ? 1 : 0
      case 'near':
        return near < 45 ? 0.55 : 1
      case 'boost':
        return near < 42 && !i.boost ? 0 : 1
      case 'truck':
        if (near > 48 || near < 0 || this.clearOf()) return 1
        return i.steer ? 0.6 : 0
      case 'drift': {
        const t = s.turns.at(-1)
        if (!t || s.s < t.s + 12 || s.s > t.s + t.len || this.slid > 1.1) return 1
        return i.drift && i.steer === this.dir ? 1 : 0
      }
    }
    return 1
  }
  private clearOf() {
    return !this.car || Math.abs(this.car.x - this.sim.x) > SIZE[this.car.kind].w + CFG.car.halfW + 0.15
  }

  private put(kind: Kind, lane: number, ahead: number, v: number) {
    const s = this.sim
    this.car = {
      id: s.nextId++,
      kind,
      lane,
      toLane: lane,
      x: laneX(lane),
      s: s.s + ahead,
      v,
      tint: this.tries % 5,
      look: 0.3,
      signal: 0,
      passed: false,
      wasAhead: true,
      fly: null,
    }
    this.tries++
    this.bumped = false
    s.vehicles.push(this.car)
  }
  private get lane() {
    return clamp(Math.round(this.sim.x / CFG.laneW + (CFG.lanes - 1) / 2), 0, CFG.lanes - 1)
  }

  /** 每走一小步之后看一眼：做到了就夸一句，没做到就再摆一次。 */
  after(dt: number, events: GameEvent[]) {
    const s = this.sim,
      has = (t: GameEvent['type']) => events.some((e) => e.type === t)
    // 撞不坏，沙暴不追，也永远开不到收费站。
    s.armor = s.armorMax
    s.storm = CFG.storm.start
    if (s.progress > 0.35) s.dayStart = s.s - s.dayLength * 0.35
    if (this.done) return
    if (this.cheer > 0) {
      if ((this.cheer -= dt) <= 0) this.next()
      return
    }
    const flown = !!this.car?.fly,
      passed = !!this.car && !flown && this.car.s < s.s - 8
    switch (this.step) {
      case 'gas':
        if (s.v > CFG.speed.fast) this.pass()
        break
      case 'left':
        if (s.x < this.from - 2.4) this.pass()
        break
      case 'right':
        if (s.x > this.from + 2.4) this.pass()
        break
      case 'brake':
        if (s.v < 18) this.pass()
        break
      case 'near':
        if (has('near')) this.pass()
        else if (!this.car || flown || passed) {
          // 放在你旁边那条道，两边都有路就放右边。
          if (flown || this.bumped) this.miss = '撞上了。教程里撞不坏，再来一辆'
          else if (this.car) this.miss = '离得远了点，再靠近一些，车身差不多挨着'
          this.put('car', this.lane < CFG.lanes - 1 ? this.lane + 1 : this.lane - 1, 130, 16)
        } else if (has('hit')) this.bumped = true
        break
      case 'boost':
        s.nitro = CFG.nitro.max
        if (has('smash') && ++this.hits >= 3) this.pass()
        else if (!this.car || flown || passed) this.put('car', this.lane, this.hits ? 60 : 130, 16)
        break
      case 'truck':
        if (has('hit')) this.miss = '撞上了，教程里撞不坏。往旁边打，绕开它'
        // 撞过就再来一辆，第二辆不管怎么过去都算。
        if (passed && (!this.miss || this.tries > 1)) this.pass()
        else if (!this.car || flown || passed) this.put('truck', this.lane, 140, 16)
        break
      case 'drift': {
        const t = s.turns.at(-1)
        if (s.drift && this.inBend) this.slid += dt
        if (this.slid > 1.1) this.pass()
        else if (!t || s.s > t.s + t.len + 30) {
          this.slid = 0
          s.turns = [{ s: s.s + 190, len: 170, k: (s.x > 0 ? -1 : 1) * CFG.turn.sharp[0]! }]
        }
      }
    }
  }
  private pass() {
    this.miss = ''
    this.cheer = 1.3
  }
  private next() {
    this.at++
    this.tries = this.hits = this.slid = this.cheer = 0
    this.miss = ''
    this.car = null
    this.from = this.sim.x
    if (this.step !== 'drift') this.sim.turns = []
  }
}
