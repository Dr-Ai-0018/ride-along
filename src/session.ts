import { useRecords } from './records'
import { checkBrain, netBrain, type Brain, type BrainFile } from './game/brain'
import hellBrain from './game/hell-brain.json'
import { DIFFICULTY, ROMP, isDifficulty, levelOf, type Difficulty } from './game/difficulty'
import {
  placement,
  completed,
  dailySeed,
  dayKey,
  RULE,
  ruleOf,
  takeHome,
  type Career,
  type Road,
  type RunRecord,
  bestAt,
} from './game/stats'
export type { Career } from './game/stats'
import { create } from 'zustand'
import { promoted } from './game/feats'
import { clockText } from './game/daylight'
import { CFG, type Gearbox, type VehicleType } from './game/config'
import { makeOffers, seat, type Offer, type Passenger, type Quest } from './game/passengers'
import { makeRng } from './game/rng'
import { SOURCES, SOURCE_NAME } from './game/scoring'
import { Sim } from './game/sim'
import { THEMES, planRoute } from './game/themes'
import { planStretch, type Stretch } from './game/stretch'
import { sandNear } from './game/storm'
import { tagOf } from './game/rival'
import type { GameEvent, Input, Rival, WreckNote } from './game/types'
import { assignHabits, demoUsage, type Member, type Usage } from './game/usage'
import { WEATHER, forecast, weatherName, turnTo, type Weather, type WeatherPick } from './game/weather'
import { jot, rewind, watch } from './tape'
import { Lesson, type Press } from './game/lesson'

export type Phase = 'menu' | 'wall' | 'pick' | 'run' | 'station' | 'over'
export interface Popup {
  id: number
  text: string
  tone: 'near' | 'smash' | 'bad' | 'friend' | 'gold' | 'thread' | 'bank'
  side: number
  color?: string
}
export interface Result {
  rank: number
  improvements: string[]
  medals: ReturnType<typeof promoted>
  saved: boolean
  /** 试车版，不记成绩。 */ trial: boolean
  kept: number
  raw: number
  /** 操作倍率，见 handsOn。 */ hands: number
  /** 分从哪来，多的在前。 */ parts: { from: string; points: number }[]
  reason: 'crash' | 'storm' | 'exit' | 'clear'
  sawSunrise: boolean
  days: number
  near: number
  smashed: number
  combo: number
  best: number
  record: boolean
  /** 这把最值钱的一下。 */ top: { text: string; points: number } | null
  level: Difficulty
  /** 停在哪。 */ where: string
  /** 比上一把多多少；第一把没有。 */ ahead: number | null
  beaten: number
}
/** 这把开到哪儿为止，结算页、发群里的和反馈都用这句。 */
export const endOf = (r: Pick<Result, 'reason' | 'where'>) =>
  r.reason === 'clear' ? '七段全跑完' : `停在${r.where}`
export interface Hud {
  score: number
  turn: { dir: number; sharp: boolean; away: number } | null
  drifting: boolean
  combo: number
  comboLeft: number
  comboSpan: number
  nitro: number
  boosting: boolean
  armor: number
  armorMax: number
  storm: number
  progress: number
  clock: number
  hour: number
  night: boolean
  stake: number
  speed: number
  cans: number
  tier: number
  heat: number
  pot: number
  quest: Quest | null
  power: number
  charge: number
  launchReady: boolean
  handbrake: boolean
  gear: number
  rpm: number
  /** 沙有多近，0 到 1；engulf 是被吞了多深。 */ sand: number
  engulf: number
  /** 离收费站还有多少米。 */ gate: number
  /** 选人读条，0 到 1。 */ aim: number
  duel: null | {
    name: string
    color: string
    tag: string
    lead: number
    left: number
    racing: boolean
    hp: number
    hpMax: number
    nitro: number
    boosting: boolean
    /** 他要动手了：从左、从右、从后面、在前面急刹、左右一起、前后一起。 */
    move: null | 'left' | 'right' | 'back' | 'front' | 'both' | 'box'
    /** 还在前面等你。 */ ahead: boolean
  }
}
interface State {
  /** 自动油门：松手也一直踩着，刹车时才松。 */ autoGas: boolean
  /** 入弯减速：急弯前替你收油点刹。 */ ease: boolean
  /** 轮胎试车版，不记成绩。 */ tyre: boolean
  /** 从文件装的对手脑子，不记成绩；没装是 null。 */ brain: BrainFile | null
  road: Road
  /** 正在上新手教程：第几步、说什么、按哪几个键。 */ lesson: null | {
    at: number
    of: number
    text: string
    keys: Press[]
    good: boolean
    done: boolean
  }
  /** 用的是站点递来的真实用量。 */ real: boolean
  phase: Phase
  paused: boolean
  ready: boolean
  muted: boolean
  vehicle: VehicleType
  /** 选的难度；今日之路固定普通，正在开的这把看 playing。 */ level: Difficulty
  gearbox: Gearbox
  view: View
  day: number
  hud: Hud
  popups: Popup[]
  route: { weather: [Weather, Weather]; stretch: Stretch }[]
  sunrise: { id: number; points: number } | null
  banner: { id: number; tier: number } | null
  /** 刚到的整十连，车顶闪一下。 */ mark: { id: number; combo: number } | null
  seated: Passenger[]
  offers: Offer[]
  /** 还没到站就选好的：选了谁，或者下高速。 */ choice: Offer | 'exit' | null
  /** 正在读条的那个，读完就定，见 aim。 */ aiming: Offer | 'exit' | null
  career: Career
  result: Result | null
  best: number
  weather: WeatherPick
  sky: Weather
}
const HUD0: Hud = {
  score: 0,
  turn: null,
  drifting: false,
  combo: 0,
  comboLeft: 0,
  comboSpan: CFG.combo.window,
  nitro: 45,
  boosting: false,
  armor: 3,
  armorMax: 3,
  storm: 150,
  progress: 0,
  clock: 0,
  hour: 0,
  night: true,
  stake: 1,
  speed: 0,
  cans: CFG.cans.perDay,
  tier: 0,
  heat: 0,
  pot: 0,
  quest: null,
  power: 0,
  charge: 0,
  launchReady: false,
  handbrake: false,
  gear: 1,
  rpm: 0,
  sand: 0,
  engulf: 0,
  gate: 9999,
  aim: 0,
  duel: null,
}
/** 视角：车后、车内、车头。 */
export type View = 'chase' | 'cabin' | 'hood'
const VIEWS: View[] = ['chase', 'cabin', 'hood'],
  VIEW_NAME = { chase: '车后视角', cabin: '车内视角', hood: '车头视角' }
