import { create } from 'zustand'
import { CFG } from './game/config'
import { difficulties, isDifficulty } from './game/difficulty'
import { SEATS } from './game/passengers'
import { RULE, board, metrics, totals, type Legacy, type RunRecord } from './game/stats'
import { featIds, tally, type Medals } from './game/feats'
import { WEATHER } from './game/weather'

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const number = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= Number.MAX_SAFE_INTEGER
const count = (x: unknown): x is number => number(x) && Number.isInteger(x)
const label = (x: unknown): x is string => typeof x === 'string' && x.length <= 128 && !!x.trim()

export function validRun(r: unknown): r is RunRecord {
  if (
    !object(r) ||
    r.v !== 1 ||
    !label(r.id) ||
    !count(r.at) ||
    r.at > 8640000000000000 ||
    !count(r.seed) ||
    r.seed > 0xffffffff
  )
    return false
  if (typeof r.dayKey !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.dayKey)) return false
  const date = new Date(r.dayKey)
  if (!Number.isFinite(date.valueOf()) || !date.toISOString().startsWith(r.dayKey)) return false
  return (
    (r.road === 'daily' || r.road === 'free') &&
    (r.vehicle === 'fuel' || r.vehicle === 'electric') &&
    (r.gearbox === 'auto' || r.gearbox === 'manual' || r.gearbox === 'semi') &&
    (r.level === undefined || isDifficulty(r.level)) &&
    (r.rule === undefined || count(r.rule)) &&
    typeof r.weather === 'string' &&
    (r.weather === 'auto' || Object.hasOwn(WEATHER, r.weather)) &&
    (r.reason === 'exit' || r.reason === 'clear' || r.reason === 'storm' || r.reason === 'crash') &&
    count(r.stretches) &&
    r.stretches <= CFG.day.count &&
    [r.score, r.raw, r.near, r.threads, r.smashed, r.beaten, r.escapes, r.drifts, r.combo].every(count) &&
    [r.hits, r.clean].every((n) => n === undefined || count(n)) &&
    Number(r.clean ?? 0) <= r.stretches &&
    [r.km, r.seconds, r.topSpeed].every(number) &&
    typeof r.sunrise === 'boolean' &&
    Array.isArray(r.passengers) &&
    r.passengers.length <= SEATS &&
    r.passengers.every(label) &&
    new Set(r.passengers).size === r.passengers.length &&
    (r.best === null || (object(r.best) && label(r.best.text) && count(r.best.points)))
  )
}

function baseline(data: unknown, best: unknown = 0): Legacy {
  const c = object(data) ? data : {}
  return {
    runs: count(c.runs) ? c.runs : 0,
    km: number(c.km) ? c.km : 0,
    seconds: number(c.seconds) ? c.seconds : 0,
    beaten: count(c.beaten) ? c.beaten : 0,
    escapes: count(c.escapes) ? c.escapes : 0,
    sunrises: count(c.sunrises) ? c.sunrises : 0,
    far: count(c.far) ? c.far : 0,
    last: count(c.last) ? c.last : null,
    best: count(c.best) ? c.best : count(best) ? best : 0,
  }
}

export function trimRuns(input: readonly RunRecord[]) {
  const seen = new Set<string>()
  const sorted = input
    .filter((r) => {
      if (seen.has(r.id)) return false
      seen.add(r.id)
      return true
    })
    .sort((a, b) => b.at - a.at)
  if (sorted.length <= 300) return sorted
  const keep = new Set(
    difficulties.flatMap((level) =>
      metrics.flatMap((key) =>
        [RULE, 1].flatMap((rule) =>
          board(sorted, key, { level, rule }, key === 'score' ? 5 : 2).map((row) => row.run),
        ),
      ),
    ),
  )
  for (const key of metrics) for (const { run } of board(sorted, key)) if (keep.size < 300) keep.add(run)
  for (const r of sorted) {
    if (keep.size === 300) break
    keep.add(r)
  }
  return sorted.filter((r) => keep.has(r))
}

interface Book {
  runs: RunRecord[]
  legacy: Legacy
  medals: Partial<Medals>
}
const progress = (data: unknown): Partial<Medals> => {
  const o = object(data) ? data : {}
  return Object.fromEntries(featIds.filter((id) => number(o[id])).map((id) => [id, o[id]]))
}
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
function openBook(): Book {
  const stored = read('nc:runs')
  if (object(stored) && stored.v === 1 && Array.isArray(stored.runs)) {
    return {
      runs: trimRuns(stored.runs.filter(validRun)),
      legacy: baseline(stored.legacy),
      medals: progress(stored.medals),
    }
  }
  return {
    runs: Array.isArray(stored) ? trimRuns(stored.filter(validRun)) : [],
    legacy: baseline(read('nc:career'), read('nc:best')),
    medals: {},
  }
}

const encode = ({ runs, legacy, medals }: Book) => JSON.stringify({ v: 1, legacy, medals, runs })
function summary({ runs, legacy, medals }: Book) {
  const { best, km, beaten, escapes, sunrises, far, last, runs: count } = totals(runs, legacy)
  const career = { runs: count, km, beaten, escapes, sunrises, far, last }
  return { best, career, medals: tally(runs, { ...career, far: legacy.far }, medals) }
}
interface RecordsState extends Omit<Book, 'medals'>, ReturnType<typeof summary> {
  saved: boolean
  add: (run: RunRecord) => void
  clear: () => void
  exportJSON: () => string
  importJSON: (json: string) => number
}

export const useRecords = create<RecordsState>((set, get) => {
  const initial = openBook()
  function commit(book: Book) {
    const result = summary(book)
    book = { ...book, medals: result.medals }
    let saved = true
    try {
      localStorage.setItem('nc:runs', encode(book))
      localStorage.setItem('nc:career', JSON.stringify(result.career))
      localStorage.setItem('nc:best', JSON.stringify(result.best))
    } catch {
      saved = false
    }
    set({ ...book, ...result, saved })
  }
  function merge(incoming: RunRecord[], legacy = get().legacy, medals: Partial<Medals> = get().medals) {
    const current = get().runs
    // 先按裁剪前的全部明细算一次成就，被裁掉的也算数
    const all = [...current, ...incoming]
    const { medals: earned } = summary({ runs: all, legacy, medals })
    const runs = trimRuns(all)
    const retained = new Set(runs)
    const removed = current.filter((r) => !retained.has(r))
    commit({
      runs,
      legacy: removed.length ? { ...baseline(totals(removed, legacy)), far: legacy.far } : legacy,
      medals: earned,
    })
    return runs.length - current.length + removed.length
  }
  return {
    ...initial,
    ...summary(initial),
    saved: true,
    add: (run) => merge([run]),
    clear: () => commit({ runs: [], legacy: baseline(null), medals: {} }),
    exportJSON: () => encode(get()),
    importJSON: (json) => {
      const data: unknown = JSON.parse(json)
      const backup = object(data) && data.v === 1 ? data : null
      const rows = backup ? backup.runs : data
      if (!Array.isArray(rows)) throw Error('格式错误')
      const runs = rows.filter(validRun)
      if (rows.length && !runs.length) throw Error('没有有效记录')
      // 旧合计无逐把 ID，只允许在空册恢复，避免重复累加。
      const empty = !get().career.runs && !get().best
      const restore = empty && backup
      return merge(
        runs,
        restore ? baseline(backup.legacy) : get().legacy,
        restore ? progress(backup.medals) : get().medals,
      )
    },
  }
})
