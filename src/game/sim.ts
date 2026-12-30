import { handsOn, DIFFICULTY, type Rules } from './difficulty'
import { clockAt, goldenMultiplier, isNight, SUNRISE } from './daylight'
import { dayTraffic, type Habit, type Member, type Usage } from './usage'
import type { Can, GameEvent, Input, Plan, Vehicle, Wreck, WreckNote } from './types'
import { activeCombos, makeQuest, type Passenger, type Quest } from './passengers'
import {
  CFG,
  ROAD_HALF,
  laneX,
  heatOf,
  tierOf,
  type Gearbox,
  type VehicleType,
  type Turn,
  type Zone,
} from './config'
import { clamp, makeRng, type Rng } from './rng'
import { curveAt, layTurns } from './road'
import type { Stretch } from './stretch'
import { STRETCH } from './stretch'
import { ROUTE, THEMES, type Theme } from './themes'
import { shift } from './gearbox'
import { drive, settleYaw } from './driving'
import { pullOut, spawn, moveTraffic, type Flock } from './traffic'
import { pincer } from './pincer'
import type { Brain } from './brain'
import { driveRival } from './rival'
import { award, bank, emptyLedger, total } from './scoring'
import { collide } from './contact'
import { deliver, pickups } from './supply'
import { chase } from './storm'
import {
  clearSky,
  forecast,
  planWeather,
  turnTo,
  weathering,
  type Sky,
  type Weather,
  type WeatherPick,
} from './weather'

/**
 * 玩法内核：不认识画面、不认识 React，机器人也能跑。
 * 这里只放一局的状态和每一步的先后顺序；规则在同目录各文件里，它们直接读写这份状态。
 */