/** 连击分档的颜色，画面、界面共用。 */
export const TIER_COLOR = [
  '#6fd3ff',
  '#6fd3ff',
  '#ffb765',
  '#ff8a3d',
  '#ff5638',
  '#ff3d8b',
  '#c77dff',
  '#fff0c2',
]

// 存不了（隐私模式、禁用存储）就当没有记录，不影响玩。
const load = <T>(k: string, d: T): T => {
  try {
    // 存坏了、类型对不上也当没有。
    const v = JSON.parse(localStorage.getItem(k) ?? '') as T
    return d !== null && typeof v !== typeof d ? d : v
  } catch {
    return d
  }
}
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* 同上 */
  }
}

const seats = (u: Usage): Passenger[] => {
  const habits = assignHabits(u.friends)
  return u.friends.map(({ id, name, color, note }) => ({
    member: { id, name, color, note },
    habit: habits.get(id)!,
    level: 1,
  }))
}
/** 今日之路人人一样，一直用这份固定的数据和乘客，不受各站真实用量影响。 */
const FIXED = demoUsage(),
  fixedRoster = seats(FIXED)
export let usage: Usage = FIXED
export let roster: Passenger[] = fixedRoster
let waiting: Usage | null = null
/** 换上站点递来的真实用量。开着车时先放着，回首页再换。 */
export function adopt(u: Usage) {
  if (get().phase !== 'menu') {
    waiting = u
    return
  }
  waiting = null
  usage = u
  roster = seats(u)
  live.sim = newRoad()
  scenic()
  set({ real: !!u.real })
}
const today = new Date(),
  dice = () => (Math.random() * 1e6) | 0
/** 自由模式每一把都是一条新路：弯、车流、场景顺序、路边的楼和树全部重来。 */
const newRoad = (notes: WreckNote[] = [], seed = dice(), luck = dice(), data = usage) => {
  const s = new Sim(data, seed, notes, luck)
  s.route = planRoute(seed, CFG.day.count)
  s.stretches = planStretch(seed, s.route)
  return s
}
const FRIEND_WRECKS: WreckNote[] = [
  { day: 0, at: 0.62, x: 3.4, name: '小舟', words: '我以为他会让我' },
  { day: 1, at: 0.4, x: -4.6, name: '周野', words: '卡车是真的硬' },
  { day: 2, at: 0.7, x: 1.2, name: '阿北', words: '早知道下高速了' },
  { day: 4, at: 0.35, x: -1.5, name: '南风', words: '撞这儿了，分给你' },
]
const mine = () => load<WreckNote | null>('nc:wreck', null)

const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
/** 触屏是 1，键盘是 0。 */
export const REST = TOUCH ? 1 : 0
let runDay = ''
function todayRoad() {
  const seed = dailySeed(runDay)
  const s = newRoad(FRIEND_WRECKS, seed, seed, FIXED)
  s.weatherPick = 'auto'
  s.vehicle = get().vehicle
  return s
}
const savedBrain = () => {
  const f = load<BrainFile | null>('nc:brain', null)
  return f && !checkBrain(f) ? f : null
}
const savedGearbox = load<string>('nc:gearbox', 'auto')
/** 第一次来的从简单开始，开过的还是原来的手感。 */
const firstLevel = (): Difficulty => {
  const kept = load<unknown>('nc:level', null)
  return isDifficulty(kept) ? kept : useRecords.getState().career.runs ? 'normal' : 'easy'
}
export const useGame = create<State>(() => ({
  road: 'free',
  lesson: null,
  real: false,
  phase: 'menu',
  paused: false,
  ready: false,
  muted: load('nc:muted', false),
  level: firstLevel(),
  autoGas: load<boolean>('nc:autogas', TOUCH) === true,
  ease: load<boolean>('nc:ease', false) === true,
  tyre: load<boolean>('nc:tyre', false) === true,
  brain: savedBrain(),
  vehicle: load<string>('nc:vehicle', 'fuel') === 'electric' ? 'electric' : 'fuel',
  gearbox: savedGearbox === 'manual' || savedGearbox === 'semi' ? savedGearbox : 'auto',
  weather: load<WeatherPick>('nc:weather', 'auto'),
  /** 此刻头顶的天气。 */ sky: 'drizzle',
  view: load<View>('nc:view', 'chase'),
  day: 0,
  hud: HUD0,
  popups: [],
  route: [],
  sunrise: null,
  banner: null,
  mark: null,
  seated: [],
  offers: [],
  choice: null,
  aiming: null,
  career: useRecords.getState().career,
  result: null,
  best: useRecords.getState().best,
}))
const set = useGame.setState,
  get = useGame.getState
useRecords.subscribe(({ best, career }) => set({ best, career }))

