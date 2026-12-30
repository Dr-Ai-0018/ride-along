import { CFG, type Gearbox, type VehicleType } from './config'
import { levelOf, type Difficulty } from './difficulty'
import type { WeatherPick } from './weather'

export type Road = 'free' | 'daily' | 'romp'
export interface RunRecord {
  v: 1
  id: string
  at: number
  seed: number
  road: Road
  dayKey: string
  vehicle: VehicleType
  gearbox: Gearbox
  /** 难度；分难度之前的老记录没有，算普通。 */
  level?: Difficulty
  /** 哪一版计分；没有就是旧版，和新版不能比。 */
  rule?: number
  weather: WeatherPick
  reason: 'exit' | 'clear' | 'crash' | 'storm'
  score: number
  raw: number
  stretches: number
  km: number
  seconds: number
  topSpeed: number
  near: number
  threads: number
  smashed: number
  beaten: number
  escapes: number
  drifts: number
  combo: number
  /** 撞了几次、最多连着几段没撞。第十六版才开始记，老记录没有。 */
  hits?: number
  clean?: number
  sunrise: boolean
  passengers: string[]
  best: { text: string; points: number } | null
}

export interface Career {
  runs: number
  km: number
  beaten: number
  escapes: number
  sunrises: number
  far: number
  last: number | null
}

/** 现在的计分版本。改了会影响得分的数值就加一。 */
export const RULE = 2
export const ruleOf = (r: Pick<RunRecord, 'rule'>) => r.rule ?? 1
export type Legacy = Career & { seconds: number; best: number }
export const dayKey = (date: Date) =>
  [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
export const dailySeed = (key: string) => Number(key.replaceAll('-', ''))

const finishFactor = {
  clear: 1.5,
  exit: 1,
  crash: CFG.stake.crashKeep,
  storm: CFG.stake.crashKeep,
}
/** 到手分 = 路上得分 × 结局 × 难度和操作，只在这里取整一次。 */
export const takeHome = (raw: number, reason: RunRecord['reason'], rate = 1) =>
  Math.round(raw * finishFactor[reason] * rate)
export const completed = (day: number, reason: RunRecord['reason']) =>
  day + Number(reason === 'exit' || reason === 'clear')

const metric = (name: string, unit: string, how: string, of: (r: RunRecord) => number, digits = 0) => ({
  name,
  unit,
  how,
  of,
  format: (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: digits }),
})

export const METRICS = {
  score: metric(
    '到手分',
    '分',
    `下高速拿全分，通关乘 ${finishFactor.clear}，撞毁或被沙暴吞没保留 ${finishFactor.crash * 100}%，再乘难度和操作的倍率。未入账的奖金不计。`,
    (r) => r.score,
  ),
  km: metric('开了多远', '公里', '驾驶时的净前进里程，倒车会扣回。', (r) => r.km, 3),
  stretches: metric('完整路段', '段', '每过一道终点计一段。', (r) => r.stretches),
  topSpeed: metric('最高时速', 'km/h', '驾驶中的最高车速。', (r) => r.topSpeed, 2),
  combo: metric('最高连击', '连', '一把里最高的连击数。', (r) => r.combo),
  beaten: metric('赢过对手', '人', '竞速获胜或击败对手的次数。', (r) => r.beaten),
  near: metric('擦身', '次', '贴着车超过去的次数，每辆车计一次。', (r) => r.near),
  threads: metric('穿针', '次', `${CFG.thread.window} 秒内左右两侧各擦身一次，计一次。`, (r) => r.threads),
  smashed: metric('撞飞', '辆', '撞飞的车辆数。', (r) => r.smashed),
  drifts: metric('漂移', '次', '漂移得分的次数。', (r) => r.drifts),
}
export type Metric = keyof typeof METRICS
export const metrics = Object.keys(METRICS) as Metric[]
export type Filters = Partial<Pick<RunRecord, 'road' | 'vehicle' | 'dayKey' | 'level' | 'rule'>>

