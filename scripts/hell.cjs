// 自带的地狱对手：地狱用上、照常记成绩，普通不用。用法同 play.cjs。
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
  const p = await b.newPage({ viewport: { width: 800, height: 720 }, deviceScaleFactor: 0.75 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    },
    run = async (level) => {
      await p.evaluate((level) => {
        document.activeElement?.blur()
        nc.useGame.setState({ level, phase: 'menu' })
      }, level)
      await p.keyboard.press('Enter')
      await p.waitForFunction(() => nc.useGame.getState().phase === 'pick')
      await p.keyboard.press('2')
      await p.waitForFunction(() => nc.useGame.getState().phase === 'run')
    },
    over = () =>
      p.evaluate(() => {
        const s = nc.live.sim
        nc.live.input.throttle = 1
        for (let i = 0; i < 1500 && nc.useGame.getState().phase === 'run'; i++) {
          s.armor = i < 500 ? 9 : 1
          s.storm = i < 500 ? 150 : -200
          if (i >= 500) s.engulf = 1
          nc.advance(0.05)
        }
        return { phase: nc.useGame.getState().phase, trial: nc.useGame.getState().result?.trial }
      })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1'))
  await p.goto('file:///w/dist/index.html#lab')
  await p.waitForFunction(() => window.nc?.useGame.getState().ready)
  await run('hell')
  ok('地狱用上了自带的脑子', await p.evaluate(() => nc.live.sim.brain?.own === true))
  const r = await over()
  ok('照常记成绩', r.phase === 'over' && r.trial === false)
  ok('结算页写的是本机名次', /地狱难度，结算时本机第/.test(await p.locator('.record-rank').innerText()))
  await run('normal')
  ok('普通不用脑子', await p.evaluate(() => nc.live.sim.brain === null))
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 3))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.log(String(e).slice(0, 400))
  process.exit(1)
})