/** 画面每帧直接读 sim，不经过 React；React 只拿低频快照。 */
export const live = {
  sim: newRoad(),
  input: { steer: 0, throttle: 0, boost: false, clutch: false, handbrake: false, drift: false } as Input,
  slow: 0,
  slowTo: 0.25,
  /** 世界走多快：幼儿园过站时是 0，时间暂停，选完回到 1。 */ flow: 1,
  seated: [] as Passenger[],
  preview: null as Offer | null,
  shake: 0,
  flash: 0,
  /** 打过几次雷，声音按它响。 */ thunder: 0,
  flame: '#6fd3ff',
  delivery: null as null | { color: string; t: number; x: number },
  listeners: new Set<(e: GameEvent) => void>(),
  /** 换路前留住上一帧，由画面挂上来。 */ still: null as null | (() => void),
  /** 首页和大屏天上的钟点，自己往前走；从日出前开始。 */ show: 5.6,
  /** 大屏走到这周第几天、用哪个机位。 */ wall: { day: 0, shot: 0 },
}
const newLog = () => ({
  top: null as Result['top'],
  meters: 0,
  seconds: 0,
  topSpeed: 0,
  threads: 0,
  drifts: 0,
  escapes: 0,
  hits: 0,
  /** 这一段撞没撞、连着几段没撞、最多连着几段。 */ dirty: false,
  streak: 0,
  asked: -1,
  clean: 0,
})
let log = newLog()
/** 什么都不按时油门在哪。 */
export const rest = () => (get().autoGas ? 1 : 0)
export const letGo = () =>
  Object.assign(live.input, {
    steer: 0,
    throttle: rest(),
    boost: false,
    clutch: false,
    handbrake: false,
    drift: false,
  })
let pickRng = makeRng(dice()),
  popupId = 0,
  hudAt = 0,
  attractDay = 0
const fit = (s: Sim) => {
  s.vehicle = get().vehicle
  s.weatherPick = Object.hasOwn(WEATHER, get().weather) ? get().weather : 'auto'
  s.startDay(0)
  set({ sky: s.weather })
}
/** 首页和大屏的路：先上大桥看海，天是晴的。 */
const scenic = () => {
  const s = live.sim
  if (s.route[0] !== 'bridge') s.route = ['bridge', ...s.route.filter((_, i) => i < CFG.day.count - 1)]
  fit(s)
  if (get().weather === 'auto') turnTo(s, 'clear', true)
}
scenic()

export const DAY_NAME = (d: number) => {
  const t = new Date(today)
  t.setDate(t.getDate() - 7 + d)
  return '周' + '日一二三四五六'[t.getDay()]
}

type Hit = Extract<GameEvent, { type: 'hit' }>
const HIT_WHY = (e: Hit) =>
  e.why === 'truck'
    ? e.kept
      ? '撞上货车，连击保住了'
      : e.boosting
        ? '撞上货车，氮气撞不开它'
        : '撞上货车了'
    : e.why === 'spent'
      ? '氮气刚用完，撞上了'
      : e.why === 'cut'
        ? '蹭护栏断了氮气，撞上了'
        : '撞上了'
function popup(p: Omit<Popup, 'id'>) {
  const id = ++popupId
  set({ popups: [...get().popups.slice(-5), { ...p, id }] })
  setTimeout(() => set({ popups: get().popups.filter((x) => x.id !== id) }), p.tone === 'friend' ? 2600 : 900)
}
export function startRun(road: Road = 'free') {
  runDay = dayKey(new Date())
  teacher = null
  rewind()
  const daily = road === 'daily'
  const old = daily ? null : mine(),
    notes = [...FRIEND_WRECKS, ...(old ? [{ ...old, mine: true }] : [])]
  live.still?.()
  live.sim = daily ? todayRoad() : newRoad(notes)
  if (daily) live.sim.startDay(0)
  else fit(live.sim)
  live.sim.rules = rulesOf(road)
  live.sim.ease = get().ease
  live.sim.tyre = trying()
  live.flame = '#6fd3ff'
  live.delivery = null
  live.seated = []
  live.preview = null
  live.slow = live.shake = live.flash = 0
  letGo()
  pickRng = makeRng(daily ? live.sim.seed : dice())
  set({
    road,
    lesson: null,
    sky: live.sim.weather,
    phase: 'pick',
    paused: false,
    day: 0,
    seated: [],
    result: null,
    popups: [],
    route: Array.from({ length: CFG.day.count }, (_, day) => ({
      weather: forecast(live.sim, day),
      stretch: live.sim.stretches[day] ?? 'mixed',
    })),
    sunrise: null,
    banner: null,
    mark: null,
    hud: HUD0,
    choice: null,
    aiming: null,
    offers: makeOffers(daily ? fixedRoster : roster, [], pickRng),
  })
}
/** 新手教程，见 game/lesson。上过或者跳过就不再自动出现，首页随时能再上。 */
let teacher: Lesson | null = null,
  after: Road = 'free'
