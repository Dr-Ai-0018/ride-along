import { CFG, ROAD_HALF, laneX } from './config'
import { clamp } from './rng'
import type { Sim } from './sim'
import { SIZE, type Vehicle } from './types'

// 给对手换一个练出来的脑子：咬上你以后，每 0.1 秒看一眼路，决定占哪个位置、出哪招、喷不喷氮气。
// 它只管“什么时候干什么”。车速、氮气、作势多久、两招隔多久、撞车算谁赢，都还是 rival.ts 和 contact.ts 说了算。

/** 能做的事。后四招要占好位置才打得出去，没占好就先往那边去。 */
export const ACTS = [
  'run',
  'left',
  'right',
  'front',
  'back',
  'evade',
  'side',
  'rear',
  'block',
  'wall',
  'team',
] as const
export type Act = (typeof ACTS)[number]
/** 一个对手的脑子在想什么；calm 是你多久没喷氮气了。 */
export interface Mind {
  act: Act
  gas: boolean
  at: number
  calm: number
}
export interface Brain {
  /** 隔几秒想一次。 */ every: number
  /** 写在复盘和反馈里，好分清是哪一份。 */ name?: string
  /** 游戏自带的，照常记成绩；自己装的不记。 */ own?: boolean
  choose(sim: Sim, o: Vehicle): [act: number, gas: number]
}

/** 看得见的东西，顺序不能动，动了旧脑子就得重练。都压在 -1 到 1 左右。看不见你还剩多少氮气。 */
export const SEES = [
  ...['lead', 'dx', 'dv', 'v', 'nitro', 'boosting', 'stun', 'cool', 'hp', 'x', 'engine', 'corner'],
  ...['rest', 'canSide', 'canRear', 'canBlock', 'canWall'],
  ...['moving', 'wind', 'go'],
  ...['yourX', 'yourV', 'yourVx', 'yourBoost', 'yourCalm', 'yourSafe', 'yourArmor', 'yourDrift'],
  ...['finish', 'bendNow', 'bendAway', 'bendDir', 'bendSharp', 'tunnel', 'storm'],
  ...Array.from({ length: CFG.lanes }, (_, l) => [`gap${l}`, `truck${l}`]).flat(),
  ...['yourGap', 'yourGapLeft', 'yourGapRight'],
  ...['mate', 'mateLead', 'mateDx', 'mateMoving', 'mateStun', 'teamed'],
]

const FAR = 90
/** x 这条线上，从 s 往前最近的一辆车有多远；没有就是 FAR。 */
function ahead(sim: Sim, me: Vehicle | null, x: number, s: number) {
  let d = FAR,
    truck = 0
  for (const q of sim.vehicles) {
    if (q === me || q.fly || q.rival || q.s < s - 7 || Math.abs(q.x - x) > SIZE[q.kind].w + 1.15) continue
    const g = Math.max(0, q.s - s - SIZE[q.kind].l - SIZE.car.l)
    if (g < d) {
      d = g
      truck = q.kind === 'truck' ? 1 : 0
    }
  }
  return [d / FAR, truck] as const
}

/** 这一招现在能不能打出去：站位对不对。 */
export function placed(sim: Sim, o: Vehicle, plan: 'side' | 'rear' | 'block' | 'wall') {
  const lead = o.s - sim.s,
    wide = Math.abs(sim.x - o.x),
    near = Math.abs(lead) < 3.4 && wide > 2.1 && wide < 5.6
  if (plan === 'side') return near
  if (plan === 'wall') return near && stuck(sim, 25, 110)
  if (plan === 'rear') return lead < -7 && lead > -24 && wide < 2.2 && o.rival!.nitro > 40
  return lead > 8 && lead < 26 && wide < 1.8 && !stuck(sim, 4, lead + 30)
}
/** 你这条道上，前面 near 到 far 米有没有车。 */
const stuck = (sim: Sim, near: number, far: number) =>
  sim.vehicles.some(
    (q) => !q.rival && !q.fly && q.s > sim.s + near && q.s < sim.s + far && Math.abs(q.x - sim.x) < 2,
  )
/** 这会儿许不许动手：刚挨过撞、隧道里、上一招刚完、别人正在动手，都不许。 */
export const allowed = (sim: Sim, o: Vehicle) =>
  sim.invulnerable <= 0 &&
  !sim.inTunnel &&
  sim.time >= sim.lullAt &&
  !sim.vehicles.some((q) => q !== o && !q.fly && q.rival?.move)