export class Sim {
  // 车的位置和速度
  s = 0
  x = laneX(1)
  vx = 0
  v: number = CFG.speed.cruise
  // 天数、车况、氮气
  day = 0
  dayStart = 0
  sawSunrise = false
  private goldenUntil = 0
  armor: number = CFG.car.armor
  armorMax: number = CFG.car.armor
  nitro: number = CFG.nitro.start
  boosting = false
  // 连击和得分
  combo = 0
  comboLeft = 0
  bestCombo = 0
  invulnerable = 0
  /** 这段路已经领过的一次性得分。 */ given = new Set<string>()
  /** 每种来源各得了多少，只由 award 写。 */ ledger = emptyLedger()
  banked = 0
  storm: number = CFG.storm.start
  /** 被沙暴吞了多深，到 1 就输；rescued 是这段路的救命氮气给过没有。 */ engulf = 0
  swallowed = false
  rescued = false
  time = 0
  near = 0
  smashed = 0
  /** 赢过几个对手。 */ beaten = 0
  dead: null | 'crash' | 'storm' = null
  // 路上的东西
  vehicles: Vehicle[] = []
  cans: Can[] = []
  wrecks: Wreck[] = []
  events: GameEvent[] = []
  seated: Passenger[] = []
  combos = new Set<string>()
  /** 连击奖金，断连时入账。 */
  pot = 0
  quest: Quest | null = null
  boostSmash = 0
  /** 这一口氮气喷了多久，「流星」下次几时能再触发。 */ boostFor = 0
  meteorAt = 0
  tapAt = 0
  // 变速箱
  vehicle: VehicleType = 'fuel'
  power = 0
  charge = 0
  regenLoss = 0
  exitUntil = 0
  gearbox: Gearbox = 'auto'
  /** 自动油门开没开，只影响得分。 */ autoGas = false
  /** 这把操作倍率最低的时候，中途切手动不多给。 */ hands = Infinity
  gear = 1
  clutch = false
  handbrake = false
  /** 漂移方向，0 是没在漂。 */ drift = 0
  gas = 0
  /** 轮胎试车版开没开；tail 是车尾甩开多少，带方向；foot 是刹车踩了多深。 */ tyre = false
  tail = 0
  foot = 0
  tailAt = 0
  /** 入弯减速辅助开没开。 */ ease = false
  /** 油门踩下去多深，只有要自己踩油门的难度用。 */ pedal = 0
  /** 对手的脑子；没装就按 rival.ts 里写好的来。 */ brain: Brain | null = null
  /** 这一局的难度。 */ rules: Rules = DIFFICULTY.normal
  /** 氮气上次烧完的时刻、上一步按没按氮气。 */ spentAt = -9
  asked = false
  /** 撞车后的保护到几时，车身只在这段时间闪；蹭护栏断氮气的时刻。 */ hurtUntil = -9
  cutAt = -9
  glowUntil = -9
  stopped = 0
  far = 0
  calmUntil = -1e9
  /** 高难度过了站还没选人：车流、沙暴照旧，一直开到选好。 */ waiting = false
  /** 过站选人这段路：还是你在开，但路上不来车、弯不甩人、撞不坏、沙暴不追，也不计分。 */ safe = false
  slide = { t: 0, bend: 0, points: 0, out: 0, turn: -1 }
  // 路形和场景
  turns: Turn[] = []
  zone: Zone = { at: -1e9, from: 'city', to: 'city', half: 0 }
  /** 脚下的曲率，右弯为正。 */ k = 0
  slip = 0
  /** 车身横摆角，漂移时最大。 */ yaw = 0
  paid = -1
  /** 正蹭着哪边护栏。 */ scraping = 0
  perfectAt: number[] = []
  /** 每天开在什么路上，不够长就循环。 */ route: Theme[] = ROUTE
  /** 每天是哪种路段，不填就是普通。 */ stretches: Stretch[] = []
  /** 正在出场的车流阵型。 */ flock: Flock | null = null
  // 天气，规则见 weather.ts
  weather: Weather = 'drizzle'
  weatherPick: WeatherPick = 'drizzle'
  weatherPlan: Weather[]
  /** 此刻头顶的天气。 */ sky: Sky = clearSky()
  skyFrom: Sky = clearSky()
  skyAt = -1e9
  frontAt = Infinity
  /** 轮子底下此刻的抓地和刹车，小雨是 1。 */ grip = 1
  brake = 1
  rampEnd = -1e9
  shiftLock = 0
  rivalAt = 0
  rivalsLeft = 0
  /** 最早什么时候能再一起动手，这次用哪招。 */ pincerAt = 0
  /** 上一招刚过，这之前谁都不许再动手。 */ lullAt = 0
  team: 'pincer' | 'box' | null = null
  /** 上一招，下一招不重样。 */ lastPlan: Plan | null = null
  merged = true
  // 随机数和各类计时。rng 管路况，luck 管运气。
  rng: Rng
  nextId = 1
  spawnAt = 0
  cansLeft = 0
  nextCan = 0
  live: Member[] = []
  saves = 0
  traffic: number[] = []
  lastRepair = 0
  luck: Rng
  /** AI 临场的念头，和路况分开，帧率不影响后面出什么车。 */ whim: Rng
  nextGold = 0
  lastNear = { side: 0, at: -9 }

  constructor(
    readonly usage: Usage,
    readonly seed: number,
    readonly notes: WreckNote[] = [],
    luckSeed = seed,
  ) {
    this.rng = makeRng(seed)
    this.luck = makeRng(luckSeed * 7 + 3)
    this.whim = makeRng(luckSeed * 11 + 5)
    this.weatherPlan = planWeather(luckSeed, CFG.day.count)
  }

  get launchReady() {
    return this.charge === 1 || (this.charge > 0 && this.time < this.exitUntil)
  }

