import { useEffect, useState } from 'react'
import type { Press } from '../game/lesson'
import { REST, leaveLesson, live, startLesson, toMenu, useGame } from '../session'
import { keyName, useKeys } from './keys'
import './lesson.css'

const ARROW = { left: '←', right: '→', up: '↑', down: '↓' } as const,
  BUTTON = { left: '←', right: '→', up: '油门', down: '刹车', drift: '漂移', boost: '冲刺' } as const
const held = (k: Press) => {
  const i = live.input
  return {
    left: i.steer < 0,
    right: i.steer > 0,
    up: i.throttle > 0,
    down: i.throttle < 0,
    drift: !!i.drift,
    boost: i.boost,
  }[k]
}
/** 教程的提示：说一句，画出要按的键，按下就亮。 */
export function Lesson() {
  const lesson = useGame((s) => s.lesson),
    keys = useKeys((s) => s.keys),
    [, redraw] = useState('')
  useEffect(() => {
    if (!lesson) return
    const id = setInterval(() => redraw(lesson.keys.map(held).join()), 50)
    return () => clearInterval(id)
  }, [lesson])
  if (!lesson) return null
  if (lesson.done)
    return (
      <section className="teach end" aria-live="polite">
        <h2>会开了</h2>
        <p>贴着车超、喷氮气撞、过弯漂，连着做，分数越滚越高。沙暴在后面追，太慢会被吞。</p>
        <div className="row">
          <button className="primary" onClick={leaveLesson}>
            上车
          </button>
          <button className="quiet" onClick={() => startLesson()}>
            再来一遍
          </button>
          <button className="quiet" onClick={toMenu}>
            回首页
          </button>
        </div>
      </section>
    )
  const name = (k: Press) => (REST ? BUTTON[k] : k === 'drift' || k === 'boost' ? keyName(keys[k]) : ARROW[k])
  return (
    <section className={`teach ${lesson.good ? 'good' : ''}`} aria-live="polite">
      <small>
        新手教程 {lesson.at + 1}/{lesson.of}，撞不坏
      </small>
      <p>{lesson.text}</p>
      <div className="press">
        {lesson.keys.map((k) => (
          <kbd key={k} className={held(k) ? 'on' : ''}>
            {name(k)}
          </kbd>
        ))}
      </div>
      <button className="skip" tabIndex={-1} onClick={leaveLesson}>
        跳过教程
      </button>
    </section>
  )
}
