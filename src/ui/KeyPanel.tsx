import { DIFFICULTY, difficulties, pedalOf } from '../game/difficulty'
import { useEffect, useState } from 'react'
import { WEATHER, WEATHERS, weatherName } from '../game/weather'
import { GEARBOX, REST, setLevel, setVehicle, setGearbox, setWeather, useGame } from '../session'
import { ACTIONS, keyName, rebind, resetKeys, useKeys } from './keys'

export function LevelPick() {
  const level = useGame((s) => s.level)
  return (
    <div className="gearbox level" role="group" aria-label="难度">
      {difficulties.map((d) => (
        <button key={d} aria-pressed={level === d} onClick={() => setLevel(d)}>
          {DIFFICULTY[d].name}
        </button>
      ))}
      <span>
        {DIFFICULTY[level].how}
        {DIFFICULTY[level].coast !== null && `；${REST ? '触屏上油门自动' : pedalOf(DIFFICULTY[level])}`}
      </span>
    </div>
  )
}

export function VehiclePick() {
  const vehicle = useGame((s) => s.vehicle)
  return (
    <div className="gearbox vehicle" role="group" aria-label="车型">
      <button aria-pressed={vehicle === 'fuel'} onClick={() => setVehicle('fuel')}>
        油车
      </button>
      <button aria-pressed={vehicle === 'electric'} onClick={() => setVehicle('electric')}>
        电车
      </button>
      <span>
        {vehicle === 'fuel'
          ? REST
            ? '高速有后劲'
            : '高速有后劲，手动升挡能拿奖励'
          : REST
            ? '刹车、漂移回电，满电或出弯松手就弹射'
            : '松油、刹车、漂移回电，满电或出弯给油就弹射'}
      </span>
    </div>
  )
}

export function GearboxPick() {
  const { gearbox, vehicle } = useGame()
  if (vehicle === 'electric') return null
  return (
    <div className="gearbox" role="group" aria-label="变速箱">
      {GEARBOX.map((g) => (
        <button key={g.id} aria-pressed={gearbox === g.id} onClick={() => setGearbox(g.id)}>
          {g.name}
        </button>
      ))}
      <span>{GEARBOX.find((g) => g.id === gearbox)?.how}</span>
    </div>
  )
}
export function SkyPick() {
  const weather = useGame((s) => s.weather)
  const clock = useGame((s) => s.hud.clock)
  return (
    <div className="gearbox sky" role="group" aria-label="天气">
      <button aria-pressed={weather === 'auto'} onClick={() => setWeather('auto')}>
        天气随机
      </button>
      {WEATHERS.map((w) => (
        <button key={w} aria-pressed={weather === w} onClick={() => setWeather(w)}>
          {weatherName(w, clock)}
        </button>
      ))}
      <span>
        {weather === 'auto'
          ? '天气沿途会变，收费站显示下一段的天气'
          : `${WEATHER[weather].tip}${WEATHER[weather].sky.bonus > 1 ? `，得分 ×${WEATHER[weather].sky.bonus}` : ''}`}
      </span>
    </div>
  )
}
/** 点一行再按新键。撞键会自动对调。 */
export function KeyPanel({ onClose }: { onClose: () => void }) {
  const electric = useGame((s) => s.vehicle === 'electric')
  const actions = electric ? ACTIONS.filter((a) => !['gearUp', 'gearDown', 'clutch'].includes(a.id)) : ACTIONS
  const { keys, listening } = useKeys(),
    [bad, setBad] = useState(false)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const id = useKeys.getState().listening
      if (!id && e.code !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.code === 'Escape') {
        if (id) useKeys.setState({ listening: null })
        else onClose()
        return
      }
      if (!e.repeat) setBad(!rebind(id!, e.code))
    }
    addEventListener('keydown', on, true)
    return () => {
      removeEventListener('keydown', on, true)
      useKeys.setState({ listening: null })
    }
  }, [onClose])
  return (
    <main className="sheet keypanel">
      <h1>按键</h1>
      <p className="lead">
        {bad
          ? '这个键留给系统用了，换一个试试。'
          : listening
            ? '按下想用的键，Esc 取消。'
            : '点一项，再按新键。和别的键重复时会自动对调。'}
      </p>
      <ul>
        {actions.map((a) => (
          <li key={a.id}>
            <button
              aria-pressed={listening === a.id}
              onClick={() => {
                setBad(false)
                useKeys.setState({ listening: a.id })
              }}
            >
              <span>{a.name}</span>
              <kbd>{listening === a.id ? '…' : keyName(keys[a.id])}</kbd>
              {'also' in a && (
                <kbd>{{ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' }[a.also]}</kbd>
              )}
            </button>
          </li>
        ))}
      </ul>
      <div className="row">
        <button className="primary" onClick={onClose}>
          好了
        </button>
        <button className="quiet" onClick={resetKeys}>
          恢复默认
        </button>
      </div>
      <p className="fine">Esc 或 P 暂停，M 静音，这几个固定不变。</p>
    </main>
  )
}
