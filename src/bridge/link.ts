import { adopt, simulateRequest, useGame, usage } from '../session'
import { readWeek, toUsage, type Week } from './week'

/**
 * 和用量站的接头，第 1 版。站点用 window.open 打开游戏，两边只传三种消息：
 *   游戏 → 站点  { road: 1, type: 'ready' }
 *   站点 → 游戏  { road: 1, type: 'week', week }
 *   站点 → 游戏  { road: 1, type: 'request', id }  同车的人刚发了请求
 * 只认部署时写在 <meta name="road-station"> 里的那个站点。令牌不进游戏。
 */
const KEY = 'nc:week'
const meta = (name: string) =>
  document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content.trim() ?? ''
const station = () => {
  const v = meta('road-station')
  if (!v) return null
  try {
    const u = new URL(v)
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1'
      ? u.origin
      : null
  } catch {
    return null
  }
}
/** 源码地址，AGPL 要求联网给人用时能找到。没填就不显示。 */
export const sourceUrl = () => {
  const v = meta('road-source')
  return v.startsWith('https://') ? v : null
}
export function link() {
  const from = station()
  if (!from) return // 试玩版没有站点，一直用虚构数据
  const day = new Date().toDateString()
  try {
    // 直接打开网址时，用当天递过的那份；隔天日期对不上，等站点再递
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as {
      from?: unknown
      day?: unknown
      week?: unknown
    }
    const week = kept?.from === from && kept.day === day ? readWeek(kept.week) : null
    if (week) adopt(toUsage(week))
  } catch {
    /* 存坏了就当没有 */
  }
  const site = window.opener as Window | null
  if (!site) return
  addEventListener('message', (e: MessageEvent) => {
    if (e.source !== site || e.origin !== from || e.data?.road !== 1) return
    if (e.data.type === 'week') {
      const week: Week | null = readWeek(e.data.week)
      if (!week) return
      adopt(toUsage(week))
      try {
        localStorage.setItem(KEY, JSON.stringify({ from, day: new Date().toDateString(), week }))
      } catch {
        /* 存不了就只用这一次 */
      }
    }
    if (e.data.type === 'request' && useGame.getState().real) {
      const f = usage.friends.find((x) => !x.guest && x.id === e.data.id)
      if (f) simulateRequest(f)
    }
  })
  site.postMessage({ road: 1, type: 'ready' }, from)
}
