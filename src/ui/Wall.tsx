import { useEffect, useMemo, useRef, useState } from 'react'
import { clockText } from '../game/daylight'
import { riders } from '../game/usage'
import { board } from '../game/stats'
import { HABITS } from '../game/passengers'
import { DAY_NAME, live, roster, toMenu, usage, useGame } from '../session'
import { useRecords } from '../records'
import './wall.css'

// 大屏：把这一周画成一座城。一小时一栋楼，用量越密楼越高；车灯沿着楼脚开过去，天色跟着它的钟点走。

const HOURS = 168,
  /** 镜头多久换一次。 */ SHOT = 11000
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const dice = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return x - Math.floor(x)
}
/** 每小时全车加起来的疏密，除以这一周自己的峰值；只看形状，不比多少。 */
function skyline() {
  const sums = Array.from({ length: HOURS }, (_, i) =>
      riders(usage).map((f) => f.hours[Math.floor(i / 24)]?.[i % 24] ?? 0),
    ),
    total = sums.map((v) => v.reduce((a, b) => a + b, 0)),
    top = Math.max(...total, 1e-6)
  return total.map((t, i) => ({
    tall: t / top,
    lead: sums[i]!.indexOf(Math.max(...sums[i]!)),
  }))
}
const BUSY = ['空荡荡', '很顺', '有点密', '堵上了']
const busy = (v: number) => BUSY[Math.min(3, Math.floor(Math.sqrt(v) * 4))]!

