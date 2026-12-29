import { create } from 'zustand'

/** 画质四级，从上往下越来越省。清晰度是每个界面像素画几个点。 */
export const LEVELS = [
  { dpr: 1.75, samples: 4, smear: true },
  { dpr: 1.3, samples: 4, smear: true },
  { dpr: 1, samples: 0, smear: true },
  { dpr: 0.75, samples: 0, smear: false },
] as const
const LAST = LEVELS.length - 1,
  SMOOTH = 2,
  KEY = 'nc:quality'
export const QUALITY = [
  { id: 'auto', name: '画质自动', how: '卡了会自己降，降到不卡为止' },
  { id: 'sharp', name: '清晰', how: '一直最清楚，好显卡用这个' },
  { id: 'smooth', name: '流畅', how: '画面糊一点，手机和旧电脑用这个' },
] as const
export type Quality = (typeof QUALITY)[number]['id']
const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
  startOf = (q: Quality) => (q === 'sharp' ? 0 : q === 'smooth' ? SMOOTH : phone ? 1 : 0)
const stored = (): Quality => {
  try {
    const v = localStorage.getItem(KEY)
    return QUALITY.find((q) => q.id === v)?.id ?? 'auto'
  } catch {
    return 'auto'
  }
}

/** 每 60 帧看一次平均值，连着两次偏慢就降一级。降到底也没快多少，说明不是画面拖的（比如手机省电限 30 帧），把清晰度还回去。 */
export function governor(start: number) {
  const g = { level: start, n: -30, sum: 0, slow: 0, before: 0, settled: false }
  return {
    get level() {
      return g.level
    },
    /** 喂一帧的秒数，返回这一帧之后该用的级别。 */
    feed(dt: number) {
      if (g.settled || dt > 0.5) return g.level // 半秒以上是切后台或加载
      if (++g.n <= 0) return g.level
      g.sum += dt
      if (g.n < 60) return g.level
      const mean = g.sum / 60
      g.n = g.sum = 0
      if (mean <= 0.0215) {
        g.slow = 0
        return g.level
      }
      if (++g.slow < 2) return g.level
      g.slow = 0
      g.before ||= mean
      if (g.level < LAST) {
        g.level++
        g.n = -30 // 换档那一下会顿，不算
      } else {
        g.settled = true
        if (mean > g.before * 0.9) g.level = start
      }
      return g.level
    },
  }
}

const first = stored()
export const usePerf = create<{ quality: Quality; level: number }>(() => ({
  quality: first,
  level: startOf(first),
}))
let auto = governor(startOf('auto'))
export function setQuality(quality: Quality) {
  auto = governor(startOf('auto'))
  usePerf.setState({ quality, level: startOf(quality) })
  try {
    localStorage.setItem(KEY, quality)
  } catch {
    /* 存不了就只管这一次 */
  }
}

/** 开车时每帧花了几毫秒，写反馈用。最后一格装 120 毫秒以上的。 */
const bins = new Uint32Array(121)
export function frame(dt: number, driving: boolean) {
  if (driving && dt < 1) bins[Math.min(120, Math.round(dt * 1000))]!++
  const s = usePerf.getState()
  if (s.quality !== 'auto') return
  const level = auto.feed(dt)
  if (level !== s.level) usePerf.setState({ level })
}
export function frameStats(from: ArrayLike<number> = bins) {
  let n = 0,
    ms = 0
  for (let i = 0; i < from.length; i++) {
    n += from[i]!
    ms += from[i]! * i
  }
  if (n < 60) return null
  let left = n * 0.05,
    slow = from.length - 1
  while (slow > 1 && (left -= from[slow]!) > 0) slow--
  return { fps: Math.round((n * 1000) / ms), low: Math.round(1000 / slow), seconds: Math.round(ms / 1000) }
}
