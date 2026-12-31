import { create } from 'zustand'
import type { Sim } from './game/sim'
import type { GameEvent } from './game/types'

// 复盘记录：像行车记录仪，隔一会儿记一次你和对手的位置、车速、氮气，还有发生了什么。
// 只留最近一把，只在这个页面里，关掉就没；点了上传才会发出去，也不记朋友的名字和用量。

const EVERY = 0.1,
  /** 周围的车不用那么密，隔几次记一回。 */ CARS = 3,
  /** 最多记二十分钟。 */ MOST = 12000

/** 一位对手的来龙去脉。 */
export interface Foe {
  name: string
  day: number
  ahead: boolean
  engine: number
  /** 从登场到分出胜负多少秒，其中贴着你（25 米内）多少秒。 */ seconds: number
  near: number
  /** 落后你最远多少米。 */ worst: number
  moves: string[]
  end: 'win' | 'lose' | 'ko' | 'gone' | null
}

const fresh = () => ({
  head: {} as Record<string, unknown>,
  me: [] as number[][],
  foes: [] as (number | string)[][],
  cars: [] as (number | string)[][],
  events: [] as Record<string, unknown>[],
  who: new Map<string, Foe>(),
  next: 0,
  count: 0,
})
let tape = fresh()
/** 上一次看到的招式，换了才算新的一招。 */
let seen = new WeakMap<object, true>()

const kept = () => {
  try {
    return localStorage.getItem('nc:tape') === '1'
  } catch {
    return false
  }
}
export const useTape = create<{ on: boolean }>(() => ({ on: typeof localStorage !== 'undefined' && kept() }))
export function setTape(on: boolean) {
  try {
    localStorage.setItem('nc:tape', on ? '1' : '0')
  } catch {
    // 存不下就只管这一次。
  }
  useTape.setState({ on })
}
/** 新开一把，换一卷。 */
export function rewind() {
  tape = fresh()
  seen = new WeakMap()
}
export const taped = () => tape.count > 0

const r1 = (n: number) => Math.round(n * 10) / 10,
  r2 = (n: number) => Math.round(n * 100) / 100

const MOVE = { side: '别车', rear: '顶车', block: '堵路', wall: '贴边' }

/** 每走一步看一眼，到点才记。 */
export function watch(sim: Sim, input: { steer: number; throttle: number; boost: boolean }) {
  if (!useTape.getState().on || tape.count >= MOST) return
  for (const o of sim.vehicles) {
    const m = o.rival?.move
    if (!m || seen.has(m)) continue
    seen.set(m, true)
    tape.who.get(o.rival!.name)?.moves.push(m.team ? (sim.team === 'box' ? '前后夹' : '包夹') : MOVE[m.kind])
  }
  if (sim.time < tape.next) return
  tape.next = sim.time + EVERY
  if (!tape.count)
    tape.head = {
      level: sim.rules.name,
      vehicle: sim.vehicle,
      gearbox: sim.gearbox,
      tyre: sim.tyre,
      brain: !!sim.brain,
      brainName: sim.brain?.name ?? null,
      ease: sim.ease,
      autoGas: sim.autoGas,
      weather: sim.weatherPick,
      seed: sim.seed,
    }
  const t = r1(sim.time)
  tape.me.push([
    t,
    sim.day,
    r1(sim.s),
    r2(sim.x),
    r1(sim.v),
    r1(sim.nitro),
    +sim.boosting,
    r2(input.steer),
    input.throttle,
    +input.boost,
    sim.armor,
    sim.combo,
    r1(sim.storm),
    Math.round(sim.score),
  ])
  for (const o of sim.vehicles) {
    const r = o.rival,
      lead = o.s - sim.s
    if (!r) {
      if (tape.count % CARS === 0 && !o.fly && lead > -30 && lead < 90)
        tape.cars.push([t, o.kind, r1(lead), r2(o.x), r1(o.v)])
      continue
    }
    if (o.fly || r.state === 'done') continue
    let f = tape.who.get(r.name)
    if (!f) {
      f = {
        name: r.name,
        day: sim.day,
        ahead: r.ahead,
        engine: r1(r.engine),
        seconds: 0,
        near: 0,
        worst: 0,
        moves: [],
        end: null,
      }
      tape.who.set(r.name, f)
    }
    f.seconds += EVERY
    if (Math.abs(lead) < 25) f.near += EVERY
    f.worst = Math.max(f.worst, -lead)
    tape.foes.push([
      t,
      r.name,
      r.state,
      r1(lead),
      r2(o.x),
      r1(o.v),
      r1(r.nitro),
      +r.boosting,
      r.hp,
      r.move?.kind ?? '',
      sim.team ?? '',
      r.drift,
    ])
  }
  tape.count++
}

