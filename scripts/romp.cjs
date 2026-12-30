// 无限氮气：首页点进去，按住空格一直喷；查氮气不掉、不记成绩、再来一把还是它。用法同 play.cjs，后面带目录就存截图，再带 home 只截首页三种尺寸。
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
  const dir = process.argv[2],
    p = await b.newPage({ viewport: { width: 760, height: 428 }, deviceScaleFactor: dir ? 1 : 0.5 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    },
    g = (f) => p.evaluate(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`),
    until = (f) => p.waitForFunction(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`),
    shot = async (n, wait = 600) =>
      dir && (await p.waitForTimeout(wait), await p.screenshot({ path: `${dir}/${n}.png`, timeout: 60000 }))
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  await p.addInitScript(() => {
    localStorage.setItem('nc:lesson', '1')
    localStorage.setItem('nc:quality', 'smooth')
  })
  await p.goto('file:///w/dist/index.html#lab')
  await until('g.ready')
  if (process.argv[3] === 'home') {
    for (const [n, width, height] of [
      ['home', 760, 428],
      ['home-flat', 667, 340],
      ['home-up', 360, 700],
    ]) {
      await p.setViewportSize({ width, height })
      await shot(n)
    }
    await b.close()
    return
  }
  await p.getByRole('button', { name: /^无限氮气/ }).focus()
  await p.keyboard.press('Enter')
  await until("g.phase==='pick'&&g.offers.length===3")
  await p.keyboard.press('1')
  await until("g.phase==='run'")
  ok('进的是无限氮气', await g("s.rules.free&&g.road==='romp'"))
  await p.keyboard.down('Space')
  let low = 100
  for (let n = 0; n < 40; n++) {
    const k = n % 4 < 2 ? 'ArrowLeft' : 'ArrowRight'
    await p.keyboard.down(k)
    await p.evaluate(() => {
      for (let i = 0; i < 12; i++) nc.advance(0.04)
    })
    await p.keyboard.up(k)
    if (n > 3) low = Math.min(low, await g('s.boosting?s.nitro:0'))
    if (n === 14) await shot('run', 3500)
  }
  await p.keyboard.up('Space')
  ok(`一直喷不断，撞飞 ${await g('s.smashed')} 辆`, low === 100 && (await g('s.smashed')) > 3)
  ok('车没坏', await g('s.armor===s.armorMax&&!s.dead'))
  // 直接摆到收费站前，下高速结算。
  await p.evaluate(() => {
    const s = nc.live.sim
    s.dayStart = s.s - s.dayLength + 60
  })
  for (let n = 0; n < 60 && !(await g("g.phase!=='run'||g.offers.length>0")); n++)
    await p.evaluate(() => nc.advance(0.04))
  await until("g.phase==='station'||g.offers.length>0")
  await p
    .getByRole('button', { name: /下高速/ })
    .first()
    .focus()
  await p.keyboard.press('Enter')
  for (let n = 0; n < 200 && !(await g("g.phase==='over'")); n++) {
    await p.evaluate(() => nc.advance(0.04))
    await p.waitForTimeout(50)
  }
  await until("g.phase==='over'")
  await shot('over', 3500)
  ok('结算写明不记成绩', await p.getByText('无限氮气，这把不记成绩').isVisible())
  ok('里程册没进', await g('g.result.trial&&!/romp/.test(JSON.stringify(localStorage))&&g.career.runs===0'))
  await p
    .getByRole('button', { name: /再来一把|再开一把/ })
    .first()
    .focus()
  await p.keyboard.press('Enter')
  await until("g.phase==='pick'")
  ok('再来一把还是无限氮气', (await g('g.road')) === 'romp')
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 3))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => (console.log('出错', e.message.slice(0, 400)), process.exit(1)))
