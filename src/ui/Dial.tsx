import { useEffect, useRef } from 'react'
import { CFG, gearName } from '../game/config'
import { live, REST, useGame } from '../session'
import { keyName, useKeys } from './keys'

const MAX = 8000,
  IDLE = 900,
  RED = 7600,
  FROM = 140,
  SWEEP = 260,
  C = 130,
  R = 106
const ang = (rpm: number) => FROM + (SWEEP * rpm) / MAX,
  at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180
    return [C + Math.cos(a) * r, C + Math.sin(a) * r] as const
  }
const arc = (a: number, b: number, r: number) => {
  const [x0, y0] = at(ang(a), r),
    [x1, y1] = at(ang(b), r)
  return `M${x0} ${y0}A${r} ${r} 0 ${ang(b) - ang(a) > 180 ? 1 : 0} 1 ${x1} ${y1}`
}
const toRpm = (ratio: number) => IDLE + (RED - IDLE) * ratio
const TICKS = Array.from({ length: 33 }, (_, i) => {
  const v = i * 250,
    big = i % 4 === 0,
    [a, b] = at(ang(v), R - 7),
    [c, d] = at(ang(v), R - (big ? 20 : 12))
  return { v, big, a, b, c, d }
})
export function Dial() {
  const electric = useGame((s) => s.vehicle === 'electric')
  return electric ? <PowerDial /> : <Tachometer />
}

function Scale({ electric = false }) {
  return (
    <>
      {TICKS.map((t) => (
        <line
          key={t.v}
          x1={t.a}
          y1={t.b}
          x2={t.c}
          y2={t.d}
          className={`${t.big ? 'big' : ''} ${!electric && t.v >= RED - 100 ? 'hot' : ''}`}
        />
      ))}
      {TICKS.filter((t) => t.big).map((t) => {
        const legend = electric && (t.v === 2000 || t.v === 6000)
        const [x, y] = at(ang(t.v), R - (legend ? 40 : 33))
        if (legend)
          return (
            <text key={t.v} x={x} y={y}>
              {t.v === 2000 ? '回收' : '输出'}
            </text>
          )
        return (
          <text key={t.v} x={x} y={y} className={!electric && t.v >= RED ? 'hot' : ''}>
            {electric ? (t.v - MAX / 2) / 40 : t.v / 1000}
          </text>
        )
      })}
    </>
  )
}

function PowerDial() {
  const { power, speed, charge, launchReady, drifting, handbrake } = useGame((s) => s.hud)
  const zero = MAX / 2
  const value = zero * (1 + power)
  const percent = Math.floor(charge * 100)
  const label = launchReady ? (REST ? '弹射就绪' : '给油弹射') : '蓄电'
  return (
    <div
      className="dial electric"
      role="img"
      aria-label={`功率表，时速 ${Math.round(speed)}，${label} ${percent}%`}
      data-drift={drifting || undefined}
      data-hand={handbrake || undefined}
    >
      <svg viewBox="0 0 260 236" aria-hidden>
        <circle cx={C} cy={C} r={R + 8} className="face" />
        <path d={arc(0, MAX, R)} className="track" />
        <path
          d={arc(Math.min(value, zero), Math.max(value, zero), R)}
          className={power < 0 ? 'sweet' : 'fill'}
        />
        <Scale electric />
        <g transform={`rotate(${ang(value)} ${C} ${C})`}>
          <path d="M184 128L244 129V131L184 132Z" className="needle" />
        </g>
      </svg>
      <b className="gear n">D</b>
      <p className="speed">
        <b className="n">{Math.round(speed)}</b>
        <small>km/h</small>
      </p>
      <ul>
        <li className="l-drift">漂移</li>
        <li className="l-hand">手刹</li>
      </ul>
      <p className="charge" data-ready={launchReady || undefined}>
        {label} {percent}%
        <i style={{ transform: `scaleX(${charge})` }} />
      </p>
    </div>
  )
}