const schooled = () => load<unknown>('nc:lesson', 0) === 1 || useRecords.getState().career.runs > 0
/** 首页的上车：第一次来的先上教程。 */
export const begin = (road: Road = 'free') => (schooled() ? startRun(road) : startLesson(road))
export function startLesson(next: Road = 'free') {
  live.still?.()
  after = next
  const s = newRoad([], 7, 7)
  s.vehicle = get().vehicle
  live.sim = s
  teacher = new Lesson(s, get().autoGas, REST === 1)
  Object.assign(live, {
    flame: '#6fd3ff',
    delivery: null,
    seated: [],
    preview: null,
    slow: 0,
    shake: 0,
    flash: 0,
  })
  letGo()
  log = newLog()
  set({
    road: 'free',
    sky: s.weather,
    phase: 'run',
    paused: false,
    day: s.day,
    seated: [],
    offers: [],
    choice: null,
    aiming: null,
    result: null,
    popups: [],
    sunrise: null,
    banner: null,
    mark: null,
  })
  teach()
  snapshot()
}
/** 把教程这会儿的样子交给界面，变了才更新。 */
function teach() {
  const t = teacher
  if (!t) return
  const now = { at: t.at, of: t.steps.length, text: t.text, keys: t.keys, good: t.cheering, done: t.done },
    was = get().lesson
  if (t.done) save('nc:lesson', 1)
  if (JSON.stringify(was) !== JSON.stringify(now)) set({ lesson: now })
}
/** 上完或者跳过，接着去上车。 */
export function leaveLesson() {
  save('nc:lesson', 1)
  startRun(after)
}
/** 打开页面后的第一把从匝道起步，之后都接着往前开，不再从零加速。 */
let ramped = false
export function choose(o: Offer | null) {
  const { phase } = get()
  // 还没到站：先记下，过站时自动生效。
  if (phase === 'run' && o && get().offers.includes(o)) {
    set({ choice: o, aiming: null })
    live.preview = o
    return
  }
  if (phase !== 'pick' && phase !== 'station') return
  enterDay(o)
}
function enterDay(o: Offer | null) {
  const { phase, seated, day } = get()
  const next = o ? seat(seated, o) : seated,
    d = phase === 'pick' ? 0 : day + 1
  live.seated = next
  live.preview = null
  if (phase === 'pick') live.still?.()
  // 选人背景也在跑模拟，今日之路从干净的起点发车。
  const daily = get().road === 'daily'
  if (daily && phase === 'pick') live.sim = todayRoad()
  live.sim.rules = rulesOf(get().road)
  live.sim.ease = get().ease
  live.sim.tyre = trying()
  live.sim.brain = brained() ? netBrain(get().brain!) : ownBrain()
  live.sim.setPassengers(next)
  if (phase === 'pick') {
    live.sim.fresh()
    log = newLog()
  }
  live.sim.gearbox = get().gearbox
  live.sim.autoGas = get().autoGas
  live.sim.startDay(d, d === 0 && (daily || !ramped) ? true : 'roll')
  ramped = true
  if (phase === 'pick') letGo()
  set({
    sky: live.sim.weather,
    phase: 'run',
    seated: next,
    day: d,
    offers: [],
    choice: null,
    aiming: null,
    paused: false,
  })
  snapshot()
}
function finish(reason: Result['reason']) {
  const s = live.sim,
    raw = Math.round(s.score),
    kept = takeHome(s.score, reason, s.rate),
    days = completed(s.day, reason)
  const { road, career: c } = get()
  const run: RunRecord = {
    v: 1,
    id: globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + dice(),
    at: Date.now(),
    seed: s.seed,
    road,
    dayKey: runDay,
    vehicle: s.vehicle,
    gearbox: s.gearbox,
    level: playing(),
    rule: RULE,
    weather: s.weatherPick,
    reason,
    score: kept,
    raw,
    stretches: days,
    km: Math.max(0, log.meters / 1000),
    seconds: log.seconds,
    topSpeed: log.topSpeed,
    near: s.near,
    threads: log.threads,
    smashed: s.smashed,
    beaten: s.beaten,
    escapes: log.escapes,
    drifts: log.drifts,
    combo: s.bestCombo,
    hits: log.hits,
    clean: log.clean,
    sunrise: s.sawSunrise,
    passengers: get().seated.map((p) => p.member.id),
    best: log.top,
  }
  const { runs, add, medals: before } = useRecords.getState(),
    // 和上一把比，也只比同一难度的
    same = runs.find((r) => levelOf(r) === playing() && ruleOf(r) === RULE),
    last = same?.score ?? null,
    previous = bestAt(playing(), runs)
  const { rank, record, improvements } = placement(run, runs, previous, c.far),
    trial = s.tyre || s.rules.free || (!!s.brain && !s.brain.own) // 试车版、无限氮气和自己换了脑子的对手不进里程册，也不算成就
  if (!trial) add(run)
  const { saved, medals: after } = useRecords.getState(),
    best = trial ? previous : Math.max(previous, kept)
  if (reason === 'crash' || reason === 'storm')
    save('nc:wreck', {
      day: s.day,
      at: s.progress,
      x: s.x,
      name: '上一把的你',
      words: reason === 'storm' ? '沙暴比我快' : '就差一点点',
    })
  set({
    phase: 'over',
    offers: [],
    choice: null,
    aiming: null,
    result: {
      trial,
      rank,
      improvements: trial ? [] : improvements,
      medals: promoted(before, after),
      saved,
      kept,
      raw,
      hands: s.rate / s.rules.rate,
      parts: SOURCES.map((k) => ({ from: SOURCE_NAME[k], points: Math.round(s.ledger[k]) }))
        .filter((p) => p.points > 0)
        .sort((a, b) => b.points - a.points),
      reason,
      days,
      near: s.near,
      smashed: s.smashed,
      combo: s.bestCombo,
      best,
      record: record && !trial,
      top: log.top,
      sawSunrise: s.sawSunrise,
      where: `第 ${s.day + 1} 段 ${clockText(s.clock)} 的${THEMES[s.themeHere].name}`,
      level: run.level!,
      ahead: last === null ? null : kept - last,
      beaten: s.beaten,
    },
  })
}
export function leaveWords(words: string) {
  const w = mine()
  if (w && words.trim()) save('nc:wreck', { ...w, words: words.trim().slice(0, 24) })
}
/** 收费站选人：先选中，读条走完再定。换一个重新读，读条时再按一次同一个马上定。 */
let aimed = 0
const settle = (o: Offer | 'exit') => (o === 'exit' ? exitHighway() : choose(o))
export function aim(o: Offer | 'exit') {
  const { phase, offers, choice, aiming, paused } = get()
  if (paused || !offers.length || (phase !== 'station' && phase !== 'run')) return
  if (aiming === o) return settle(o)
  if (choice === o) return
  aimed = 0
  live.preview = o === 'exit' ? null : o
  set({ choice: null, aiming: o })
  snapshot()
}
export const exitHighway = () => {
  if (get().phase === 'station') {
    finish('exit')
  } else if (get().phase === 'run' && get().offers.length) set({ choice: 'exit', aiming: null })
}
export const togglePause = () => {
  if (get().phase === 'run' || get().phase === 'station') {
    live.input.boost = false
    set({ paused: !get().paused })
  }
}
export const showWall = () => {
  live.still?.()
  live.wall = { day: 0, shot: 0 }
  set({ phase: 'wall' })
}
export const toMenu = () => {
  if (teacher) save('nc:lesson', 1)
  teacher = null
  live.still?.()
  // 从大屏回来路没变，接着开
  if (get().phase !== 'wall') {
    live.sim = newRoad()
    scenic()
    live.show = 5.6
  }
  live.seated = []
  live.preview = null
  set({
    road: 'free',
    lesson: null,
    phase: 'menu',
    hud: HUD0,
    paused: false,
    result: null,
    offers: [],
    choice: null,
    aiming: null,
  })
  if (waiting) adopt(waiting)
}
/** 这一把按哪档算。 */
export const playing = (): Difficulty => (get().road === 'daily' ? 'normal' : get().level)
const rulesOf = (road: Road) =>
  road === 'romp' ? ROMP : DIFFICULTY[road === 'daily' ? 'normal' : get().level]