function City({ pick }: { pick: (hour: number | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null),
    city = useMemo(skyline, [])
  useEffect(() => {
    const cv = ref.current!,
      ctx = cv.getContext('2d')!,
      still = document.createElement('canvas'),
      hand = { at: null as number | null }
    let raf = 0,
      w = 0,
      h = 0,
      dpr = 1
    const colors = riders(usage).map((f) => f.color)
    const floorOf = () => h - 34
    /** 楼不动，只画一次；每帧只画灯和车。 */
    const paint = () => {
      dpr = Math.min(devicePixelRatio, 2)
      w = cv.clientWidth
      h = cv.clientHeight
      for (const c of [cv, still]) {
        c.width = w * dpr
        c.height = h * dpr
      }
      const g = still.getContext('2d')!,
        step = w / HOURS,
        gap = Math.max(1, step * 0.16),
        floor = floorOf()
      g.scale(dpr, dpr)
      city.forEach(({ tall }, i) => {
        const x = i * step,
          top = floor - 6 - tall ** 0.62 * (floor - 26),
          bw = step - gap
        const body = g.createLinearGradient(0, top, 0, floor)
        body.addColorStop(0, '#0d1420')
        body.addColorStop(1, '#05080d')
        g.fillStyle = body
        g.fillRect(x, top, bw, floor - top)
        const cols = Math.max(1, Math.round(bw / 4)),
          cw = bw / cols
        for (let y = top + 3; y < floor - 3; y += 5)
          for (let c = 0; c < cols; c++) {
            const r = dice(i * 9 + c, Math.round(floor - y))
            if (r > 0.42 + tall * 0.4) continue
            g.fillStyle = `rgba(255,${176 + r * 90},${96 + r * 170},${0.45 + r * 0.6})`
            g.fillRect(x + c * cw + cw * 0.2, y, cw * 0.6, 2.4)
          }
      })
    }
    const draw = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(draw)
      const step = w / HOURS,
        floor = floorOf(),
        at = (live.wall.day * 24 + live.show) % HOURS,
        x = at * step
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.globalAlpha = 0.86
      ctx.drawImage(still, 0, 0)
      ctx.globalAlpha = 1
      ctx.scale(dpr, dpr)
      // 开过的地方亮着，还没到的暗着
      ctx.globalCompositeOperation = 'source-atop'
      const ahead = ctx.createLinearGradient(x - 10, 0, x + step * 5, 0)
      ahead.addColorStop(0, '#04070c00')
      ahead.addColorStop(1, '#04070c8c')
      ctx.fillStyle = ahead
      ctx.fillRect(x - 10, 0, w, h)
      // 车灯扫过的那几栋，染上那个钟点最忙的朋友的颜色
      for (let i = Math.floor(at) - 5; i <= at; i++) {
        const b = city[(i + HOURS) % HOURS]!
        if (i < 0) continue
        ctx.globalAlpha = Math.max(0, 1 - (at - i) / 6) * 0.72
        ctx.fillStyle = colors[b.lead]!
        ctx.fillRect(i * step, 0, step, floor)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'lighter'
      // 路面、尾灯的拖痕、车头的光
      const tail = ctx.createLinearGradient(x - 240, 0, x, 0)
      tail.addColorStop(0, '#ff3b2a00')
      tail.addColorStop(1, '#ff4a35')
      ctx.fillStyle = tail
      ctx.fillRect(x - 240, floor + 3, 240, 2)
      const beam = ctx.createLinearGradient(x, 0, x + 130, 0)
      beam.addColorStop(0, '#ffe2b0')
      beam.addColorStop(1, '#ffe2b000')
      ctx.fillStyle = beam
      ctx.beginPath()
      ctx.moveTo(x, floor + 3)
      ctx.lineTo(x + 130, floor - 5)
      ctx.lineTo(x + 130, floor + 8)
      ctx.lineTo(x, floor + 5)
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = '#ffffff30'
      ctx.fillRect(0, floor, w, 1)
      ctx.font = '500 13px "PingFang SC","Noto Sans CJK SC",sans-serif'
      const now = Math.floor(at / 24)
      for (let d = 0; d < 7; d++) {
        ctx.fillStyle = d === now ? '#f1f4f9' : '#b3bccb99'
        ctx.fillText(DAY_NAME(d), d * 24 * step + 2, h - 8)
      }
      if (hand.at !== null) {
        ctx.fillStyle = '#f1f4f9'
        ctx.fillRect((hand.at + 0.5) * step - 0.5, 0, 1, floor)
      }
    }
    const over = (e: PointerEvent) => {
        const hour = Math.floor((e.offsetX / w) * HOURS)
        hand.at = Math.min(HOURS - 1, Math.max(0, hour))
        pick(hand.at)
      },
      out = () => pick((hand.at = null)),
      size = new ResizeObserver(() => {
        paint()
        draw() // 改尺寸会清空画布，当场补上
      })
    size.observe(cv)
    cv.addEventListener('pointermove', over)
    cv.addEventListener('pointerleave', out)
    paint()
    draw()
    return () => {
      cancelAnimationFrame(raf)
      size.disconnect()
      cv.removeEventListener('pointermove', over)
      cv.removeEventListener('pointerleave', out)
    }
  }, [city, pick])
  return <canvas ref={ref} className="city" role="img" aria-label="这一周每小时的用量疏密，一小时一栋楼" />
}
/** 数字从零滚上来一次。 */
function Roll({ to }: { to: number }) {
  const [v, set] = useState(0)
  useEffect(() => {
    const from = performance.now()
    let raf = 0
    const tick = () => {
      const t = Math.min(1, (performance.now() - from) / 1800)
      set(to * (1 - (1 - t) ** 4))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [to])
  return <>{num(v)}</>
}
export function Wall() {
  const career = useGame((s) => s.career),
    runs = useRecords((s) => s.runs),
    top = useMemo(() => board(runs, 'score', {}, 5), [runs]),
    city = useMemo(skyline, []),
    [hand, setHand] = useState<number | null>(null),
    [now, setNow] = useState(() => live.wall.day * 24 + live.show),
    [idle, setIdle] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setNow(live.wall.day * 24 + live.show), 200),
      cut = setInterval(() => {
        live.still?.()
        live.wall.shot++
      }, SHOT)
    let hide = 0
    // 没人动鼠标就把按钮和指针收起来，挂在墙上只剩画面
    const wake = () => {
        setIdle(false)
        clearTimeout(hide)
        hide = window.setTimeout(() => setIdle(true), 4000)
      },
      key = (e: KeyboardEvent) => {
        wake()
        if (e.code === 'Escape') leave()
        if (e.code === 'KeyF') full()
      }
    wake()
    addEventListener('pointermove', wake)
    addEventListener('keydown', key)
    return () => {
      clearInterval(t)
      clearInterval(cut)
      clearTimeout(hide)
      removeEventListener('pointermove', wake)
      removeEventListener('keydown', key)
    }
  }, [])
  const at = Math.floor(hand ?? now) % HOURS,
    { tall, lead } = city[at]!,
    who = riders(usage)[lead]!,
    // 自己没有座位，也就没有称号；这个钟点没人用就不点名
    seat = roster.find((p) => p.member.id === who.id)
  return (
    <main className={`wall ${idle ? 'idle' : ''}`}>
      <header>
        <p className="when n">{clockText(hand === null ? now % 24 : at % 24)}</p>
        <p className="road">
          {DAY_NAME(Math.floor(at / 24))}，路上{busy(tall)}
        </p>
        <p className="who">
          {tall > 0 ? (
            <>
              <i style={{ background: who.color }} />
              {who.name}在路上{seat && !who.note && `，${HABITS[seat.habit].title}`}
            </>
          ) : (
            '这会儿没人用'
          )}
        </p>
      </header>
      <section className="top">
        <h2>本机最好的几把</h2>
        {top.length ? (
          <ol>
            {top.map((t) => (
              <li key={t.run.id}>
                <span className="n">{t.rank}</span>
                <b className="n">{num(t.run.score)}</b>
                <em>
                  {num(t.run.km)} 公里{t.run.sunrise ? '，看到日出' : ''}
                </em>
              </li>
            ))}
          </ol>
        ) : (
          <p>还没有成绩。</p>
        )}
      </section>
      <section className="sum">
        <p className="total n">
          <Roll to={career.km} />
          <span>公里</span>
        </p>
        <p>
          {career.runs > 0
            ? `这台机器上一共开过的路，${num(career.runs)} 把，看过 ${num(career.sunrises)} 次日出`
            : '这台机器上还没开过'}
        </p>
      </section>
      <City pick={setHand} />
      <nav>
        <button onClick={toMenu}>回首页</button>
        <button onClick={full}>全屏</button>
        <span>捎我一程　{usage.real ? '一栋楼是一小时，只看疏密' : '用量是虚构的试玩数据'}</span>
      </nav>
    </main>
  )
}
const full = () =>
  void (
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  )?.catch(() => {})
const leave = () => {
  if (!document.fullscreenElement) toMenu()
}
