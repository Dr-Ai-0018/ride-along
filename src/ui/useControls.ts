import { useEffect } from 'react'
import { sound } from '../audio'
import {
  aim,
  begin,
  leaveLesson,
  choose,
  rest,
  letGo,
  live,
  nextView,
  toMenu,
  toggleMute,
  togglePause,
  useGame,
} from '../session'
import { ACTIONS, norm, useKeys, type Action } from './keys'

export function useControls() {
  useEffect(() => {
    const down = new Set<string>(),
      any = (id: Action) => {
        const a = ACTIONS.find((x) => x.id === id)!,
          { keys, wasd } = useKeys.getState()
        if (!('also' in a)) return down.has(keys[id])
        return down.has(a.also) || (wasd && down.has(keys[id]))
      }
    const sync = () => {
      const i = live.input
      i.steer = (any('right') ? 1 : 0) - (any('left') ? 1 : 0)
      i.throttle = any('down') ? -1 : any('up') ? 1 : rest()
      i.boost = any('boost')
      i.drift = any('drift')
      i.handbrake = any('handbrake')
      i.clutch = live.sim.vehicle === 'fuel' && useGame.getState().gearbox === 'manual' && any('clutch')
    }
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    const press = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return
      const { phase, offers, ready } = useGame.getState(),
        onButton = e.target instanceof HTMLButtonElement,
        code = norm(e.code),
        driving = (phase === 'run' || phase === 'station') && !useGame.getState().paused,
        { keys } = useKeys.getState(),
        { wasd } = useKeys.getState(),
        near = driving && phase === 'run' && offers.length > 0,
        mine = ACTIONS.some((a) =>
          'also' in a ? a.also === code || (wasd && keys[a.id] === code) : keys[a.id] === code,
        )
      if (mine && driving) e.preventDefault()
      if (e.repeat) return
      sound.start()
      // 按着键跨过结算、选人时，新的一局从松手开始
      down.add(code)
      sync()
      if (e.code === 'KeyM') toggleMute()
      if (driving && (code === keys.gearUp || code === keys.gearDown)) {
        live.sim.clutch = !!live.input.clutch
        live.sim.shift(code === keys.gearUp ? 1 : -1)
      }
      if (driving && code === keys.view) nextView()
      if ((phase === 'run' || phase === 'station') && (e.code === 'Escape' || e.code === 'KeyP'))
        togglePause()
      if (phase === 'pick' && e.code === 'Escape') toMenu()
      if (ready && (phase === 'menu' || phase === 'over') && e.code === 'Enter' && !onButton)
        begin(useGame.getState().road)
      if (driving && useGame.getState().lesson?.done && e.code === 'Enter' && !onButton) leaveLesson()
      if (phase === 'pick' || (phase === 'station' && driving) || near) {
        const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1],
          o = offers[Number(n) - 1]
        if (phase === 'pick') {
          if (o) choose(o)
        } else if (o || n === '0') aim(o ?? 'exit')
      }
    }
    const release = (e: KeyboardEvent) => {
      down.delete(norm(e.code))
      sync()
    }
    // 切走窗口就自动暂停，等 AI 回复时来回切也不会莫名撞车。
    const blur = () => {
      down.clear()
      letGo()
      const g = useGame.getState()
      if ((g.phase === 'run' || g.phase === 'station') && !g.paused) togglePause()
    }
    addEventListener('keydown', press)
    addEventListener('keyup', release)
    addEventListener('blur', blur)
    document.addEventListener('visibilitychange', blur)
    return () => {
      removeEventListener('keydown', press)
      removeEventListener('keyup', release)
      removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', blur)
    }
  }, [])
}