export const setLevel = (level: Difficulty) => {
  save('nc:level', level)
  set({ level })
}
/** 手机默认开，键盘默认关。 */
export const setAutoGas = (autoGas: boolean) => {
  save('nc:autogas', autoGas)
  live.sim.autoGas = autoGas
  set({ autoGas })
  letGo()
}
/** 这一把是不是试车版；今日之路不参加，所有人手感一样。 */
export const trying = () => get().tyre && get().road === 'free'
export const setTyre = (tyre: boolean) => {
  save('nc:tyre', tyre)
  live.sim.tyre = tyre
  set({ tyre })
}
/** 换了脑子的对手只在自由行驶、对手会撞人的难度里用。 */
const brained = () => get().road === 'free' && !!get().brain && !DIFFICULTY[get().level].tame
/** 地狱自带一份练好的脑子，别的难度用 rival.ts 里写好的。 */
const ownBrain = (): Brain | null =>
  get().road === 'free' && get().level === 'hell' ? { ...netBrain(hellBrain as BrainFile), own: true } : null
/** 装一份练好的脑子，下一把生效；文件不对就返回哪里不对。 */
export function installBrain(text: string): string | null {
  let f: BrainFile
  try {
    f = JSON.parse(text) as BrainFile
  } catch {
    return '不是 json 文件'
  }
  const wrong = checkBrain(f)
  if (wrong) return wrong
  save('nc:brain', f)
  set({ brain: f })
  return null
}
export const removeBrain = () => {
  save('nc:brain', null)
  set({ brain: null })
}
export const setEase = (ease: boolean) => {
  save('nc:ease', ease)
  live.sim.ease = ease
  set({ ease })
}
export const setVehicle = (vehicle: VehicleType) => {
  save('nc:vehicle', vehicle)
  live.sim.vehicle = vehicle
  set({ vehicle })
}

/** 自动挡和手动挡随时可换，开着车也行。 */
export const GEARBOX: { id: Gearbox; name: string; how: string }[] = [
  { id: 'auto', name: '自动挡', how: '油门一路加到最高挡；刹停后继续按住就倒车。得分 ×1' },
  { id: 'semi', name: '手自一体', how: '自己升降挡，不用踩离合；转速到绿区再升有奖励。得分 ×1.2' },
  { id: 'manual', name: '手动挡', how: '踩住离合再升降挡；空挡和倒挡也要自己挂。得分 ×1.5' },
]
export const setGearbox = (gearbox: Gearbox) => {
  save('nc:gearbox', gearbox)
  live.sim.gearbox = gearbox
  set({ gearbox })
}
/** 首页点哪种天气，背景里立刻就是哪种。 */
export const setWeather = (weather: WeatherPick) => {
  save('nc:weather', weather)
  const s = live.sim
  if (get().road === 'daily') {
    set({ weather })
    return
  }
  s.weatherPick = weather
  turnTo(s, forecast(s, s.day)[0], true)
  set({ weather, sky: s.weather })
}
export const nextView = () => {
  const view = VIEWS[(VIEWS.indexOf(get().view) + 1) % VIEWS.length]!
  save('nc:view', view)
  set({ view })
  popup({ text: VIEW_NAME[view], tone: 'friend', side: 0 })
}
export const toggleMute = () => {
  const muted = !get().muted
  save('nc:muted', muted)
  set({ muted })
}
/** 试玩用：假装某个朋友刚发了一次请求。 */
export function simulateRequest(m: Member) {
  if (get().road !== 'daily' && get().phase === 'run' && !get().paused) {
    live.sim.liveRequest(m)
    popup({ text: `${m.name} 刚发了请求，正在追上来`, tone: 'friend', side: 0, color: m.color })
  }
}

