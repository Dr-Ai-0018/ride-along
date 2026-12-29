// 首页各入口真点一遍，并确认换路时叠化层拍到了画面。用法同 play.cjs。
const { chromium } = require('/app/node_modules/playwright')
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
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }),
    bad = []
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  const ok = (what, yes) => {
      console.log(yes ? '通过' : '不对', what)
      if (!yes) bad.push(what)
    },
    phase = (v) => p.waitForFunction((v) => window.nc.useGame.getState().phase === v, v),
    tap = (name) => p.getByRole('button', { name }).first().click()
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto('file:///w/dist/index.html#lab')
  await p.waitForFunction(() => window.nc?.useGame.getState().ready)
  await p.evaluate(() => (window.ncStill = true))
  await tap('里程册')
  await p.getByRole('dialog').waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({ state: 'detached' })
  ok('里程册能开能关', true)
  await tap('大屏')
  await phase('wall')
  const lit = (q) =>
    p.evaluate((q) => {
      const c = document.querySelector(q),
        s = document.createElement('canvas')
      s.width = s.height = 40
      const x = s.getContext('2d')
      x.drawImage(c, 0, 0, 40, 40)
      return x.getImageData(0, 0, 40, 40).data.reduce((n, v, i) => n + (i % 4 < 3 && v > 24 ? 1 : 0), 0)
    }, q)
  ok('叠化层拍到了上一帧', (await lit('.still')) > 600)
  ok('大屏的城画出来了', (await lit('.city')) > 20)
  await p.keyboard.press('Escape')
  await phase('menu')
  await tap(/今日之路/)
  await phase('pick')
  const seed = await p.evaluate(() => [window.nc.live.sim.seed, window.nc.useGame.getState().road])
  ok(`今日之路 ${seed}`, seed[1] === 'daily' && seed[0] > 20260000)
  await p.keyboard.press('1')
  await phase('run')
  ok('选人后上路', true)
  console.log('问题', bad.length, bad.slice(0, 3))
  await b.close()
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.error(e.message.slice(0, 600))
  process.exit(1)
})
