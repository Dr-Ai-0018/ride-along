import { useEffect, useState } from 'react'
import { REST, live, useGame } from '../session'
import { keyName, useKeys } from './keys'

const KEY = 'nc:taught'
type Lesson = 'gas' | 'near' | 'boost' | 'drift' | 'clash' | 'sand' | 'brake' | 'box' | 'both'
const taught = new Set<string>(
  (() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
      return Array.isArray(v) ? v.map(String) : []
    } catch {
      return []
    }
  })(),
)
const learn = (id: Lesson) => {
  if (taught.has(id)) return
  taught.add(id)
  try {
    localStorage.setItem(KEY, JSON.stringify([...taught]))
  } catch {
    /* 存不了就下次再教 */
  }
}
/** 边开边教：到了用得上的那一刻才说一句，做到了就不再出现。 */
export function Coach() {
  const { hud, phase, banner, autoGas, lesson, road } = useGame(),
    keys = useKeys((s) => s.keys),
    touch = REST === 1,
    [, redraw] = useState(0)
  useEffect(() => {
    const off = (e: { type: string; what?: string }) => {
      // 新招亮灯时讲一次怎么躲，讲过就行。
      const trick =
        ({ box: 'box', pincer: 'both' } as const)[e.type as 'box'] ?? (e.what === 'brake' && 'brake')
      if (trick) setTimeout(() => learn(trick), 2500)
      const id = ({ near: 'near', boost: 'boost', clash: 'clash', escape: 'sand', drift: 'drift' } as const)[
        e.type as 'near'
      ]
      if (!id || taught.has(id)) return
      learn(id)
      redraw((n) => n + 1)
    }
    live.listeners.add(off)
    return () => {
      live.listeners.delete(off)
    }
  }, [])
  if (phase !== 'run' || lesson) return null
  const t = live.sim.time
  if (hud.speed > 190) learn('gas')
  const say: [Lesson, boolean, string][] = [
    [
      'sand',
      hud.sand > 0.35,
      touch ? '沙暴贴上来了，按住冲刺甩开它' : `沙暴贴上来了，踩住 ↑，按 ${keyName(keys.boost)} 甩开它`,
    ],
    ['brake', hud.duel?.move === 'front', '他要急刹。换条道让开，或者喷氮气顶开他'],
    ['box', hud.duel?.move === 'box', '前后夹过来了。换条道，他俩会撞到一起'],
    ['both', hud.duel?.move === 'both', '左右夹过来了。急刹，他俩会撞到一起'],
    [
      'clash',
      ['left', 'right', 'back'].includes(hud.duel?.move ?? ''),
      '他要撞你。速度比他快就能撞赢，踩刹车可以躲开',
    ],
    [
      'drift',
      !!hud.turn?.sharp && hud.turn.away < 150,
      `急弯：往${hud.turn && hud.turn.dir > 0 ? '右' : '左'}打方向，同时按住${touch ? '漂移' : ` ${keyName(keys.drift)}`}`,
    ],
    ['gas', !autoGas && t > 1.5 && t < 25, `按住${touch ? '油门' : ' ↑ 踩油门'}，慢了会被沙暴追上`],
    ['near', t > 9, '贴着别的车超过去，攒氮气、攒连击'],
    [
      'boost',
      t > 16 && hud.nitro > 30,
      `按住${touch ? '冲刺' : ` ${keyName(keys.boost)} `}喷氮气，小车直接撞飞`,
    ],
  ]
  const now = say.find(
    ([id, on]) => on && !taught.has(id) && (road !== 'romp' || id === 'boost' || id === 'drift'), // 无限氮气不用教攒氮气、躲沙暴
  )
  return now ? (
    <p className={banner ? 'coach under' : 'coach'} key={now[0]}>
      {now[2]}
    </p>
  ) : null
}
