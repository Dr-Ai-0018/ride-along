import { DIFFICULTY, difficulties, pedalOf } from '../game/difficulty'
import { useEffect, useState } from 'react'
import { WEATHER, WEATHERS, weatherName } from '../game/weather'
import {
  GEARBOX,
  REST,
  setAutoGas,
  setEase,
  setTyre,
  installBrain,
  removeBrain,
  setLevel,
  setVehicle,
  setGearbox,
  setWeather,
  useGame,
} from '../session'
import { ACTIONS, keyName, rebind, resetKeys, setWasd, useKeys } from './keys'

export function LevelPick() {
  const { level, autoGas } = useGame()
  return (
    <div className="gearbox level" role="group" aria-label="难度">
      {difficulties.map((d) => (
        <button key={d} aria-pressed={level === d} onClick={() => setLevel(d)}>
          {DIFFICULTY[d].name}
        </button>
      ))}
      <span>
        到手分 ×{DIFFICULTY[level].rate}。{DIFFICULTY[level].how}
        {DIFFICULTY[level].coast !== null &&
          `；${autoGas ? '自动油门开着，不用一直踩' : pedalOf(DIFFICULTY[level])}`}
      </span>
    </div>
  )
}

/** 驾驶辅助，和难度分开选，哪档都能开。 */
export function HelpPick() {
  const { autoGas, ease, level } = useGame()
  return (
    <div className="gearbox help" role="group" aria-label="辅助">
      <button aria-pressed={autoGas} onClick={() => setAutoGas(!autoGas)}>
        自动油门
      </button>
      <button aria-pressed={ease} onClick={() => setEase(!ease)}>
        入弯减速
      </button>
      <span>
        {autoGas
          ? `松手也一直踩着油门${DIFFICULTY[level].coast !== null ? '，得分 ×0.9' : ''}`
          : REST
            ? '右下角自己按油门'
            : '油门自己按'}
        {ease ? '；急弯前自动收油点刹，漂移和喷氮气时不管' : '；急弯自己减速'}
        {ease ? '，得分 ×0.9' : ''}
      </span>
    </div>
  )
}

/** 轮胎手感：原版，或者还在调的试车版。 */
export function TyrePick() {
  const tyre = useGame((s) => s.tyre)
  return (
    <div className="gearbox tyre" role="group" aria-label="轮胎">
      <button aria-pressed={!tyre} onClick={() => setTyre(false)}>
        原版轮胎
      </button>
      <button aria-pressed={tyre} onClick={() => setTyre(true)}>
        轮胎试车版
      </button>
      <span>
        {tyre ? '急弯踩满油会推出去，松油车头收回来；雨雪给油太猛会甩尾。不记成绩' : '一直以来的手感'}
      </span>
    </div>
  )
}

/** 装练好的对手脑子，做训练的人用：网址后面加 #train 才看得见，装了就一直看得见，好卸掉。 */
export function BrainPick() {
  const { brain, level } = useGame(),
    [wrong, setWrong] = useState<string | null>(null)
  if (!brain && location.hash !== '#train') return null
  return (
    <div className="gearbox brain" role="group" aria-label="对手脑子">
      <button aria-pressed={!brain} onClick={removeBrain}>
        自带的对手
      </button>
      <label className={brain ? 'on' : ''}>
        {brain ? '换一份脑子' : '装练好的脑子'}
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const input = e.currentTarget,
              file = input.files?.[0]
            if (!file) return
            setWrong(file.size > 4_000_000 ? '文件太大了' : installBrain(await file.text()))
            input.value = ''
          }}
        />
      </label>
      <span role="status">
        {wrong
          ? `没装上：${wrong}`
          : brain
            ? `${brain.name || '没起名的脑子'}，下一把生效，不记成绩${DIFFICULTY[level].tame ? '。这个难度的对手不撞人，用不上' : ''}`
            : '从文件装，下一把生效，不记成绩。自带的照常记'}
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
  const { keys, listening, wasd } = useKeys(),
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
      <div className="gearbox wasd" role="group" aria-label="字母键开车">
        <button aria-pressed={wasd} onClick={() => setWasd(!wasd)}>
          WASD 开车
        </button>
        <span>{wasd ? '方向键和字母键都能开，字母可以改' : '现在用方向键开车'}</span>
      </div>
      <ul>
        {actions.map((a) => (
          <li key={a.id}>
            <button
              aria-pressed={listening === a.id}
              disabled={'also' in a && !wasd}
              onClick={() => {
                setBad(false)
                useKeys.setState({ listening: a.id })
              }}
            >
              <span>{a.name}</span>
              {(!('also' in a) || wasd) && <kbd>{listening === a.id ? '…' : keyName(keys[a.id])}</kbd>}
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
