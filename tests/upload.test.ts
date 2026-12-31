// @ts-expect-error 没装 node 的类型
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
// @ts-expect-error 同上
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, expect, it } from 'vitest'
// @ts-expect-error 纯 js 的小服务
import { LIMITS, upload } from '../server/upload.mjs'

const dir: string = mkdtempSync('/tmp/ride-upload-'),
  servers: { close: () => void }[] = [],
  start = (limits: object) =>
    new Promise<string>((ok) => {
      const s = upload(dir, { ...LIMITS, ...limits })
      servers.push(s)
      s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/upload`))
    })
let url = ''
beforeAll(async () => {
  url = await start({ pack: 5000, full: 50000, files: 2 })
})
afterAll(() => servers.forEach((s) => s.close()))
const post = (body: BodyInit, type = 'application/gzip') =>
    fetch(url, { method: 'POST', body, headers: { 'content-type': type } }),
  pack = (x: unknown) => gzipSync(JSON.stringify(x)) as BodyInit,
  good = { format: 'ride-report', version: 1, text: '挺好玩', tape: { me: [[1, 2]] } }

it('收下一份，原样存着，回编号', async () => {
  const r = await post(pack(good)),
    { id } = await r.json(),
    names: string[] = readdirSync(dir)
  expect(r.status).toBe(201)
  expect(id).toMatch(/^[2-9A-Z]{4}$/)
  expect(names).toHaveLength(1)
  expect(names[0]).toMatch(new RegExp(`^\\d{8}-\\d{6}-${id}\\.json\\.gz$`))
  expect(new Uint8Array(readFileSync(`${dir}/${names[0]}`))).toEqual(
    new Uint8Array(gzipSync(JSON.stringify(good))),
  )
})
it('不认识的一概不收', async () => {
  expect((await fetch(url)).status).toBe(405)
  expect((await post(pack(good), 'text/plain')).status).toBe(415)
  expect((await post('乱写的')).status).toBe(400)
  expect((await post(pack({ ...good, format: '别的' }))).status).toBe(400)
  expect((await post(new Uint8Array(6000))).status).toBe(413)
  expect((await post(pack({ ...good, text: 'a', tape: '0'.repeat(200000) }))).status).toBe(400) // 解开太大
  expect(readdirSync(dir)).toHaveLength(1)
})
it('满了就不再收', async () => {
  expect((await post(pack(good))).status).toBe(201)
  expect((await post(pack(good))).status).toBe(507)
  expect(readdirSync(dir)).toHaveLength(2)
})