/** 只挑数字和固定的词，带人的字段（谁请求的、谁写的留言）一律不记。 */
const SAFE = new Set([
  'type',
  'stage',
  'what',
  'why',
  'side',
  'won',
  'left',
  'braked',
  'points',
  'combo',
  'tier',
])
const SKIP = new Set(['honk', 'mark', 'shift', 'wreck'])
export function jot(sim: Sim, e: GameEvent) {
  // 到站和收车时连击才入账，那时已经不记走位了，单独留一份总分。
  if (useTape.getState().on && tape.count && (e.type === 'bank' || e.type === 'dayEnd'))
    tape.head = { ...tape.head, score: Math.round(sim.score) }
  if (!useTape.getState().on || SKIP.has(e.type) || tape.count >= MOST) return
  const row: Record<string, unknown> = { t: r1(sim.time) }
  for (const [k, v] of Object.entries(e)) if (SAFE.has(k)) row[k] = typeof v === 'number' ? r1(v) : v
  if (e.type === 'rival') {
    row.name = e.name
    const f = tape.who.get(e.name)
    if (f && e.stage !== 'coming' && e.stage !== 'race') f.end = e.stage
  }
  tape.events.push(row)
}

const END = { win: '赢了', lose: '输给他', ko: '撞下去了', gone: '没追上你' }
/** 反馈里附带的几行：每个对手怎么来的、跟了多久、出过什么招。 */
export const digest = () =>
  [...tape.who.values()].map(
    (f, i) =>
      `${i + 1}. 第 ${f.day + 1} 段，${f.ahead ? '前面等' : '后面追'}，${Math.round(f.seconds)} 秒里贴身 ${Math.round(f.near)} 秒，最远落后 ${Math.round(f.worst)} 米，${f.moves.length ? f.moves.join('、') : '没出手'}，${f.end ? END[f.end] : '没比完'}`,
  )

export const reel = (version: string) => ({
  version,
  ...tape.head,
  columns: {
    me: 't day s x v nitro boosting steer throttle boost armor combo storm score',
    foes: 't name state lead x v nitro boosting hp move team drift',
    cars: 't kind lead x v',
  },
  who: [...tape.who.values()].map((f) => ({
    ...f,
    seconds: r1(f.seconds),
    near: r1(f.near),
    worst: r1(f.worst),
  })),
  me: tape.me,
  foes: tape.foes,
  cars: tape.cars,
  events: tape.events,
})

export const squeeze = (data: unknown) =>
  new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))).blob()

/** 存成一个压缩过的文件；浏览器不会压缩就存原样的。 */
export async function exportTape(version: string) {
  const small = typeof CompressionStream !== 'undefined',
    blob = small
      ? await squeeze(reel(version))
      : new Blob([JSON.stringify(reel(version))], { type: 'application/json' }),
    end = small ? '.json.gz' : '.json'
  const a = document.createElement('a'),
    d = new Date(),
    two = (n: number) => String(n).padStart(2, '0')
  a.href = URL.createObjectURL(blob)
  a.download = `ride-along-${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${end}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
