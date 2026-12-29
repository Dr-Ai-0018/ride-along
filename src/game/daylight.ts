/** 一整趟就是一整天：第 1 段深夜出发，第 2 段末尾天边发白，第 3 段日出，第 6 段日落，第 7 段又入夜。每段收尾的钟点就是下一段开头的钟点。 */
export const CLOCK = [0, 3, 6, 9, 12.5, 16.5, 19, 23]
export const SUNRISE = 6
export const SUNSET = 18

/** pace 是“第几段＋这段走了多少”，换成天上的钟点，0–24。 */
export function clockAt(pace: number): number {
  const p = Math.min(Math.max(pace, 0), CLOCK.length - 1),
    i = Math.min(Math.floor(p), CLOCK.length - 2)
  return CLOCK[i]! + (CLOCK[i + 1]! - CLOCK[i]!) * (p - i)
}
/** 太阳的高度角（弧度），负数是在地平线下面。正午最高约 41 度。 */
export function sunHeight(clock: number): number {
  return Math.sin(((clock - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI) * 0.72
}

export const isNight = (clock: number) => clock < SUNRISE || clock >= 18.5

export function goldenMultiplier(clock: number) {
  return (clock >= 5 + 40 / 60 && clock < 7) || (clock >= 17 && clock < 18 + 20 / 60) ? 1.3 : 1
}

export function clockText(clock: number) {
  const ticks = Math.floor(clock * 6)
  const pad = (n: number) => String(n).padStart(2, '0')
  return pad(Math.floor(ticks / 6)) + ':' + pad((ticks % 6) * 10)
}