  get heat() {
    return heatOf(this.combo)
  }
  get tier() {
    return tierOf(this.combo)
  }
  /** 这串连击现在断掉能拿到多少。 */
  /** 结算倍率：难度乘操作。 */
  get rate() {
    return this.rules.rate * Math.min(this.hands, handsOn(this))
  }
  get score() {
    return total(this.ledger)
  }
  /** 过了站还没选人：这段路不进分，连击不涨也不掉。 */
  get closed() {
    return this.safe || this.waiting
  }
  get potValue() {
    return this.tier > 0 ? this.pot * (1 + this.heat * CFG.pot.perTier) : 0
  }

  level(h: Habit) {
    return this.seated.find((p) => p.habit === h)?.level ?? 0
  }
  setPassengers(p: Passenger[]) {
    this.seated = p
    this.combos = new Set(activeCombos(p).map((c) => c.title))
    const max = this.rules.armor + Math.max(0, this.level('heavy') - 1)
    this.armor += max - this.armorMax
    this.armorMax = max
  }
  get stretch(): Stretch {
    return this.stretches[this.day] ?? 'mixed'
  }
  /** 氮气刚收住，还能撞飞小车。撞车后的保护不算。 */
  get afterglow() {
    return (
      !this.boosting && this.invulnerable > 0 && this.time >= this.hurtUntil && this.time < this.glowUntil
    )
  }
  /** 连击能留多久。 */
  get comboSpan() {
    return CFG.combo.window + [0, 1.5, 2.5, 4][this.level('steady')]!
  }
  /** 正式开局：选人时背景里开的那一段不算数。 */
  fresh() {
    this.charge = this.power = this.regenLoss = this.exitUntil = 0
    this.sawSunrise = false
    this.goldenUntil = 0
    this.hands = Infinity
    this.ledger = emptyLedger()
    this.pot = this.near = this.smashed = this.beaten = this.time = 0
    this.combo = this.bestCombo = this.engulf = this.lastRepair = this.meteorAt = this.tapAt = 0
    this.lastNear = { side: 0, at: -9 }
    this.spentAt = this.hurtUntil = this.cutAt = -9
    this.pedal = 0
    this.nitro = CFG.nitro.start
    this.armor = this.armorMax
    this.storm = CFG.storm.start
    this.swallowed = false
    this.live = []
    this.events = []
  }
  get dayLength() {
    return CFG.day.length + this.day * CFG.day.growth
  }
  get progress() {
    return clamp((this.s - this.dayStart) / this.dayLength, 0, 1)
  }
  get hour() {
    return Math.min(23, Math.floor(this.progress * 24))
  }
  /** 天上的钟点，画面和界面看它；hour 只管用量曲线走到哪一格。 */
  get clock() {
    return clockAt(this.pace)
  }
  get isNight() {
    return isNight(this.clock)
  }
  get stake() {
    return (1 + this.day * CFG.stake.perDay) * this.sky.bonus * goldenMultiplier(this.clock)
  }

  /** 越往后越快：天数和当天进度一起算。 */
  get pace() {
    return this.day + this.progress
  }
  /** 某一挡的最高车速，倒挡也算正数。 */
  gearMax(g = this.gear) {
    return g < 0
      ? CFG.gears.reverse
      : CFG.gears.max[Math.max(0, g - 1)]! * (1 + (this.pace * CFG.speed.perDay) / CFG.speed.fast)
  }
  get rpm() {
    if (this.vehicle === 'electric') return 0
    return this.clutch || this.gear === 0
      ? this.gas > 0
        ? 0.75
        : 0.3
      : clamp(Math.abs(this.v) / this.gearMax(), 0.12, 1.08)
  }
  /** 匝道在某处的宽度，过了收窄段就是 0。 */
  rampWidth(s: number) {
    const t = clamp((s - this.rampEnd) / CFG.ramp.taper, 0, 1)
    return CFG.ramp.width * (1 - t * t * (3 - 2 * t))
  }
  /** 换挡，规则见 gearbox.ts。 */
  shift(dir: number) {
    shift(this, dir)
  }

