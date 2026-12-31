import { DIFFICULTY } from '../game/difficulty'
import { Component, useCallback, useState, type ReactNode } from 'react'
import { sound } from '../audio'
import { HABITS, activeCombos, type Offer } from '../game/passengers'
import {
  choose,
  endOf,
  leaveWords,
  live,
  roster,
  leaveLesson,
  startRun,
  toMenu,
  toggleMute,
  togglePause,
  useGame,
  type Result,
} from '../session'
import { KIT_NAME } from '../scene/kitNames'
import { Stage } from '../scene/Stage'
import { Home, Tune, type Panel } from './Home'
import { GearboxPick, KeyPanel } from './KeyPanel'
import { FEATS } from '../game/feats'
import { Medal } from './Medals'
import { Records } from './Records'
import { RunHud } from './RunHud'
import { report } from '../feedback'
import { taped } from '../tape'
import { Send } from './Send'
import { copy } from './copy'
import { QualityPick, Say } from './Say'
import { Ahead } from './Stop'
import './combo.css'
import { CFG, tierOf } from '../game/config'
import { useControls } from './useControls'
import { Wall } from './Wall'

const num = (n: number) => Math.round(n).toLocaleString('en-US')
class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  render() {
    return this.state.bad ? (
      <div className="sheet center">
        <h1>画面没能启动</h1>
        <p>这台设备的浏览器可能关掉了 3D 加速（WebGL）。换 Chrome 或 Edge，或者打开硬件加速再试。</p>
      </div>
    ) : (
      this.props.children
    )
  }
}
function Card({ offer, i }: { offer: Offer; i: number }) {
  const { member, habit, level } = offer.passenger,
    h = HABITS[habit],
    seated = useGame((s) => s.seated)
  const had = new Set(activeCombos(seated).map((c) => c.title)),
    combo = offer.upgrade ? [] : activeCombos([...seated, offer.passenger]).filter((c) => !had.has(c.title))
  return (
    <button
      className="offer"
      style={{ '--c': member.color } as React.CSSProperties}
      onClick={() => choose(offer)}
      onPointerEnter={() => (live.preview = offer)}
      onPointerLeave={() => (live.preview = null)}
      onFocus={() => (live.preview = offer)}
      onBlur={() => (live.preview = null)}
    >
      <span className="who">
        <i />
        {member.name}
        <kbd>{i + 1}</kbd>
      </span>
      <strong>
        {h.title}
        {offer.upgrade && <em> 升到 {level} 级</em>}
      </strong>
      <span className="why">{member.note ?? h.why}</span>
      <span className="what">{h.levels[level - 1]}</span>
      <span className="kit">车上加装：{KIT_NAME[habit][level - 1]}</span>
      {combo.map((c) => (
        <span className="combo" key={c.title}>
          凑成「{c.title}」：{c.text}
        </span>
      ))}
    </button>
  )
}
function Pick() {
  const offers = useGame((s) => s.offers)
  return (
    <main className="sheet station">
      <h1>先捎上谁？</h1>
      <p className="lead">车上还有 3 个空位，每过一个收费站能再捎一位，或者给车上的人升一级。</p>
      <Ahead day={0} />
      <div className="offers">
        {offers.map((o, i) => (
          <Card key={o.passenger.habit} offer={o} i={i} />
        ))}
      </div>
      <button className="quiet" onClick={toMenu}>
        回首页
      </button>
    </main>
  )
}
const TITLE = { crash: '车报废了', storm: '被沙暴追上了', exit: '下高速了', clear: '七段全跑完了' }
/** 一段能直接发群里的里程册，只有这把的成绩。 */
function brag(r: Result, road: string) {
  const t = new Date(),
    tier = CFG.tiers[tierOf(r.combo) - 1]?.title
  return [
    `《捎我一程》${road === 'daily' ? `今日之路 ${t.getMonth() + 1}月${t.getDate()}日` : road === 'romp' ? '无限氮气' : `自由行驶 ${DIFFICULTY[r.level].name}`}`,
    `${num(r.kept)} 分，最高 ${r.combo} 连${tier ? `（${tier}）` : ''}，赢过 ${r.beaten} 个对手`,
    `${endOf(r)}${r.sawSunrise ? '，看到了日出' : ''}`,
  ].join('\n')
}
function Over({ say }: { say: () => void }) {
  const { result: r, seated, sunrise, road } = useGame(),
    [records, showRecords] = useState(false),
    [words, setWords] = useState(''),
    [copied, setCopied] = useState<boolean | null>(null)
  if (!r) return null
  const lost = r.reason === 'crash' || r.reason === 'storm',
    again = () => {
      if (lost) leaveWords(words)
      sound.start()
      startRun(road)
    }
  return (
    <main className="sheet over">
      {sunrise && (
        <p className="dawn-result" role="status">
          天亮了 · +{num(sunrise.points)}
        </p>
      )}
      <h1>{TITLE[r.reason]}</h1>
      <p className="hero n">{num(r.kept)}</p>
      <p className="lead">
        {lost
          ? `没到站，只保留 35%。`
          : r.reason === 'clear'
            ? '跑完全程，奖励 ×1.5。'
            : `开完 ${r.days} 段后下了高速。`}
        {!r.trial && r.best > r.kept && ` 离最好成绩还差 ${num(r.best - r.kept)}。`}
        {!r.trial &&
          r.ahead !== null &&
          r.ahead !== 0 &&
          ` 比上一把${r.ahead > 0 ? '多' : '少'} ${num(Math.abs(r.ahead))}。`}
      </p>
      <button className="record-rank" onClick={() => showRecords(true)}>
        {r.trial
          ? `${road === 'romp' ? '无限氮气' : live.sim.brain && !live.sim.brain.own ? '换了脑子的对手' : '轮胎试车版'}，这把不记成绩`
          : `${DIFFICULTY[r.level].name}难度，结算时本机第 ${r.rank} 名`}
        {r.improvements.length > 0 &&
          ` · 新纪录　${r.improvements.slice(0, 3).join('、')}${r.improvements.length > 3 ? ` 等 ${r.improvements.length} 项` : ''}`}
        {!r.saved && !r.trial && ' · 仅本次有效'}
        {'　　看里程册 ›'}
      </button>
      {r.medals.length > 0 && (
        <ul className="won">
          {r.medals.slice(0, 4).map(({ id, grade }) => (
            <li key={id}>
              <Medal grade={grade} />
              {FEATS[id].name}
            </li>
          ))}
          {r.medals.length > 4 && <li>还有 {r.medals.length - 4} 项</li>}
        </ul>
      )}
      {records && <Records onClose={() => showRecords(false)} />}
      <p className="moment">
        {r.top && (
          <>
            最值钱的一下：{r.top.text} <b className="n">+{num(r.top.points)}</b>
          </>
        )}
        {r.sawSunrise && <span>这一程，我们看到了日出。</span>}
        {r.reason !== 'clear' && <span>{endOf(r)}</span>}
      </p>
      <p className="sum">
        路上 {num(r.raw)}
        {r.reason !== 'exit' && ` × ${r.reason === 'clear' ? '通关 1.5' : '没到站 0.35'}`}
        {road !== 'romp' && ` × ${DIFFICULTY[r.level].name} ${DIFFICULTY[r.level].rate}`}
        {r.hands !== 1 && ` × 操作 ${Math.round(r.hands * 100) / 100}`}
      </p>
      <p className="sum">
        {r.parts.slice(0, 6).map((p) => (
          <span key={p.from}>
            {p.from} <b className="n">{num(p.points)}</b>
          </span>
        ))}
      </p>
      <dl className="stats">
        <div>
          <dt>擦身</dt>
          <dd className="n">{r.near}</dd>
        </div>
        <div>
          <dt>撞飞</dt>
          <dd className="n">{r.smashed}</dd>
        </div>
        <div>
          <dt>赢过对手</dt>
          <dd className="n">{r.beaten}</dd>
        </div>
        <div>
          <dt>最高连击</dt>
          <dd className="n">
            {r.combo}
            {tierOf(r.combo) > 0 && ` ${CFG.tiers[tierOf(r.combo) - 1]!.title}`}
          </dd>
        </div>
        <div>
          <dt>捎上</dt>
          <dd>{seated.map((p) => p.member.name).join('、')}</dd>
        </div>
      </dl>
      {lost && (
        <label className="words">
          {road === 'daily' ? '留句话，下次自由行驶能看到' : '留句话，下一把路过残骸能看到'}
          <input
            value={words}
            maxLength={24}
            placeholder="就差一点点"
            onChange={(e) => setWords(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && again()}
          />
        </label>
      )}
      <div className="row">
        <button className="primary" onClick={again}>
          再来一把
        </button>
        <button
          className="quiet"
          onClick={() => {
            if (lost) leaveWords(words)
            toMenu()
          }}
        >
          回首页
        </button>
        <button className="quiet" onClick={() => void copy(brag(r, road)).then(setCopied)}>
          {copied === null ? '复制战绩' : copied ? '复制好了，去群里晒' : '没复制成，截图吧'}
        </button>
        {taped() && <Send className="quiet" label="上传这把" text={() => report('')} />}
        <button className="quiet" onClick={say}>
          反馈
        </button>
      </div>
    </main>
  )
}
export function App() {
  useControls()
  const { phase, paused, muted, lesson } = useGame(),
    [panel, open] = useState<Panel>(null),
    close = useCallback(() => open(null), []),
    openKeys = () => open('keys'),
    say = () => open('say'),
    shade = phase === 'wall' ? 'on show' : phase === 'menu' && !panel ? 'on low' : 'on'
  return (
    <Guard>
      <div className="stage">
        <Stage />
      </div>
      <div className={`shade ${(phase === 'run' || phase === 'station') && !paused ? '' : shade}`} />
      {phase === 'menu' && (!panel || panel === 'records' || panel === 'medals' || panel === 'say') && (
        <Home open={open} />
      )}
      {phase === 'menu' && panel === 'tune' && <Tune onClose={close} openKeys={openKeys} />}
      {phase === 'menu' && (panel === 'records' || panel === 'medals') && (
        <Records onClose={close} medals={panel === 'medals'} />
      )}
      {phase === 'wall' && <Wall />}
      {panel === 'keys' && <KeyPanel onClose={close} />}
      {phase === 'pick' && <Pick />}
      {phase === 'over' && <Over say={say} />}
      {panel === 'say' && <Say onClose={close} />}
      {(phase === 'run' || phase === 'station') && <RunHud roster={roster.map((p) => p.member)} />}
      {paused && panel !== 'keys' && (
        <main className="sheet center">
          <h1>暂停了</h1>
          <p className="lead">
            {lesson ? '教程不记成绩，跳过以后首页还能再上。' : '中途重开或回首页，这把不记成绩。'}
          </p>
          {!lesson && <GearboxPick />}
          <QualityPick />
          <div className="row">
            <button className="primary" autoFocus onClick={togglePause}>
              接着开
            </button>
            <button className="quiet rekey" onClick={openKeys}>
              改按键
            </button>
            {lesson ? (
              <button className="quiet" onClick={leaveLesson}>
                跳过教程
              </button>
            ) : (
              <button className="quiet" onClick={() => startRun(useGame.getState().road)}>
                重开一把
              </button>
            )}
            <button className="quiet" onClick={toMenu}>
              回首页
            </button>
            <button className="quiet" onClick={say}>
              反馈
            </button>
          </div>
        </main>
      )}
      {phase !== 'wall' && (
        <button
          className={`sound ${(phase === 'run' || phase === 'station') && !paused ? 'driving' : ''}`}
          onClick={() => {
            sound.start()
            toggleMute()
          }}
          aria-pressed={muted}
        >
          {muted ? '声音关' : '声音开'}
        </button>
      )}
    </Guard>
  )
}