// 同值按结算时间先后展示，名次并列且跳号（1、1、3），上限按条数。
export function board(runs: readonly RunRecord[], key: Metric, filter: Filters = {}, limit = 10) {
  const { of } = METRICS[key]
  let rank = 0
  return runs
    .filter(
      (r) =>
        (!filter.vehicle || filter.vehicle === r.vehicle) &&
        (!filter.rule || filter.rule === ruleOf(r)) &&
        (!filter.level || filter.level === levelOf(r)) &&
        (!filter.road || filter.road === r.road) &&
        (!filter.dayKey || filter.dayKey === r.dayKey),
    )
    .sort((a, b) => of(b) - of(a) || a.at - b.at)
    .slice(0, Math.max(0, limit))
    .map((run, i, list) => {
      if (!i || of(run) !== of(list[i - 1])) rank = i + 1
      return { rank, run, value: of(run) }
    })
}

export function placement(run: RunRecord, runs: readonly RunRecord[], previous: number, far: number) {
  // 只和同一难度的比，分数还要同一版计分
  const level = levelOf(run)
  runs = runs.filter((r) => levelOf(r) === level)
  const peers = runs.filter((r) => ruleOf(r) === ruleOf(run))
  const rank = board([...peers, run], 'score', {}, peers.length + 1).find((row) => row.run === run)!.rank
  const record = run.score > previous
  const improvements = metrics
    .filter((key) => {
      if (key === 'score') return record
      if (key === 'stretches') return run.stretches > far
      const { of } = METRICS[key]
      return runs.length > 0 && of(run) > Math.max(...runs.map(of))
    })
    .map((key) => METRICS[key].name)
  return { rank, record, improvements }
}

function averages(runs: readonly RunRecord[]) {
  const mean = (of: (r: RunRecord) => number) =>
    runs.length ? runs.reduce((sum, r) => sum + of(r), 0) / runs.length : null
  return {
    samples: runs.length,
    avgScore: mean(METRICS.score.of),
    avgKm: mean(METRICS.km.of),
    avgStretches: mean(METRICS.stretches.of),
    sunriseRate: mean((r) => Number(r.sunrise)),
  }
}

export function totals(runs: readonly RunRecord[], legacy: Partial<Legacy> = {}) {
  const reasons = { exit: 0, clear: 0, crash: 0, storm: 0 }
  const sum: Legacy = {
    runs: legacy.runs ?? 0,
    km: legacy.km ?? 0,
    seconds: legacy.seconds ?? 0,
    beaten: legacy.beaten ?? 0,
    escapes: legacy.escapes ?? 0,
    sunrises: legacy.sunrises ?? 0,
    best: legacy.best ?? 0,
    far: legacy.far ?? 0,
    last: legacy.last ?? null,
  }
  let latest = -1
  for (const r of runs) {
    sum.runs++
    sum.km += r.km
    sum.seconds += r.seconds
    sum.beaten += r.beaten
    sum.escapes += r.escapes
    sum.sunrises += Number(r.sunrise)
    if (levelOf(r) === 'normal' && ruleOf(r) === 1) sum.best = Math.max(sum.best, r.score) // 旧的最高分属于普通，别的难度另算
    sum.far = Math.max(sum.far, r.stretches)
    if (r.at >= latest) {
      latest = r.at
      sum.last = r.score
    }
    reasons[r.reason]++
  }
  return {
    ...sum,
    ...averages(runs),
    reasons,
    fuel: averages(runs.filter((r) => r.vehicle === 'fuel')),
    electric: averages(runs.filter((r) => r.vehicle === 'electric')),
  }
}

/** 某一难度的最高分，只算现在这版计分。 */
export const bestAt = (level: Difficulty, runs: readonly RunRecord[]) =>
  Math.max(0, ...runs.filter((r) => levelOf(r) === level && ruleOf(r) === RULE).map((r) => r.score))

export const trend = (runs: readonly RunRecord[], n: number) =>
  [...runs]
    .sort((a, b) => b.at - a.at)
    .slice(0, Math.max(0, n))
    .reverse()
    .map(METRICS.score.of)