/** 圆形转速表。指针每帧自己走，不经过 React，所以不跟着界面刷新一顿一顿。 */
function Tachometer() {
  const gearbox = useGame((s) => s.gearbox),
    keys = useKeys((s) => s.keys),
    own = gearbox !== 'auto'
  const root = useRef<HTMLDivElement>(null),
    needle = useRef<SVGGElement>(null),
    fill = useRef<SVGPathElement>(null),
    speed = useRef<HTMLElement>(null),
    gear = useRef<HTMLElement>(null),
    tip = useRef<HTMLParagraphElement>(null)
  const up = `${gearbox === 'manual' ? keyName(keys.clutch) + '+' : ''}${keyName(keys.gearUp)}`,
    down = `${gearbox === 'manual' ? keyName(keys.clutch) + '+' : ''}${keyName(keys.gearDown)}`
  useEffect(() => {
    let id = 0,
      rpm = IDLE,
      last = performance.now()
    const frame = (now: number) => {
      id = requestAnimationFrame(frame)
      const s = live.sim,
        dt = Math.max(0, Math.min(0.05, (now - last) / 1000)),
        el = root.current
      last = now
      if (!el) return
      // 顶到红线会断油抖一下；漂移时后轮打滑，转速更高。
      let want = toRpm(s.rpm) + (s.drift ? 900 : 0) + (s.boosting ? 400 : 0)
      if (want >= RED - 60) want = RED + (Math.floor(now / 55) % 2 ? 160 : -260)
      if (!useGame.getState().paused) rpm += (want - rpm) * (1 - Math.exp(-dt * 16))
      const show = Math.max(0, Math.min(MAX, rpm))
      needle.current?.setAttribute('transform', `rotate(${ang(show)} ${C} ${C})`)
      fill.current?.setAttribute('stroke-dasharray', `${show / MAX} 2`)
      const green =
        own && s.gear > 0 && s.gear < CFG.gears.max.length && !s.clutch && s.rpm >= CFG.gears.green
      el.dataset.state = green ? 'shift' : show > RED - 350 ? 'red' : ''
      for (const [k, v] of [
        ['drift', s.drift !== 0],
        ['hand', s.handbrake],
        ['clutch', s.clutch],
      ] as const)
        el.toggleAttribute(`data-${k}`, v)
      if (speed.current) speed.current.textContent = String(Math.round(Math.abs(s.v) * 3.6))
      if (gear.current) gear.current.textContent = gearName(s.gear)
      if (tip.current)
        tip.current.textContent = !own
          ? '自动挡'
          : green
            ? `升挡 ${up}`
            : s.gear === 0
              ? `空挡，${up} 进一挡`
              : s.gear < 0
                ? '油门倒车'
                : s.gear > 1 && s.rpm < 0.45 && !s.clutch
                  ? `降挡 ${down}`
                  : gearbox === 'semi'
                    ? '手自一体'
                    : '手动挡'
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [own, gearbox, up, down])
  return (
    <div className="dial" ref={root} role="img" aria-label="转速表和车速">
      <svg viewBox="0 0 260 236" aria-hidden>
        <circle cx={C} cy={C} r={R + 8} className="face" />
        <path d={arc(0, MAX, R)} className="track" />
        <path d={arc(RED, MAX, R)} className="zone" />
        {own && <path d={arc(toRpm(CFG.gears.green), RED - 30, R)} className="sweet" />}
        <path ref={fill} d={arc(0, MAX, R)} pathLength={1} strokeDasharray="0 2" className="fill" />
        <Scale />
        <g ref={needle}>
          <path
            d={`M${C + 52} ${C - 2.2}L${C + R - 3} ${C - 0.8}V${C + 0.8}L${C + 52} ${C + 2.2}Z`}
            className="needle"
          />
        </g>
      </svg>
      <b className="gear n" ref={gear}>
        1
      </b>
      <p className="speed">
        <b className="n" ref={speed}>
          0
        </b>
        <small>km/h</small>
      </p>
      <ul>
        <li className="l-drift">漂移</li>
        <li className="l-hand">手刹</li>
        {gearbox === 'manual' && <li className="l-clutch">离合</li>}
      </ul>
      <p className="tip" ref={tip} />
    </div>
  )
}