export function look(sim: Sim, o: Vehicle, out: Float32Array = new Float32Array(SEES.length), at = 0) {
  const r = o.rival!,
    m = r.move,
    may = allowed(sim, o) && r.stun <= 0 && !m,
    turn = sim.nextTurn,
    mate = sim.vehicles.find((q) => q !== o && !q.fly && q.rival && q.rival.state === 'race'),
    mine = ahead(sim, o, sim.x, sim.s),
    row = [
      (o.s - sim.s) / 50,
      (o.x - sim.x) / 5,
      (o.v - sim.v) / 30,
      o.v / 100,
      r.nitro / 100,
      +r.boosting,
      r.stun,
      r.cool,
      r.hp / 6,
      o.x / ROAD_HALF,
      (r.engine - 60) / 25,
      r.corner,
      clamp(sim.lullAt - sim.time, 0, 3) / 3,
      ...(['side', 'rear', 'block', 'wall'] as const).map((p) => +(may && placed(sim, o, p))),
      +!!m,
      m ? Math.max(0, m.wind) : 0,
      m && m.wind <= 0 ? m.go : 0,
      sim.x / ROAD_HALF,
      sim.v / 100,
      sim.vx / 10,
      +sim.boosting,
      Math.min(3, r.mind?.calm ?? 3) / 3,
      +(sim.invulnerable > 0),
      sim.armor / 6,
      +!!sim.drift,
      (r.finish - o.s) / 1000,
      sim.turnAt(o.s + 20) * 200,
      turn ? 1 - turn.away / 190 : 0,
      turn ? turn.dir : 0,
      +!!turn?.sharp,
      +sim.inTunnel,
      sim.storm / 190,
      ...Array.from({ length: CFG.lanes }, (_, l) => ahead(sim, o, laneX(l), o.s)).flat(),
      mine[0],
      sim.x - CFG.laneW < -ROAD_HALF ? 0 : ahead(sim, o, sim.x - CFG.laneW, sim.s)[0],
      sim.x + CFG.laneW > ROAD_HALF ? 0 : ahead(sim, o, sim.x + CFG.laneW, sim.s)[0],
      +!!mate,
      mate ? (mate.s - sim.s) / 50 : 0,
      mate ? (mate.x - sim.x) / 5 : 0,
      +!!mate?.rival!.move,
      mate ? mate.rival!.stun : 0,
      +!!sim.team,
    ]
  for (let i = 0; i < SEES.length; i++) out[at + i] = clamp(row[i]!, -3, 3)
  return out
}

/** 练好的脑子存成这样一份 json：几层全连接，中间用 tanh，最后一层出 ACTS 个分数，再加 2 个（不喷、喷）。 */
export interface BrainFile {
  format: 'ride-brain'
  version: 1
  name?: string
  /** 0 是每次都挑分最高的；大一点会有变化，不容易被你背下来。 */ temperature?: number
  /** 每层的 w 按行排：先是第一个输出对每个输入的权重。 */ layers: {
    inputs: number
    outputs: number
    w: number[]
    b: number[]
  }[]
}
/** 文件对不对，不对就说清楚哪里不对。 */
export function checkBrain(f: unknown): string | null {
  const b = f as BrainFile
  if (b?.format !== 'ride-brain' || b.version !== 1) return '不是对手脑子的文件'
  if (!Array.isArray(b.layers) || !b.layers.length || b.layers.length > 8) return '层数不对'
  if (b.temperature !== undefined && !(b.temperature >= 0 && b.temperature <= 10)) return 'temperature 不对'
  let n = SEES.length
  for (const l of b.layers) {
    if (l?.inputs !== n) return `要 ${n} 个输入，文件里是 ${l?.inputs}`
    if (!(Number.isInteger(l.outputs) && l.outputs > 0 && l.outputs <= 1024)) return '有一层太大了'
    if (!Array.isArray(l.w) || l.w.length !== l.inputs * l.outputs) return '权重个数不对'
    if (!Array.isArray(l.b) || l.b.length !== l.outputs) return '偏置个数不对'
    if (![...l.w, ...l.b].every(Number.isFinite)) return '权重里有坏数'
    n = l.outputs
  }
  return n === ACTS.length + 2 ? null : `要 ${ACTS.length + 2} 个输出，文件里是 ${n}`
}
export function forward(f: BrainFile, x: Float32Array) {
  let v = x
  f.layers.forEach(({ inputs, outputs, w, b }, i) => {
    const y = new Float32Array(outputs)
    for (let o = 0; o < outputs; o++) {
      let sum = b[o]!
      for (let k = 0; k < inputs; k++) sum += w[o * inputs + k]! * v[k]!
      y[o] = i < f.layers.length - 1 ? Math.tanh(sum) : sum
    }
    v = y
  })
  return v
}
export function netBrain(f: BrainFile): Brain {
  const t = f.temperature ?? 0,
    pick = (q: Float32Array, luck: () => number) => {
      const top = Math.max(...q)
      if (!t) return q.indexOf(top)
      const e = Array.from(q, (z) => Math.exp((z - top) / t))
      let n = luck() * e.reduce((a, z) => a + z, 0)
      return Math.max(
        0,
        e.findIndex((z) => (n -= z) <= 0),
      )
    }
  return {
    every: 0.1,
    name: String(f.name ?? '').slice(0, 40) || '没起名',
    choose(sim, o) {
      const y = forward(f, look(sim, o))
      return [pick(y.slice(0, ACTS.length), sim.luck), pick(y.slice(ACTS.length), sim.luck)]
    },
  }
}
