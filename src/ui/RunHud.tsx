import { clockText, goldenMultiplier } from '../game/daylight'
import { weatherName } from '../game/weather'
import { useMemo } from 'react'
import { CFG } from '../game/config'
import { HABITS, activeCombos } from '../game/passengers'
import { dayTraffic, type Member } from '../game/usage'
import { Coach } from './Coach'
import { Lesson } from './Lesson'
import { Dial } from './Dial'
import { Stop } from './Stop'
import { keyName, useKeys } from './keys'
import {
  DAY_NAME,
  REST,
  TIER_COLOR,
  live,
  nextView,
  rest,
  simulateRequest,
  togglePause,
  useGame,
} from '../session'

const hold = (on: () => void, off: () => void) => ({
  onPointerDown: (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    on()
  },
  onPointerUp: off,
  onPointerCancel: off,
  onLostPointerCapture: off, // 切阶段时按钮没了，也要当作松手
  onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
})
const steer = (d: number) =>
  hold(
    () => (live.input.steer = d),
    () => {
      if (live.input.steer === d) live.input.steer = 0
    },
  )

function Day() {
  const { day, hud, sky } = useGame(),
    bars = useMemo(() => dayTraffic(live.sim.usage, day), [day])
  return (
    <div className="day">
      <p>
        <b className="n">{clockText(hud.clock)}</b>
        <em>{weatherName(sky, hud.clock)}</em>
        <span>
          第 {day + 1} / {CFG.day.count} 段
        </span>
      </p>
      <div className="bars" aria-hidden>
        <small>{DAY_NAME(day)}</small>
        {bars.map((v, i) => (
          <i
            key={i}
            className={i < hud.hour ? 'past' : i === hud.hour ? 'now' : ''}
            style={{ height: `${14 + v * 86}%` }}
          />
        ))}
      </div>
    </div>
  )
}
const TOUCH = REST === 1,
  LAB = location.hash === '#lab'
