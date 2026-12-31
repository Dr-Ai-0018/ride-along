// 一键上传真点一遍：开一把，结算页传一次，反馈里写一句再传一次，看收到的包。用法同 play.cjs。
const { chromium } = require('/app/node_modules/playwright')
const { gunzipSync } = require('node:zlib'),
  { readFileSync } = require('node:fs'),
  { createServer } = require('node:http')
;(async () => {
  const got = [],
    html = readFileSync('/w/dist/index.html', 'utf8').replace(
      'name="road-upload" content=""',
      'name="road-upload" content="/upload"',
    )
  let down = false
  const site = createServer((q, r) => {
    if (q.url !== '/upload') return r.writeHead(200, { 'content-type': 'text/html' }).end(html)
    const parts = []
    q.on('data', (x) => parts.push(x)).on('end', () => {
      if (down) return r.writeHead(429).end()
      got.push(JSON.parse(gunzipSync(Buffer.concat(parts)).toString()))
      r.writeHead(201, { 'content-type': 'application/json' }).end('{"id":"K7Q2"}')
    })
  })
  await new Promise((ok) => site.listen(8080, '127.0.0.1', ok))
  const b = await chromium.launch({
    executablePath: chromium.executablePath(),
    args: [
      '--no-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  })
  const p = await b.newPage({ viewport: { width: 800, height: 720 }, deviceScaleFactor: 0.75 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    }
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  await p.addInitScript(() => {
    localStorage.setItem('nc:lesson', '1')
    localStorage.setItem('nc:tape', '1')
  })
  await p.goto('http://127.0.0.1:8080/#lab')
  await p.waitForFunction(() => window.nc?.useGame.getState().ready)
  await p.evaluate(() => nc.useGame.setState({ level: 'hell' }))
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => nc.useGame.getState().offers.length === 3)
  await p.keyboard.press('2')
  await p.waitForFunction(() => nc.useGame.getState().phase === 'run')
  await p.evaluate(() => {
    const s = nc.live.sim
    nc.live.input.throttle = 1
    for (let i = 0; i < 600; i++) {
      s.armor = 9
      s.storm = 150
      nc.advance(0.05)
    }
    for (let i = 0; i < 900 && nc.useGame.getState().phase === 'run'; i++) {
      s.storm = 0
      nc.advance(0.05)
    }
  })
  await p.waitForFunction(() => nc.useGame.getState().phase === 'over')
  await p.getByRole('button', { name: '上传这把' }).click()
  await p.getByRole('button', { name: '传好了，编号 K7Q2' }).waitFor()
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}-over.png` })
  ok('结算页传到了，带着复盘', got[0]?.tape?.level === '地狱' && got[0].tape.me.length > 200)
  await p.getByRole('button', { name: '反馈', exact: true }).first().click()
  await p.locator('.say textarea').fill('她掉队了')
  down = true
  await p.getByRole('button', { name: '上传', exact: true }).click()
  await p.getByText('传得太勤了').waitFor()
  ok('没传成会说原因', true)
  down = false
  await p.getByRole('button', { name: '上传', exact: true }).click()
  await p.locator('.say').getByRole('button', { name: '传好了，编号 K7Q2' }).waitFor()
  if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}-say.png` })
  ok('写的那句也传到了', got[1]?.text.includes('她掉队了') && !!got[1].tape)
  await b.close()
  site.close()
  console.log('问题', bad.length, bad.slice(0, 3))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.log(String(e).slice(0, 400))
  process.exit(1)
})
