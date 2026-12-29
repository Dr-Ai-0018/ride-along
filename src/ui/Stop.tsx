import { clockAt, goldenMultiplier } from '../game/daylight'
import { CFG } from '../game/config'
import { HABITS, activeCombos, type Offer } from '../game/passengers'
import { STRETCH } from '../game/stretch'
import { WEATHER, weatherName } from '../game/weather'
import { aim, live, useGame } from '../session'

const num = (n: number) => Math.round(n).toLocaleString('en-US')

/** 下一段是什么路、什么天气，好按这个挑人。 */
export function Ahead({ day }: { day: number }) {
  const {
    weather: [now, later],
    stretch,
  } = useGame((s) => s.route[day]!)
  const way = STRETCH[stretch]
  return (
    <p className="forecast">
      下一段 <b>{way.name}</b>，{way.tip}
      <br />
      <b>{weatherName(now, clockAt(day))}</b>
      {later !== now && (
        <>
          ，半路转 <b>{weatherName(later, clockAt(day + 0.42))}</b>
        </>
      )}
      。{WEATHER[later].tip}
    </p>
  )
}
/** 选中后的读条，走完就定。 */
function Bar() {
  const t = useGame((s) => s.hud.aim)
  return <i className="aim" style={{ transform: `scaleX(${t})` }} />
}
function Row({ offer, i }: { offer: Offer; i: number }) {
  const { member, habit, level } = offer.passenger,
    h = HABITS[habit],
    { seated, choice, aiming } = useGame(),
    had = new Set(activeCombos(seated).map((c) => c.title)),
    combo = offer.upgrade ? [] : activeCombos([...seated, offer.passenger]).filter((c) => !had.has(c.title))
  return (
    <button
      className="pickrow"
      style={{ '--c': member.color } as React.CSSProperties}
      aria-pressed={choice === offer || aiming === offer}
      onClick={(e) => {
        aim(offer)
        e.currentTarget.blur() // 焦点留着的话，空格喷氮气会变成再点一次
      }}
    >
      <kbd>{i + 1}</kbd>
      {aiming === offer && <Bar />}
      <strong>
        {member.name} <em>{offer.upgrade ? `${h.title} 升到 ${level} 级` : h.title}</em>
      </strong>
      <span>{h.levels[level - 1]}</span>
      {combo.map((c) => (
        <span className="combo" key={c.title}>
          凑成「{c.title}」：{c.text}
        </span>
      ))}
    </button>
  )
}
const NOTE = {
  halt: '时间暂停了，慢慢选',
  safe: '照常开就行，选好之前路上不来车',
  live: '路上的车和沙暴都是真的，早点选好',
  late: '选好之前不计分，车和沙暴都是真的',
  aim: '读完就定，中途能换',
  done: '选好了，过站前还能换',
}
/** 收费站选人，三种做法见 difficulty.ts 的 stop。 */
export function Stop() {
  const { phase, offers, choice, aiming, hud, day, seated, route } = useGame(),
    waiting = phase === 'station',
    { rate } = live.sim,
    { stop } = live.sim.rules
  if (!offers.length || (phase !== 'station' && phase !== 'run')) return null
  const [next] = route[day + 1]!.weather,
    stake = (
      (1 + (day + 1) * CFG.stake.perDay) *
      WEATHER[next].sky.bonus *
      goldenMultiplier(clockAt(day + 1))
    )
      .toFixed(2)
      .replace(/0$/, '')
  return (
    <section className={`stop ${stop}`} aria-label="收费站">
      <h2>
        {waiting ? (
          `第 ${day + 1} 段开完了，${seated.length < 3 ? '捎上谁？' : '升谁一级？'}`
        ) : (
          <>
            前方收费站 <b className="n">{Math.max(0, Math.round(hud.gate / 10) * 10)}</b> 米
          </>
        )}
      </h2>
      <Ahead day={day + 1} />
      {offers.map((o, i) => (
        <Row key={o.passenger.habit} offer={o} i={i} />
      ))}
      <button
        className="pickrow leave"
        aria-pressed={choice === 'exit' || aiming === 'exit'}
        onClick={(e) => {
          aim('exit')
          e.currentTarget.blur()
        }}
      >
        <kbd>0</kbd>
        {aiming === 'exit' && <Bar />}
        <strong>下高速，带走 {num((hud.score + (!waiting ? hud.pot : 0)) * rate)}</strong>
        <span>
          出站得分 ×{stake}，撞没了只剩 {num(hud.score * CFG.stake.crashKeep * rate)}
        </span>
      </button>
      <p className="note">
        {NOTE[aiming ? 'aim' : choice ? 'done' : stop === 'live' && waiting ? 'late' : stop]}
      </p>
    </section>
  )
}
