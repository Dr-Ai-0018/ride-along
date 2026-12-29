import { isNight } from './daylight'
import type { Sim } from './sim'
import { clamp, makeRng } from './rng'

// 天气：一张表管抓地、车流、得分和画面用的雨雪雾，玩法、画面、声音都读 sim.sky。

export type Weather = 'clear' | 'drizzle' | 'downpour' | 'thunder' | 'fog' | 'snow'
/** 玩家选的天气；auto 是一路上自己变。 */
export type WeatherPick = Weather | 'auto'
export interface Sky {
  /** 下雨、下雪的量，0 到 1。 */ rain: number
  flake: number
  /** 路面积水、积雪、雾浓，0 到 1。 */ wet: number
  snow: number
  fog: number
  thunder: number
  /** 抓地和刹车，小雨是 1。 */ grip: number
  brake: number
  /** 车流快慢、得分倍率。 */ pace: number
  bonus: number
}
const sky = (p: Partial<Sky>): Sky => ({
  rain: 0,
  flake: 0,
  wet: 0,
  snow: 0,
  fog: 0,
  thunder: 0,
  grip: 1,
  brake: 1,
  pace: 1,
  bonus: 1,
  ...p,
})
export const WEATHER: Record<Weather, { name: string; tip: string; sky: Sky }> = {
  clear: { name: '晴夜', tip: '路干了，抓地最好', sky: sky({ grip: 1.25, brake: 1.15 }) },
  drizzle: { name: '小雨', tip: '路面湿了', sky: sky({ rain: 0.35, wet: 0.55 }) },
  downpour: {
    name: '大雨',
    tip: '积水打滑，进弯早点收',
    sky: sky({ rain: 1, wet: 1, fog: 0.25, grip: 0.84, brake: 0.86, pace: 0.95, bonus: 1.15 }),
  },
  thunder: {
    name: '雷暴',
    tip: '路很黑，趁闪电看路',
    sky: sky({ rain: 1, wet: 1, fog: 0.35, thunder: 1, grip: 0.8, brake: 0.82, pace: 0.93, bonus: 1.25 }),
  },
  fog: {
    name: '大雾',
    tip: '看不远，盯住尾灯',
    sky: sky({ wet: 0.3, fog: 1, grip: 0.95, brake: 0.95, pace: 0.9, bonus: 1.25 }),
  },
  snow: {
    name: '大雪',
    tip: '路最滑，刹车要早',
    sky: sky({ flake: 1, wet: 0.15, snow: 1, fog: 0.4, grip: 0.62, brake: 0.62, pace: 0.88, bonus: 1.35 }),
  },
}
export const WEATHERS = Object.keys(WEATHER) as Weather[]
/** 变天要开多远才变完。 */
const FRONT = 300
/** 隧道里的路：干的，不下雨雪。 */
const INDOOR = { grip: 1.1, brake: 1.05 }

export const clearSky = () => sky({})

export const weatherName = (w: Weather, clock: number) =>
  w === 'clear' && !isNight(clock) ? '晴天' : WEATHER[w].name

/** 一趟的天气顺序：第 d 天从第 d 个变到第 d+1 个，所以过站时天气是接着的。开头不给最难的。 */
export function planWeather(seed: number, days: number): Weather[] {
  const r = makeRng(seed * 13 + 71),
    shuffle = (a: Weather[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1))
        ;[a[i], a[j]] = [a[j]!, a[i]!]
      }
      return a
    }
  const easy: Weather[] = ['drizzle', 'downpour'],
    first = easy[Math.floor(r() * easy.length)]!,
    out = [first, ...shuffle(WEATHERS.filter((w) => w !== first && w !== 'clear'))]
  // 留出日出这一格，前六格仍然不重样。
  out.splice(2, 0, 'clear')
  while (out.length < days + 1) {
    const more = shuffle([...WEATHERS])
    if (more[0] === out.at(-1)) more.push(more.shift()!)
    out.push(...more)
  }
  return out
}

/** 某一天前后两段的天气，收费站拿它报预告。 */
export function forecast(sim: Sim, day: number): [Weather, Weather] {
  return sim.weatherPick === 'auto'
    ? [sim.weatherPlan[day]!, sim.weatherPlan[day + 1]!]
    : [sim.weatherPick, sim.weatherPick]
}

/** 换天气。soon 是立刻变好，否则从脚下开始慢慢变。 */
export function turnTo(sim: Sim, to: Weather, soon = false) {
  if (to !== sim.weather) sim.events.push({ type: 'weather', to })
  sim.weather = to
  sim.skyFrom = soon ? WEATHER[to].sky : { ...sim.sky }
  sim.skyAt = sim.s
  weathering(sim)
}

/** 每一步更新此刻的天气和脚下的抓地。 */
export function weathering(sim: Sim) {
  if (sim.s > sim.frontAt) {
    sim.frontAt = Infinity
    const next = forecast(sim, sim.day)[1]
    if (next !== sim.weather) turnTo(sim, next)
  }
  const to = WEATHER[sim.weather].sky,
    t = clamp((sim.s - sim.skyAt) / FRONT, 0, 1)
  for (const k of Object.keys(to) as (keyof Sky)[]) sim.sky[k] = sim.skyFrom[k] + (to[k] - sim.skyFrom[k]) * t
  const roof = sim.inTunnel ? 1 : 0
  sim.grip = roof ? INDOOR.grip : sim.sky.grip
  sim.brake = roof ? INDOOR.brake : sim.sky.brake
}