/** 堵路要等亮了刹车灯才算动手；贴边不撞你，不报警。 */
function moveOf({ move: m }: Rival) {
  if (!m || m.kind === 'wall') return null
  if (m.team) return m.kind === 'side' ? 'both' : 'box'
  if (m.kind === 'block') return m.wind <= CFG.rival.lamp ? 'front' : null
  return m.kind === 'rear' ? 'back' : m.dir > 0 ? 'left' : 'right'
}

function snapshot() {
  const s = live.sim,
    foe = s.vehicles
      .filter((v) => v.rival && v.rival.state !== 'done' && !v.fly)
      .sort((a, b) => Math.abs(a.s - s.s) - Math.abs(b.s - s.s))[0],
    r = foe?.rival
  set({
    hud: {
      score: Math.round(s.score),
      combo: s.combo,
      comboLeft: s.comboLeft,
      comboSpan: s.comboSpan,
      nitro: s.nitro,
      boosting: s.boosting,
      armor: s.armor,
      armorMax: s.armorMax,
      storm: s.storm,
      progress: s.progress,
      clock: s.clock,
      hour: s.hour,
      night: s.isNight,
      stake: s.stake,
      speed: Math.abs(s.v) * 3.6,
      cans: s.cansRemaining,
      tier: s.tier,
      heat: s.heat,
      pot: Math.round(s.potValue),
      quest: s.quest && { ...s.quest },
      turn: s.nextTurn,
      drifting: s.drift !== 0,
      power: s.power,
      charge: s.charge,
      launchReady: s.launchReady,
      handbrake: s.handbrake,
      gear: s.gear,
      rpm: s.rpm,
      sand: sandNear(s),
      engulf: s.engulf,
      gate: s.dayStart + s.dayLength - s.s,
      aim: Math.min(1, aimed / CFG.scene.read),
      duel:
        foe && r
          ? {
              name: r.name,
              color: r.color,
              tag: tagOf(r),
              hp: r.hp,
              hpMax: r.hpMax,
              nitro: r.nitro,
              boosting: r.boosting,
              ahead: r.ahead,
              move: moveOf(r),
              lead: s.s - foe.s,
              left: r.state === 'race' ? Math.max(0, r.finish - s.s) : 0,
              racing: r.state === 'race',
            }
          : null,
    },
  })
}
/** 顿帧：只会加长，不会被更弱的事件打断。 */
function freeze(sec: number, to: number) {
  if (sec > live.slow) {
    live.slow = sec
    live.slowTo = to
  }
}
const WORTH: Partial<Record<GameEvent['type'], string>> = {
  sunrise: '看见日出',
  near: '擦身而过',
  smash: '撞飞一辆',
  thread: '穿针',
  drift: '一次漂移',
  bank: '连击入账',
  quest: '完成乘客的心愿',
  rival: '赢下对手',
  escape: '冲出沙暴',
  clash: '撞赢对手',
}
function react(e: GameEvent) {
  for (const f of live.listeners) f(e)
  if ('points' in e && WORTH[e.type] && e.points > (log.top?.points ?? 0))
    log.top = {
      text:
        e.type === 'bank'
          ? `${e.combo} 连击入账`
          : (e.type === 'near' || e.type === 'smash') && e.gold
            ? '金色出租车'
            : e.type === 'rival' && e.stage === 'ko'
              ? `把 ${e.name} 撞下去`
              : WORTH[e.type]!,
      points: e.points,
    }
  switch (e.type) {
    case 'sunrise': {
      const id = ++popupId
      set({ sunrise: { id, points: e.points } })
      setTimeout(() => {
        if (get().sunrise?.id === id) set({ sunrise: null })
      }, 2400)
      break
    }
    case 'golden':
      popup({ text: '金色时刻，得分 ×1.3', tone: 'gold', side: 0 })
      break
    case 'near':
      popup({
        text: `${e.gold ? '出租车 ' : e.close ? '贴脸 ' : ''}+${e.points}`,
        tone: e.gold ? 'gold' : 'near',
        side: e.side,
      })
      live.shake = Math.max(live.shake, e.close ? 0.16 : 0.07)
      if (e.gold) freeze(0.12, 0.35)
      else if (e.close) freeze(0.06, 0.6)
      break
    case 'smash':
      popup({ text: `${e.gold ? '金车！' : '撞飞'} +${e.points}`, tone: e.gold ? 'gold' : 'smash', side: 0 })
      freeze(e.gold ? 0.2 : 0.075, e.gold ? 0.15 : 0.2)
      live.shake = e.gold ? 0.8 : 0.55
      break
    case 'thread':
      log.threads++
      popup({ text: `穿针 +${e.points}`, tone: 'thread', side: 0 })
      freeze(0.13, 0.35)
      break
    case 'tier': {
      const id = ++popupId
      set({ banner: { id, tier: e.tier }, mark: null })
      setTimeout(() => {
        if (get().banner?.id === id) set({ banner: null })
      }, 1100)
      live.shake = Math.max(live.shake, 0.2 + Math.max(0, e.tier - 4) * 0.08)
      if (e.tier >= 6) freeze(0.16, 0.35) // 超神以上才顿一下
      break
    }
    case 'mark': {
      if (e.combo % 10) break // 逢五只有数字自己弹一下
      const id = ++popupId
      set({ mark: { id, combo: e.combo } })
      setTimeout(() => {
        if (get().mark?.id === id) set({ mark: null })
      }, 800)
      live.shake = Math.max(live.shake, Math.min(0.24, 0.06 + e.combo * 0.002))
      break
    }
    case 'bank':
      popup({ text: `${e.combo} 连入账 +${e.points.toLocaleString('en-US')}`, tone: 'bank', side: 0 })
      break
    case 'quest':
      popup({
        text: `${e.from.name}：漂亮！+${e.points.toLocaleString('en-US')}`,
        tone: 'bank',
        side: 0,
        color: e.from.color,
      })
      live.shake = Math.max(live.shake, 0.25)
      break
    case 'rival':
      if (e.stage === 'coming')
        popup({
          text: `${e.name} ${e.ahead ? '在前面等你' : '追上来了'}，${e.tag}`,
          tone: 'friend',
          side: 0,
          color: e.color,
        })
      else if (e.stage === 'race') popup({ text: '比谁先到前面！', tone: 'bank', side: 0, color: e.color })
      else if (e.stage === 'gone')
        popup({ text: `${e.name} 没追上你`, tone: 'friend', side: 0, color: e.color })
      else if (e.stage === 'lose') popup({ text: `${e.name} 赢了这局`, tone: 'bad', side: 0 })
      else {
        popup({
          text: `${e.stage === 'ko' ? '撞飞' : '赢了'} ${e.name} +${e.points.toLocaleString('en-US')}`,
          tone: 'gold',
          side: 0,
        })
        freeze(0.16, 0.3)
        live.shake = Math.max(live.shake, 0.4)
      }
      break
    case 'windup':
      popup({
        text: { side: '他要别你！', rear: '后面冲过来了！', brake: '他要急刹，快让开！' }[e.what],
        tone: 'bad',
        side: e.side,
      })
      break
    case 'crowd':
      popup({
        text: e.what === 'block' ? '他堵在你前面了' : '他贴着你，不让你变道',
        tone: 'bad',
        side: e.side,
      })
      break
    case 'box':
      popup({ text: '一前一后夹过来了，快变道！', tone: 'bad', side: 0 })
      break
    case 'pincer':
      popup({ text: '两个人夹过来了，急刹！', tone: 'bad', side: 0 })
      break
    case 'sandwich':
      popup({ text: `他俩撞一起了 +${e.points.toLocaleString('en-US')}`, tone: 'gold', side: 0 })
      live.shake = Math.max(live.shake, 0.4)
      freeze(0.18, 0.3)
      break
    case 'tail':
      popup({ text: '车尾甩出去了，松油门', tone: 'bad', side: e.side })
      break
    case 'clash':
      popup({
        text:
          e.won > 0
            ? `你更快 +${e.points.toLocaleString('en-US')}${e.left ? `，他还剩 ${e.left} 格` : ''}`
            : e.won < 0
              ? e.braked
                ? '他急刹，你追尾了'
                : '他更快，被撞了'
              : '差不多快，弹开了',
        tone: e.won > 0 ? 'smash' : e.won < 0 ? 'bad' : 'near',
        side: 0,
      })
      live.shake = Math.max(live.shake, e.won ? 0.7 : 0.35)
      if (e.won > 0) freeze(0.1, 0.25)
      break
    case 'swallow':
      popup({ text: '被沙暴吞了！踩死油门冲出去', tone: 'bad', side: 0 })
      live.shake = Math.max(live.shake, 0.8)
      break
    case 'escape':
      log.escapes++
      popup({ text: `冲出来了 +${e.points.toLocaleString('en-US')}`, tone: 'gold', side: 0 })
      freeze(0.14, 0.35)
      break
    case 'launch':
      popup({ text: '弹射', tone: 'thread', side: 0 })
      break
    case 'shift':
      if (e.perfect) popup({ text: '完美换挡', tone: 'thread', side: 0 })
      break
    case 'drift':
      log.drifts++
      popup({
        text: `${e.exit ? '漂亮出弯' : '漂移'} +${e.points.toLocaleString('en-US')}`,
        tone: e.exit ? 'bank' : 'thread',
        side: 0,
      })
      if (e.exit) live.shake = Math.max(live.shake, 0.25)
      break
    case 'scrape':
      popup({
        text:
          live.sim.time - live.sim.cutAt < 0.1
            ? '蹭护栏，氮气断了。急弯别喷，漂过去'
            : '蹭护栏了，弯前收一点或者漂过去',
        tone: 'bad',
        side: 0,
      })
      live.shake = Math.max(live.shake, 0.6)
      break
    case 'grind':
      popup({ text: e.why === 'clutch' ? '没踩离合！' : '先停稳再换', tone: 'bad', side: 0 })
      live.shake = Math.max(live.shake, 0.3)
      break
    case 'merge':
      popup({ text: '汇入主路', tone: 'friend', side: 0 })
      break
    case 'lost':
      popup({ text: `丢了 ${e.points.toLocaleString('en-US')} 奖金`, tone: 'bad', side: 0 })
      break
    case 'hit':
      log.hits++
      log.dirty = true
      if (e.why !== 'rival') popup({ text: HIT_WHY(e), tone: 'bad', side: 0 }) // 输给对手的，对撞那条已经说了
      freeze(0.14, 0.2)
      live.shake = 1
      live.flash = 1
      break
    case 'empty':
      popup({ text: '氮气用完了', tone: 'bad', side: 0 })
      break
    case 'dry':
      popup({ text: '氮气不够，先攒一点', tone: 'near', side: 0 })
      break
    case 'saved':
      popup({ text: '细水长流：连击保住了', tone: 'friend', side: 0 })
      break
    case 'delivery':
      live.delivery = { color: e.from.color, t: 0, x: live.sim.cans.at(-1)?.x ?? 0 }
      if (e.live)
        popup({ text: `${e.from.name} 亲自给你送氮气来了`, tone: 'friend', side: 0, color: e.from.color })
      break
    case 'can':
      live.flame = e.from.color
      popup({ text: `接住了 ${e.from.name} 的氮气`, tone: 'friend', side: 0, color: e.from.color })
      break
    case 'weather':
      set({ sky: e.to })
      popup({ text: `${weatherName(e.to, live.sim.clock)}：${WEATHER[e.to].tip}`, tone: 'friend', side: 0 })
      break
    case 'repair':
      popup({
        text: e.why === 'ko' ? '撞下对手，车况 +1' : '老司机：修好一格车况',
        tone: 'friend',
        side: 0,
      })
      break
    case 'wreck':
      popup({ text: `${e.name}的残骸：“${e.words}” +${e.points}`, tone: 'friend', side: 0 })
      break
    case 'dayEnd':
      log.streak = log.dirty ? 0 : log.streak + 1
      log.clean = Math.max(log.clean, log.streak)
      log.dirty = false
      if (live.sim.day >= CFG.day.count - 1) finish('clear')
      else {
        ask()
        const { choice, offers, seated } = get()
        snapshot()
        if (choice === 'exit') finish('exit')
        // 提前选好、或者都满级了没得选：直接冲过去，不停不切镜头。
        else if (choice) {
          popup({
            text: `${choice.passenger.member.name} 上车`,
            tone: 'bank',
            side: 0,
            color: choice.passenger.member.color,
          })
          enterDay(choice)
        } else if (!offers.length && seated.length) enterDay(null)
        else {
          if (live.sim.rules.stop === 'live') live.sim.waiting = true
          else live.sim.rest()
          set({ phase: 'station' })
        }
      }
      break
    case 'dead':
      finish(e.reason)
      break
    default:
      break
  }
}
/** 递上选人的卡片，每站一次。困难起进站前就递，别的到站才递，路上不打扰。 */
function ask() {
  const s = live.sim
  if (log.asked === s.day || s.day >= CFG.day.count - 1) return
  log.asked = s.day
  set({
    choice: null,
    aiming: null,
    offers: makeOffers(get().road === 'daily' ? fixedRoster : roster, get().seated, pickRng),
  })
}
/** 每帧推进一次。撞击时短暂放慢，让人看清发生了什么。 */
export function advance(raw: number) {
  const dt = Math.min(raw, 0.05),
    { aiming } = get()
  if (aiming && !get().paused && (aimed += dt) >= CFG.scene.read) settle(aiming)
  const { phase, paused } = get()
  live.shake *= Math.exp(-dt * 6)
  live.flash *= Math.exp(-dt * 4)
  if (live.delivery && (live.delivery.t += dt) > 2.2) live.delivery = null
  const halt = phase === 'station' && live.sim.rules.stop === 'halt'
  live.flow = halt ? 0 : teacher ? teacher.flow(live.input) : 1
  // 过站选人时照样是你在开，简单和普通这段路不会出事，见 sim.rest。
  if ((phase === 'run' || phase === 'station') && !paused) {
    let left = dt * (live.slow > 0 ? live.slowTo : 1) * live.flow
    live.slow -= dt * live.flow
    while (left > 1e-5 && get().phase === phase) {
      const h = Math.min(left, 1 / 90)
      const s = live.sim
      const before = s.s
      const speed = Math.abs(s.v) * 3.6
      s.step(h, live.input)
      if (!teacher) watch(s, live.input)
      if (!s.closed) {
        log.meters += s.s - before
        log.seconds += h
        log.topSpeed = Math.max(log.topSpeed, speed, Math.abs(s.v) * 3.6)
      }
      left -= h
      const events = live.sim.drain()
      for (const e of events) {
        if (!teacher) jot(s, e)
        react(e)
      }
      if (teacher) {
        teacher.after(h, events)
        left *= teacher.flow(live.input) > 0 ? 1 : 0 // 刚好开到该按键的地方，马上停
      }
    }
    const s = live.sim,
      gate = s.dayStart + s.dayLength - s.s
    if (get().phase === 'run' && s.rules.stop === 'live' && gate < CFG.scene.choose) ask()
    teach()
    hudAt += dt
    if (hudAt > 0.05) {
      hudAt = 0
      snapshot()
    }
  } else if (paused) return
  // 结算时世界不定格：撞毁的滑停，下高速的慢慢开走。
  else if (phase === 'over') live.sim.glide(dt, live.sim.dead ? 0 : 24, live.sim.dead ? 13 : 7)
  else if (phase === 'menu' || phase === 'pick' || phase === 'wall') cruise(dt)
}
/** 首页背景：车自己沿着空车道慢慢开，不会撞。 */
function cruise(dt: number) {
  const s = live.sim
  s.storm = 180
  s.armor = s.armorMax
  s.invulnerable = 0
  s.vehicles = s.vehicles.filter((v) => v.lane !== 1 && v.toLane !== 1)
  s.gearbox = 'auto'
  const wall = get().phase === 'wall',
    // 日出日落放慢，黑夜快些过去
    slow = Math.min(Math.abs(live.show - 6.3), Math.abs(live.show - 17.8)) < 1.3,
    dark = live.show < 4.5 || live.show > 20
  live.show += dt * (slow ? 0.05 : dark ? 0.32 : 0.14) * (wall ? 1.5 : 1)
  if (live.show >= 24) {
    live.show -= 24
    live.wall.day = (live.wall.day + 1) % 7
  }
  s.v = wall ? 46 : CFG.speed.idle
  s.step(dt, { steer: Math.max(-1, Math.min(1, -1.8 - s.x)), throttle: 0, boost: false }, true)
  if (s.drain().some((e) => e.type === 'dayEnd')) s.startDay((attractDay = (attractDay + 1) % 7), 'roll')
  if (get().phase === 'menu' && s.isNight !== get().hud.night) snapshot()
}
