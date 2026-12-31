// 收反馈的小服务，不装别的包。node server/upload.mjs，前面放 nginx，见 README。
// 游戏发来一个 gzip 包：{ format: 'ride-report', version: 1, text, tape }。原样存成文件，回一个编号。
import { randomInt } from 'node:crypto'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'

const open = promisify(gunzip),
  LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

/** 最大一个包、解开后最大多少、整个文件夹最多多少字节和多少份。 */
export const LIMITS = { pack: 1_000_000, full: 24_000_000, room: 500_000_000, files: 3000 }

function read(req, most) {
  return new Promise((ok, no) => {
    const parts = []
    let n = 0
    req.on('data', (b) => {
      n += b.length
      if (n <= most) parts.push(b)
    })
    req.on('end', () => (n > most ? ok(null) : ok(Buffer.concat(parts))))
    req.on('error', no)
    req.on('aborted', () => no(new Error('断开了')))
  })
}
async function check(pack, limits) {
  try {
    const d = JSON.parse((await open(pack, { maxOutputLength: limits.full })).toString())
    return (
      d?.format === 'ride-report' && d.version === 1 && typeof d.text === 'string' && d.text.length < 20000
    )
  } catch {
    return false
  }
}
async function full(dir, limits) {
  const names = await readdir(dir)
  if (names.length >= limits.files) return true
  let n = 0
  for (const f of names) n += (await stat(join(dir, f))).size
  return n >= limits.room
}

export function upload(dir, limits = LIMITS) {
  let turn = Promise.resolve()
  const take = async (req) => {
    if (req.method !== 'POST') return [405]
    // 这个类型会让浏览器先来问一声，别的网站发不过来
    if (req.headers['content-type'] !== 'application/gzip') return [415]
    if (+(req.headers['content-length'] ?? 0) > limits.pack) return [413]
    const pack = await read(req, limits.pack)
    if (!pack) return [413]
    if (!(await check(pack, limits))) return [400]
    await mkdir(dir, { recursive: true })
    if (await full(dir, limits)) return [507]
    const id = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''),
      at = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
    await writeFile(join(dir, `${at}-${id}.json.gz`), pack, { flag: 'wx', mode: 0o600 })
    return [201, id]
  }
  return createServer((req, res) => {
    // 一个一个来，解压占内存
    turn = turn.then(async () => {
      const [code, id] = await take(req).catch((e) => {
        console.error(e.message)
        return [500]
      })
      res.writeHead(code, { 'content-type': 'application/json', connection: 'close' })
      res.end(JSON.stringify(id ? { id } : {}))
    })
  }).setTimeout(20_000)
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const dir = process.env.UPLOAD_DIR ?? 'uploads',
    port = +(process.env.PORT ?? 8797)
  upload(dir).listen(port, '127.0.0.1', () => console.log(`在 127.0.0.1:${port} 收，存到 ${dir}`))
}
