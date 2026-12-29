// 复盘记录真点一遍：打开开关，开一段，暂停，导出，拆开看里面有没有东西。用法同 play.cjs。
const { chromium } = require('/app/node_modules/playwright')
const { gunzipSync } = require('node:zlib'),
  { readFileSync } = require('node:fs')
;(async () => {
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
  const p = await b.newPage({ viewport: { width: 800, height: 620 }, deviceScaleFactor: 0.75 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    },
    tap = (name) => p.getByRole('button', { name, exact: true }).first().click()
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto('file:///w/dist/index.html#lab')
  await p.waitForFunction(() => window.nc?.useGame.getState().ready)
  await tap('反馈')
  ok('没开过车不能导出', await p.getByRole('button', { name: '导出文件' }).isDisabled())
  await tap('复盘记录')
  ok('开关记住了', (await p.evaluate(() => localStorage.getItem('nc:tape'))) === '1')
  await tap('关闭')
  await p.evaluate(() => {
    document.activeElement?.blur()
    nc.useGame.setState({ level: 'hell' })
  })
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => nc.useGame.getState().offers.length === 3)
  await p.keyboard.press('2')
  await p.waitForFunction(() => nc.useGame.getState().phase === 'run')
  await p.evaluate(() => {
    const s = nc.live.sim
    nc.live.input.throttle = 1
    for (let i = 0; i < 1000; i++) {
      s.armor = 9
      s.storm = 150
      nc.advance(0.05)
    }
  })
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => nc.useGame.getState().paused)
  await p.getByRole('button', { name: /反馈/ }).first().click()
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] })
  ok('反馈文字带上了对手', /对手：\n1\. 第 1 段/.test(await p.locator('.say pre').innerText()))
  const [d] = await Promise.all([p.waitForEvent('download'), tap('导出文件')])
  const raw = readFileSync(await d.path()),
    t = JSON.parse(gunzipSync(raw).toString())
  console.log(d.suggestedFilename(), raw.length, '字节，', t.me.length, '次记录，', t.who.length, '个对手')
  ok(
    '文件拆得开，记录齐全',
    t.level === '地狱' && t.me.length > 200 && t.who.length > 0 && t.events.length > 0,
  )
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 3))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.log(String(e).slice(0, 400))
  process.exit(1)
})
