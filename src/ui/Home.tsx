import { useEffect, type ReactNode } from 'react'
import { REST, setVehicle, showWall, begin, startLesson, useGame } from '../session'
import { sourceUrl } from '../bridge/link'
import { sound } from '../audio'
import { DIFFICULTY } from '../game/difficulty'
import { bestAt, type Road } from '../game/stats'
import { useRecords } from '../records'
import { BrainPick, GearboxPick, HelpPick, LevelPick, SkyPick, TyrePick, VehiclePick } from './KeyPanel'
import { QualityPick } from './Say'
import { keyName, useKeys } from './keys'
import './home.css'

const num = (n: number) => Math.round(n).toLocaleString('en-US')
export type Panel = 'keys' | 'tune' | 'records' | 'medals' | 'say' | null

/** 首页只留一件事：上车。其余的都收进下面一行。 */
export function Home({ open }: { open: (p: Panel) => void }) {
  const { ready, vehicle, career, real, level, autoGas } = useGame(),
    best = useRecords((s) => bestAt(level, s.runs)),
    keys = useKeys((s) => s.keys),
    today = new Date(),
    source = sourceUrl(),
    go = (road: Road) => {
      sound.start()
      begin(road)
    }
  return (
    <main className="home">
      <h1>捎我一程</h1>
      <p className="hook">深夜出发，捎上朋友，赶在沙暴前头看见日出。</p>
      <div className="go">
        <button className="primary" disabled={!ready} onClick={() => go('free')}>
          {ready ? '上车' : '加载中…'}
        </button>
        <button className="daily" disabled={!ready} onClick={() => go('daily')}>
          <b>今日之路</b>
          <span>
            {today.getMonth() + 1} 月 {today.getDate()} 日，普通难度，所有人的路线一样
          </span>
        </button>
        <button className="daily" disabled={!ready} onClick={() => go('romp')}>
          <b>无限氮气</b>
          <span>喷不完，撞不坏，大货车也能撞飞，不记成绩</span>
        </button>
      </div>
      {career.runs === 0 ? (
        <p className="first">
          {REST ? (
            `左手转向，右手漂移和冲刺，${autoGas ? '油门自动' : '油门在右下角'}`
          ) : (
            <>
              <kbd>←</kbd>
              <kbd>→</kbd> 换道　<kbd>{keyName(keys.boost)}</kbd> 喷氮气　第一次上车先教你开
            </>
          )}
        </p>
      ) : (
        <p className="first">
          {DIFFICULTY[level].name}最好成绩 <b className="n">{num(best)}</b>　开过{' '}
          <b className="n">{num(career.km)}</b> 公里　看过 <b className="n">{career.sunrises}</b> 次日出
        </p>
      )}
      <nav>
        <button onClick={() => setVehicle(vehicle === 'fuel' ? 'electric' : 'fuel')}>
          {vehicle === 'fuel' ? '油车' : '电车'} <i>换一辆</i>
        </button>
        <button onClick={() => open('tune')}>
          难度 <i>{DIFFICULTY[level].name}</i>
        </button>
        <button onClick={() => open('tune')}>调车</button>
        <button onClick={() => open('records')}>里程册</button>
        <button onClick={() => open('medals')}>成就</button>
        <button onClick={showWall}>大屏</button>
        <button
          disabled={!ready}
          onClick={() => {
            sound.start()
            startLesson()
          }}
        >
          新手教程
        </button>
        <button onClick={() => open('say')}>反馈</button>
      </nav>
      <p className="credit">
        {real ? '路况来自你这周的用量。' : '试玩版，人和用量都是虚构的。'}车模 CarConcept © DGG，CC BY
        4.0，有改动；路面与光照素材 Poly Haven。
        {source && (
          <a href={source} target="_blank" rel="noreferrer">
            源码（AGPL-3.0）
          </a>
        )}
      </p>
    </main>
  )
}
const Rule = ({ k, children }: { k: string; children: ReactNode }) => (
  <>
    <dt>{k}</dt>
    <dd>{children}</dd>
  </>
)
export function Tune({ onClose, openKeys }: { onClose: () => void; openKeys: () => void }) {
  const { gearbox, vehicle, level, autoGas } = useGame(),
    keys = useKeys((s) => s.keys)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose()
      // 开着设置时回车不能直接开局
      else if (e.code !== 'Enter' || e.target instanceof HTMLButtonElement) return
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', on, true)
    return () => removeEventListener('keydown', on, true)
  }, [onClose])
  return (
    <main className="sheet tune">
      <h1>调车</h1>
      <LevelPick />
      <HelpPick />
      <VehiclePick />
      <GearboxPick />
      <TyrePick />
      <BrainPick />
      <SkyPick />
      <QualityPick />
      <dl className="keys">
        <Rule k="← →">换道，贴着车超过去攒氮气</Rule>
        {REST ? (
          <Rule k={autoGas ? '刹车' : '油门'}>
            {autoGas ? '松开会自动加速，太慢会被沙暴追上' : '右下角按住油门，太慢会被沙暴追上'}
          </Rule>
        ) : (
          <Rule k="↑ ↓">
            {DIFFICULTY[level].coast === null
              ? '油门、刹车，太慢会被沙暴追上'
              : `油门按得越久越深，${DIFFICULTY[level].coast ? '松手掉速' : '松手会一直滑到停'}`}
          </Rule>
        )}
        <Rule k={REST ? '漂移' : keyName(keys.drift)}>进弯打方向时按住漂移，出弯会加速</Rule>
        <Rule k={REST ? '冲刺' : keyName(keys.boost)}>按住喷氮气，能撞飞小车；金色出租车最值钱</Rule>
        <Rule k={REST ? '视角' : keyName(keys.view)}>换视角：车后、车内、车头</Rule>
        {!REST && vehicle === 'fuel' && gearbox !== 'auto' && (
          <Rule k={`${keyName(keys.gearUp)} ${keyName(keys.gearDown)}`}>
            升挡、降挡{gearbox === 'manual' && `，先按住 ${keyName(keys.clutch)} 踩离合`}
          </Rule>
        )}
        <Rule k="06:00">日出修一格车，补满氮气。清晨和傍晚得分 ×1.3</Rule>
      </dl>
      <div className="row">
        <button className="primary" autoFocus onClick={onClose}>
          好了
        </button>
        <button className="quiet rekey" onClick={openKeys}>
          改按键
        </button>
      </div>
    </main>
  )
}
