import { useState } from 'react'
import { send, uploadUrl } from '../upload'

/** 一键上传，传完把编号留在按钮上。 */
export function Send({ text, className, label }: { text: () => string; className: string; label: string }) {
  const [busy, setBusy] = useState(false),
    [got, setGot] = useState<Awaited<ReturnType<typeof send>> | null>(null)
  if (!uploadUrl()) return null
  const done = got && 'id' in got
  return (
    <>
      <button
        className={className}
        disabled={busy || !!done}
        onClick={() => {
          setBusy(true)
          void send(text()).then((r) => {
            setGot(r)
            setBusy(false)
          })
        }}
      >
        {busy ? '正在传' : done ? `传好了，编号 ${got.id}` : label}
      </button>
      {got && 'why' in got && !busy && <span role="status">{got.why}</span>}
    </>
  )
}
