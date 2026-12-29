import type { Person } from './week'

/** New API 官方 `GET /api/data/self` 的一行：某个钟头、某个模型。次数、额度都用官方的数，不另算。 */
export interface QuotaRow {
  created_at: number
  model_name: string
  count: number
  quota: number
}
/** 从今天零点往前数 7 整天，正好是游戏的一周。查询时用这对时间戳（秒）。 */
export function weekRange(now = new Date()) {
  const at = (d: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + d).getTime() / 1000
  return { start_timestamp: at(-7), end_timestamp: at(0) - 1 }
}
/** 官方按小时的记录 → 一个人的一周。拼车账本也给出同样的行，就能走同一段换算。 */
export function personOf(id: string, name: string, rows: QuotaRow[], now = new Date()): Person {
  const hours = Array.from({ length: 7 }, () => Array<number>(24).fill(0)),
    models = new Map<string, { count: number; quota: number }>()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  let count = 0,
    quota = 0
  for (const r of rows) {
    const t = new Date(r.created_at * 1000),
      // 按日历日相减，换夏令时那天也不会错格
      day = 7 - Math.round((today - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5)
    if (day < 0 || day > 6 || !(r.count > 0)) continue
    hours[day]![t.getHours()]! += r.count
    const m = models.get(r.model_name) ?? { count: 0, quota: 0 }
    m.count += r.count
    m.quota += Math.max(0, r.quota)
    models.set(r.model_name, m)
    count += r.count
    quota += Math.max(0, r.quota)
  }
  // 重模型：平均一次花的额度，到自己平均数的 1.5 倍以上。只和自己比，站点改价不影响。
  let heavy = 0
  for (const m of models.values()) if (m.quota / m.count >= (1.5 * quota) / count) heavy += m.count
  return { id, name, hours, heavy: count ? heavy / count : 0 }
}
