import { VERSION } from './feedback'
import { reel, squeeze, taped } from './tape'

const page = typeof document === 'undefined' ? null : document
/** 收反馈的地址，部署时写在 <meta name="road-upload"> 里。没填就没有上传按钮。 */
export const uploadUrl = () => {
  const v = page?.querySelector<HTMLMetaElement>('meta[name="road-upload"]')?.content.trim() ?? ''
  return /^(\/|https:\/\/)/.test(v) && typeof CompressionStream !== 'undefined' ? v : null
}
const WHY: Record<number, string> = {
  413: '这把太长，传不了，先导出文件',
  429: '传得太勤了，过一分钟再试',
  507: '那边存满了，先导出文件',
}
/** 点了按钮才会走到这里。成了给编号，没成给一句原因。 */
export async function send(text: string): Promise<{ id: string } | { why: string }> {
  try {
    const body = await squeeze({
        format: 'ride-report',
        version: 1,
        text,
        tape: taped() ? reel(VERSION) : null,
      }),
      r = await fetch(uploadUrl()!, {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/gzip' },
        credentials: 'omit',
        signal: AbortSignal.timeout(30000),
      })
    if (!r.ok) return { why: WHY[r.status] ?? `没传成（${r.status}），再点一次试试` }
    const { id } = (await r.json()) as { id?: unknown }
    return typeof id === 'string' ? { id: id.slice(0, 12) } : { why: '那边没回编号，再点一次试试' }
  } catch {
    return { why: '没连上，再点一次试试' }
  }
}