export function RunHud({ roster }: { roster: Member[] }) {
  const { hud, seated, offers, popups, banner, mark, sunrise, view, autoGas, lesson, road } = useGame(),
    driftKey = TOUCH ? '漂移' : keyName(useKeys((s) => s.keys.drift)),
    next = CFG.tiers[hud.tier],
    danger = hud.sand
  return (
    <div
      className={`hud ${view}${autoGas ? '' : ' pedals'}${lesson ? ' lesson' : ''}`}
      style={{ '--tier': TIER_COLOR[hud.tier] } as React.CSSProperties}
    >
      <div className="heat" style={{ opacity: hud.heat > 0 ? 0.12 + hud.heat * 0.14 : 0 }} />
      <div className="edge" style={{ opacity: Math.min(1, danger * 0.75 + hud.engulf * 0.4) }} />
      {hud.duel?.move && <div className={`threat ${hud.duel.move}`} />}
      <div className="score">
        <b className="n">{hud.score.toLocaleString('en-US')}</b>
        <span>当前得分 ×{Math.round(hud.stake * 100) / 100}</span>
        {live.sim.rate !== 1 && <small>结算再乘 {Math.round(live.sim.rate * 100) / 100}</small>}
        {goldenMultiplier(hud.clock) > 1 && <small>金色时刻 ×1.3</small>}
        <div className={`streak ${hud.combo > 1 ? 'on' : ''}`}>
          <b
            key={Math.floor(hud.combo / 5)}
            className={`n ${hud.combo >= 10 ? 'beat' : ''}`}
            style={{ fontSize: `${34 + hud.heat * 4}px` }}
          >
            {hud.combo}
          </b>{' '}
          连击{hud.tier > 0 && <em>{CFG.tiers[hud.tier - 1]!.title}</em>}
          <i style={{ transform: `scaleX(${Math.min(1, hud.comboLeft / hud.comboSpan)})` }} />
          {hud.pot > 0 && (
            <p className="pot">
              断连入账 <b className="n">+{hud.pot.toLocaleString('en-US')}</b>
            </p>
          )}
          {next && (
            <p className="next">
              再 {next.at - hud.combo} 个「{next.title}」
            </p>
          )}
        </div>
      </div>
      {sunrise && (
        <p className="sunrise" role="status">
          天亮了
          <small>车况 +1 · 氮气已满 · +{sunrise.points}</small>
        </p>
      )}
      {banner && !sunrise && (
        <p key={banner.id} className={`banner t${banner.tier}`}>
          {CFG.tiers[banner.tier - 1]!.title}
        </p>
      )}
      {mark && !banner && !sunrise && (
        <p
          key={mark.id}
          className="mark n"
          style={{ fontSize: `${34 + Math.min(mark.combo, 100) * 0.36}px` }}
        >
          {mark.combo}
        </p>
      )}
      <Day />
      {hud.turn && (
        <p className={`turn ${hud.turn.sharp ? 'sharp' : ''} ${hud.drifting ? 'go' : ''}`}>
          <i>{(hud.turn.dir > 0 ? '›' : '‹').repeat(3)}</i>
          {hud.drifting
            ? '按着别松，出弯有加速'
            : !hud.turn.sharp
              ? hud.turn.dir > 0
                ? '右弯'
                : '左弯'
              : hud.turn.away > 0
                ? `${hud.turn.dir > 0 ? '急右弯' : '急左弯'} ${Math.round(hud.turn.away)} 米`
                : `往${hud.turn.dir > 0 ? '右' : '左'}打，按住 ${driftKey}`}
        </p>
      )}
      <button className="pause" onClick={togglePause}>
        暂停<kbd>Esc</kbd>
      </button>
      {/* 选人卡片出来时让位，免得叠字 */}
      <ul className="seats" hidden={offers.length > 0}>
        {seated.map((p) => (
          <li key={p.habit}>
            <i style={{ background: p.member.color }} />
            {p.member.name}{' '}
            <span>
              {HABITS[p.habit].title}
              {p.level > 1 && ` ${p.level} 级`}
            </span>
          </li>
        ))}
        {activeCombos(seated).map((c) => (
          <li key={c.title} className="combo">
            「{c.title}」
          </li>
        ))}
      </ul>
      {hud.quest && (
        <p
          className={`quest ${hud.quest.done ? 'done' : ''}`}
          style={{ '--c': hud.quest.from.member.color } as React.CSSProperties}
        >
          <span>
            {hud.quest.from.member.name}
            {hud.quest.done ? '很满意' : '让你'}
          </span>
          {hud.quest.text}
          <b className="n">
            {hud.quest.got}/{hud.quest.need}
          </b>
          <i style={{ transform: `scaleX(${hud.quest.got / hud.quest.need})` }} />
        </p>
      )}
      {hud.duel && (
        <div className="duel" style={{ '--c': hud.duel.color } as React.CSSProperties}>
          <b>{hud.duel.name}</b>
          <span className="life" aria-label={`对手还剩 ${hud.duel.hp} 格`}>
            {Array.from({ length: hud.duel.hpMax }, (_, i) => (
              <i key={i} className={i < hud.duel!.hp ? 'ok' : ''} />
            ))}
          </span>
          <span className={hud.duel.boosting ? 'hot' : ''}>
            {hud.duel.boosting ? '喷氮气了' : hud.duel.tag}
          </span>
          {hud.duel.racing ? (
            <>
              <span className={hud.duel.lead >= 0 ? 'up' : 'down'}>
                {hud.duel.lead >= 0 ? '你领先' : '你落后'}{' '}
                <b className="n">{Math.abs(Math.round(hud.duel.lead))}</b> 米
              </span>
              <span>
                终点还有 <b className="n">{Math.round(hud.duel.left)}</b> 米
              </span>
            </>
          ) : (
            <span>
              {hud.duel.ahead ? '在前面' : '在你身后'}{' '}
              <b className="n">{Math.round(Math.max(0, hud.duel.ahead ? -hud.duel.lead : hud.duel.lead))}</b>{' '}
              米，
              {hud.duel.ahead ? '等着你' : '正在追'}
            </span>
          )}
        </div>
      )}
      <Dial />
      <div className="gauge">
        {road !== 'romp' && (
          <div className="armor" aria-label={`车况 ${hud.armor} / ${hud.armorMax}`}>
            <span>车况</span>
            {Array.from({ length: Math.max(hud.armorMax, hud.armor) }, (_, i) => (
              <i key={i} className={i < hud.armor ? 'ok' : ''} />
            ))}
          </div>
        )}
        <div
          className={`nitro ${hud.boosting ? (hud.nitro < CFG.nitro.low ? 'hot low' : 'hot') : hud.nitro >= CFG.nitro.min ? 'ready' : ''}`}
        >
          <i
            style={{
              transform: `scaleX(${hud.nitro / CFG.nitro.max})`,
              background: hud.boosting ? live.flame : undefined,
            }}
          />
          <span>{road === 'romp' ? '无限氮气' : '氮气'}</span>
        </div>
        {road !== 'romp' && (
          <div className={`storm ${danger > 0 ? 'near' : ''}`}>
            <span>
              {hud.engulf > 0
                ? `被沙暴吞没，${Math.max(1, Math.ceil((1 - hud.engulf) * CFG.storm.swallow))} 秒内冲出去`
                : danger > 0.4
                  ? '沙暴贴上来了'
                  : danger > 0
                    ? '沙暴越来越近'
                    : '沙暴在身后'}
            </span>
            <b className="n">{Math.max(0, Math.round(hud.storm))} 米</b>
          </div>
        )}
      </div>
      <Coach />
      <Lesson />
      <Stop />
      {LAB && (
        <div className="sim">
          <span>模拟朋友发请求（氮气剩 {hud.cans} 罐）</span>
          {roster.map((m) => (
            <button
              key={m.id}
              tabIndex={-1}
              style={{ '--c': m.color } as React.CSSProperties}
              onClick={(e) => {
                simulateRequest(m)
                e.currentTarget.blur()
              }}
            >
              {m.name}
            </button>
          ))}
        </div>
      )}
      <div className="popups" aria-live="polite">
        {popups.map((p) => (
          <p
            key={p.id}
            className={p.tone}
            style={{ '--x': `${p.side * 150}px`, color: p.color } as React.CSSProperties}
          >
            {p.text}
          </p>
        ))}
      </div>
      <div className={autoGas ? 'touch' : 'touch pedals'}>
        <button {...steer(-1)} aria-label="向左">
          ←
        </button>
        <button {...steer(1)} aria-label="向右">
          →
        </button>
        <button
          className="brake"
          {...hold(
            () => (live.input.throttle = -1),
            () => (live.input.throttle = rest()),
          )}
        >
          刹车
        </button>
        {!autoGas && (
          <button
            className="gas"
            {...hold(
              () => (live.input.throttle = 1),
              () => {
                if (live.input.throttle > 0) live.input.throttle = 0
              },
            )}
          >
            油门
          </button>
        )}
        <button
          className="hand"
          {...hold(
            () => (live.input.drift = true),
            () => (live.input.drift = false),
          )}
        >
          漂移
        </button>
        <button className="eye" onClick={nextView}>
          视角
        </button>
        <button
          className="go"
          {...hold(
            () => (live.input.boost = true),
            () => (live.input.boost = false),
          )}
        >
          冲刺
        </button>
      </div>
    </div>
  )
}