  /** start：true 从匝道低速起步；'roll' 接着上一天往前开，车速、车流都不断；不填是直接上路（测试和首页用）。 */
  startDay(day: number, start: boolean | 'roll' = false) {
    const roll = start === 'roll',
      onRamp = start === true,
      was = this.themeHere,
      keep = roll
        ? {
            v: this.safe || this.waiting ? this.v : Math.max(this.v, CFG.scene.glide * 0.85),
            gear: this.gear,
            boosting: this.boosting,
            combo: this.combo,
            cars: this.vehicles.filter(
              (o) => (this.safe && o.rival?.state === 'done') || (!o.rival && !o.fly),
            ),
          }
        : null
    if (!roll) this.charge = this.power = this.regenLoss = this.exitUntil = 0
    this.day = day
    this.dayStart = this.s
    this.traffic = dayTraffic(this.usage, day)
    this.rng = makeRng(this.seed * 31 + day * 977)
    this.vehicles = []
    this.cans = []
    this.flock = null
    this.spawnAt = this.s + 130
    this.cansLeft = CFG.cans.perDay
    this.given.clear()
    this.nextCan = this.s + 170
    this.gear = 1
    this.clutch = this.handbrake = false
    this.shiftLock = this.stopped = this.drift = 0
    this.slide = { t: 0, bend: 0, points: 0, out: 0, turn: -1 }
    this.slip = this.scraping = this.k = this.tail = this.foot = 0
    this.paid = -1
    this.far = this.s
    this.calmUntil = -1e9
    this.merged = true
    this.rampEnd = -1e9
    this.storm = Math.max(this.storm, CFG.storm.start)
    this.boosting = false
    this.rescued = false
    this.combo = 0
    this.pot = 0
    this.v = CFG.speed.cruise
    this.nextGold = this.s + 200 + this.luck() * CFG.gold.spread
    this.saves = this.level('steady') === 3 ? 2 : this.level('steady') > 0 ? 1 : 0
    this.quest = this.seated.length
      ? makeQuest(this.seated[Math.floor(this.luck() * this.seated.length)]!, day)
      : null
    this.rivalsLeft =
      1 + (day >= 1 ? 1 : 0) + (day >= 4 ? 1 : 0) + STRETCH[this.stretch].extra + this.rules.foes
    this.rivalAt = this.dayStart + this.dayLength * (CFG.rival.from + this.luck() * CFG.rival.spread)
    const to = this.themeOf(day)
    if (!roll || day === 0 || this.laid !== day)
      this.turns = layTurns(this.seed, day, to, this.dayStart, this.dayLength, onRamp || roll, this.stretch)
    this.laid = day
    // 交界早就排好、已经看得见了，过站时不能再挪；直接上路的才从头排。
    if (!roll || day === 0) this.zone = { at: -1e9, from: to, to, half: 0 }
    else if (this.zone.to !== to || (was !== to && this.zone.at < this.s))
      this.zone = this.border(was, to, this.s + CFG.scene.ahead)
    // 过站时接着上一段的天气，半路再变。
    turnTo(this, forecast(this, day)[0], !roll)
    this.frontAt = this.s + this.dayLength * 0.42
    // 新车从看不清的远处才开始出现，不会凭空冒在眼前。
    if (keep) {
      this.v = keep.v
      this.gear = Math.max(1, keep.gear)
      this.boosting = keep.boosting
      this.combo = keep.combo
      this.comboLeft = this.comboSpan + 1.5 // 过站不断连，多留一口气
      this.vehicles = keep.cars
      this.spawnAt = this.s + CFG.traffic.ahead
      this.calmUntil = this.s + (this.safe ? CFG.scene.calm : 80)
      if (this.safe) this.invulnerable = Math.max(this.invulnerable, CFG.scene.settle)
      this.far = this.s
    }
    this.safe = this.waiting = false
    if (onRamp) pullOut(this, to === 'city')
    if (day > 0 && this.rules.mend) this.armor = Math.min(this.armorMax, this.armor + 1)
    this.wrecks = this.notes
      .filter((n) => n.day === day)
      .map((n) => ({
        id: this.nextId++,
        // 停在路肩上，不挡车流，靠过去就能拿到
        x: (n.x < 0 ? -1 : 1) * (ROAD_HALF + 0.4),
        s: this.dayStart + clamp(n.at, 0.08, 0.94) * this.dayLength,
        name: n.name,
        words: n.words,
        mine: !!n.mine,
        taken: false,
      }))
  }
  private border(from: Theme, to: Theme, at: number) {
    if (from === to) return { at: -1e9, from: to, to, half: 0 }
    return { at, from, to, half: THEMES[from].tunnel || THEMES[to].tunnel ? CFG.scene.half : 0 }
  }
  /** 弯道铺到第几段了。 */
  private laid = 0
  /** 上一处交界甩到身后就排下一处，远处的景物才有一整段路慢慢升起来。 */
  foresee() {
    const day = this.day + 1,
      end = this.dayStart + this.dayLength
    if (day >= CFG.day.count) return
    // 下一段的弯也要在看得见之前铺好，不然过站时前面的路会突然拐一下
    if (this.laid < day && this.s > end - 900) {
      this.laid = day
      const old = this.turns.filter((t) => t.s + t.len > this.s - 40)
      this.turns = [
        ...old,
        ...layTurns(
          this.seed,
          day,
          this.themeOf(day),
          end,
          this.dayLength + CFG.day.growth,
          true,
          this.stretches[day],
        ),
      ]
    }
    if (this.zone.to !== this.themeOf(this.day)) return
    if (this.s < this.zone.at + this.zone.half + 90) return
    const next = this.themeOf(day)
    if (next !== this.zone.to) this.zone = this.border(this.zone.to, next, end + CFG.scene.ahead)
  }
  themeOf(day: number): Theme {
    return this.route[day % this.route.length]!
  }
  themeAt(s: number): Theme {
    return s < this.zone.at ? this.zone.from : this.zone.to
  }
  get themeHere() {
    return this.themeAt(this.s)
  }
  get inTunnel() {
    return this.zone.half > 0 && Math.abs(this.s - this.zone.at) < this.zone.half
  }
  /** 过站选人时车自己往前开：跟着前车走，不碰撞、不计分，沙暴也不动。top 是想开多快，结算时给 0 就慢慢停下。 */
  glide(dt: number, top: number = CFG.scene.glide, brake = 9) {
    const lead = this.vehicles
        .filter((o) => !o.fly && o.s > this.s && Math.abs(o.x - this.x) < 2.6)
        .reduce((m, o) => (o.s < m.s ? o : m), { s: Infinity, v: 99 }),
      room = lead.s - this.s - CFG.scene.gap
    const want = Math.max(0, Math.min(top, room < 40 ? lead.v + room * 0.35 : 99))
    this.v += clamp(want - this.v, -(room < 40 ? 26 : brake) * dt, 10 * dt)
    this.boosting = this.handbrake = this.clutch = false
    this.drift = this.slip = this.k = this.scraping = this.tail = 0
    this.time += dt
    const lane = laneX(clamp(Math.round(this.x / CFG.laneW + (CFG.lanes - 1) / 2), 0, CFG.lanes - 1))
    this.vx += (clamp((lane - this.x) * 1.5, -3, 3) - this.vx) * Math.min(1, dt * 5)
    this.x += this.vx * dt
    this.s += this.v * dt
    this.foresee()
    weathering(this)
    settleYaw(this, dt)
    this.gear = 1
    if (this.vehicle === 'electric') {
      this.power *= Math.exp(-dt * 10)
      this.regenLoss = 0
    } else while (this.gear < CFG.gears.max.length && this.v > this.gearMax() * 0.93) this.gear++
    for (const o of this.vehicles) if (o.rival) o.s += o.v * dt
    moveTraffic(this, dt)
  }
  /** 某处的曲率，进出弯各有一段过渡。 */
  turnAt(s: number) {
    return curveAt(this.turns, s)
  }
  /** 正在过的弯，或者马上要到的弯。 */
  get nextTurn() {
    const t = this.turns.find((q) => q.s + q.len > this.s)
    // 雾和雪里看不远，早点报弯。
    return t && t.s - this.s < CFG.turn.warn * (1 + this.sky.fog * 0.4)
      ? { dir: Math.sign(t.k), sharp: Math.abs(t.k) > 0.0035, away: Math.max(0, t.s - this.s) }
      : null
  }
  /** 朋友刚发了请求：只会让下一罐提早、由他送来，不会多给。 */
  liveRequest(from: Member) {
    if (from.id !== this.usage.me.id && this.live.length < 3) this.live.push(from)
  }
  get cansRemaining() {
    return this.cansLeft
  }

