import { useEffect, useRef, useState } from 'react'
import { report } from '../feedback'
import { QUALITY, setQuality, usePerf } from '../perf'
import { copy } from './copy'
import './say.css'

export function QualityPick() {
  const quality = usePerf((s) => s.quality)
  return (
    <div className="gearbox quality" role="group" aria-label="画质">
      {QUALITY.map((q) => (
        <button key={q.id} aria-pressed={quality === q.id} onClick={() => setQuality(q.id)}>
          {q.name}
        </button>
      ))}
      <span>{QUALITY.find((q) => q.id === quality)!.how}</span>
    </div>
  )
}

/** 写一句，连设备和帧率一起复制。要发出去的字全摆在下面，不自动上传。 */
export function Say({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null),
    [words, setWords] = useState(''),
    [done, setDone] = useState<boolean | null>(null),
    text = report(words)
  useEffect(() => box.current?.showModal(), [])
  return (
    <dialog
      ref={box}
      className="say"
      aria-labelledby="say-title"
      onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()} // 打字时别把车开走
    >
      <h2 id="say-title">反馈</h2>
      <textarea
        value={words}
        maxLength={300}
        rows={3}
        aria-label="哪里不对劲"
        placeholder="哪里卡、哪里别扭、想要什么"
        onChange={(e) => {
          setWords(e.target.value)
          setDone(null)
        }}
      />
      <pre>{text}</pre>
      <div className="row">
        <button className="primary" onClick={() => void copy(text, box.current!).then(setDone)}>
          {done ? '复制好了' : '复制'}
        </button>
        <button className="quiet" onClick={() => box.current?.close()}>
          关闭
        </button>
        <span role="status">
          {done === null ? '复制后粘到群里' : done ? '去群里粘贴' : '没复制成，长按上面的字自己选'}
        </span>
      </div>
    </dialog>
  )
}
