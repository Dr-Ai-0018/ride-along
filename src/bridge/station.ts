import { personOf, weekRange, type QuotaRow } from './newapi'
import type { Week } from './week'

// 放在用量站里的那一小段。单独打包成 dist-station/station.js，不带游戏代码。
export { personOf, weekRange }
export type { Person, Week } from './week'

/** 只有自己的站点：用官方数据看板的接口拼出一周。`get` 用站点自己带登录的请求方法，返回响应里的 data。 */
export async function myWeek(
  me: { id: string | number; name: string },
  get: (path: string) => Promise<QuotaRow[]>,
): Promise<Week> {
  const { start_timestamp, end_timestamp } = weekRange(),
    rows = await get(`/api/data/self?start_timestamp=${start_timestamp}&end_timestamp=${end_timestamp}`)
  return { me: personOf(String(me.id), me.name, rows ?? []), friends: [] }
}
/** 点按钮时调用（要在点击里同步调，否则浏览器会拦弹窗）。返回的 request 在同车的人发请求时调。 */
export function openRoad(url: string, week: Promise<Week>) {
  const to = new URL(url, location.href).origin,
    tab = window.open(url, '_blank')
  if (!tab) return null
  const hear = (e: MessageEvent) => {
    if (e.source !== tab || e.origin !== to || e.data?.road !== 1 || e.data.type !== 'ready') return
    week.then(
      (w) => tab.postMessage({ road: 1, type: 'week', week: w }, to),
      () => {}, // 读不到用量，游戏照常用虚构数据
    )
  }
  addEventListener('message', hear)
  return {
    request: (id: string | number) => tab.postMessage({ road: 1, type: 'request', id: String(id) }, to),
    close: () => removeEventListener('message', hear),
  }
}