  private daylight(before: number) {
    const now = this.clock
    if (goldenMultiplier(before) === 1 && goldenMultiplier(now) > 1 && now > this.goldenUntil) {
      this.goldenUntil = now < 12 ? 12 : 24 // 倒车再进同一时段不重复提示
      this.events.push({ type: 'golden' })
    }
    if (this.sawSunrise || before >= SUNRISE || now < SUNRISE) return
    this.sawSunrise = true
    this.armor = Math.max(this.armor, Math.min(this.armorMax, this.armor + 1))
    this.nitro = CFG.nitro.max
    const points = Math.round(800 * this.stake)
    award(this, 'sunrise', points)
    this.events.push({ type: 'sunrise', points })
  }

  /** 过站了，开始选人。选完 startDay 会解除。 */
  rest() {
    this.safe = true
    this.rivalsLeft = 0
    for (const o of this.vehicles) o.passed = true
  }
  private cross(dt: number, input: Input) {
    const { nitro, pot, combo, comboLeft } = this
    this.time += dt
    this.invulnerable = Math.max(this.invulnerable, 0.3)
    this.foresee()
    weathering(this)
    this.far = Math.max(this.far, this.s + Math.abs(this.v) * dt + 1)
    drive(this, dt, input)
    driveRival(this, dt)
    moveTraffic(this, dt)
    collide(this)
    // 选多久都一样：分数、奖金、连击不动，氮气只会用掉
    Object.assign(this, { pot, combo, comboLeft, nitro: Math.min(nitro, this.nitro) })
  }
  step(dt: number, input: Input, preview = false) {
    if (this.dead) return
    if (this.safe) return this.cross(dt, input)
    this.time += dt
    this.foresee()
    weathering(this)
    const before = this.clock
    drive(this, dt, input)
    if (!preview) {
      this.hands = Math.min(this.hands, handsOn(this))
      this.daylight(before)
    }
    spawn(this)
    driveRival(this, dt)
    pincer(this)
    moveTraffic(this, dt)
    deliver(this)
    collide(this)
    if (this.dead) return // 撞毁就到此为止，不再捡东西，沙暴也不能改写死因
    pickups(this)
    chase(this, dt)
    if (!this.dead && !this.waiting && this.s >= this.dayStart + this.dayLength) {
      // 奖金在站口入账，连击带到下一段。
      const combo = this.combo
      bank(this)
      this.combo = combo
      this.events.push({ type: 'dayEnd' })
    }
  }

  get comboBonus() {
    const { full, scoreStep, slowStep } = CFG.combo
    // 前四十连涨得快，之后还涨，但慢；一百连以上不再加
    return 1 + Math.min(this.combo, full) * scoreStep + clamp(this.combo - full, 0, 60) * slowStep
  }

  drain(): GameEvent[] {
    const e = this.events
    this.events = []
    return e
  }
}
