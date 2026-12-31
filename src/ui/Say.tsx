import { useEffect, useRef, useState } from 'react'
import { VERSION, report } from '../feedback'
import { QUALITY, setQuality, usePerf } from '../perf'
import { exportTape, setTape, taped, useTape } from '../tape'
import { Send } from './Send'
import { copy } from './copy'
import { uploadUrl } from '../upload'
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

/** 写一句，连设备和帧率一起复制。要发出去的字全摆在下面，点了上传才发。 */
export function Say({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null),
    [words, setWords] = useState(''),
    [done, setDone] = useState<boolean | null>(null),
    on = useTape((s) => s.on),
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
      <div className="gearbox tape" role="group" aria-label="复盘记录">
        <button aria-pressed={on} onClick={() => setTape(!on)}>
          复盘记录
        </button>
        <button disabled={!taped()} onClick={() => void exportTape(VERSION)}>
          导出文件
        </button>
        <span>
          {taped()
            ? '最近一把的走位、车速、氮气和对手的招，存成一个文件'
            : on
              ? '开着，下一把开始记，关掉页面就没了'
              : '记下走位和对手的招，留在本机，点上传才发出去'}
        </span>
      </div>
      <pre>{text}</pre>
      <div className="row">
        <button className="primary" onClick={() => void copy(text, box.current!).then(setDone)}>
          {done ? '复制好了' : '复制'}
        </button>
        <Send key={words} className="quiet" label="上传" text={() => text} />
        <button className="quiet" onClick={() => box.current?.close()}>
          关闭
        </button>
        <span role="status">
          {done === null
            ? uploadUrl()
              ? (taped() ? '上传会带上复盘，' : '点上传发给我们，') + '或者复制后粘到群里'
              : '复制后粘到群里'
            : done
              ? '去群里粘贴'
              : '没复制成，长按上面的字自己选'}
        </span>
      </div>
    </dialog>
  )
}
