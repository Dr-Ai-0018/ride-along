// 装对手脑子：平时看不见，#train 才有；坏文件说清楚，好文件装上能开、不记成绩、能卸。用法同 play.cjs。
const { chromium } = require('/app/node_modules/playwright')
const make = (inputs, outputs) => ({
  format: 'ride-brain',
  version: 1,
  name: '检查用的脑子',
  layers: [{ inputs, outputs, w: Array(inputs * outputs).fill(0.01), b: Array(outputs).fill(0) }],
})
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
    p = await b.newPage({ viewport: { width: 760, height: 620 }, deviceScaleFactor: dir ? 1 : 0.5 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    },
    press = async (name) => {
      await p.getByRole('button', { name }).first().focus()
      await p.keyboard.press('Enter')
    },
    give = (f) =>
      p.locator('.brain input').setInputFiles({
        name: 'x.json',
        mimeType: 'application/json',
        buffer: Buffer.from(typeof f === 'string' ? f : JSON.stringify(f)),
      })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  await p.addInitScript(() => {
    if (location.href === 'about:blank') return
    localStorage.setItem('nc:lesson', '1')
    localStorage.setItem('nc:quality', 'smooth')
    localStorage.setItem('nc:level', '"hell"')
  })
  await p.goto('file:///w/dist/index.html')
  await p.getByRole('button', { name: '调车' }).waitFor()
  await press('调车')
  ok('平时看不见', (await p.locator('.brain').count()) === 0)
  await p.goto('about:blank')
  await p.goto('file:///w/dist/index.html#train')
  await p.getByRole('button', { name: '调车' }).waitFor()
  await press('调车')
  await give('乱写的')
  await p.getByText('没装上：不是 json 文件').waitFor()
  await give(make(3, 13))
  await p.getByText(/要 \d+ 个输入/).waitFor()
  const need = +/要 (\d+) 个输入/.exec(await p.locator('.brain [role=status]').textContent())[1]
  ok('坏文件说清楚哪里坏', need > 20)
  await give(make(need, 13))
  await p.getByText('检查用的脑子，下一把生效').waitFor()
  ok('好文件装得上，也存下了', await p.evaluate(() => !!JSON.parse(localStorage.getItem('nc:brain'))?.layers))
  await p.waitForTimeout(1500) // 浏览器隔一会儿才真写下去，马上跳页会丢
  if (dir) {
    await p.waitForTimeout(800)
    await p.locator('.brain').scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${dir}/brain.png`, timeout: 60000 })
  }
  await p.goto('about:blank')
  await p.goto('file:///w/dist/index.html#lab')
  const until = (f) => p.waitForFunction(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`),
    g = (f) => p.evaluate(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`)
  await until('g.ready')
  ok('重开页面还在', await g('!!g.brain'))
  await p.keyboard.press('Enter')
  await until("g.phase==='pick'&&g.offers.length===3")
  await p.keyboard.press('1')
  await until("g.phase==='run'")
  ok('这一把用上了', await g('!!s.brain && !s.brain.own'))
  // 开到有对手咬上来，看它真的在想
  let thinking = false
  for (let n = 0; n < 160 && !thinking; n++) {
    await p.evaluate(() => {
      const s = nc.live.sim
      s.armor = 9
      s.v = Math.max(s.v, 60)
      if (s.progress > 0.5) s.dayStart = s.s - s.dayLength * 0.3 // 别到站
      s.rivalsLeft = Math.max(1, s.rivalsLeft)
      s.rivalAt = Math.min(s.rivalAt, s.s + 50)
      for (let i = 0; i < 20; i++) nc.advance(0.04)
    })
    thinking = await g('s.vehicles.some((o)=>o.rival&&o.rival.mind)')
  }
  if (!thinking)
    console.log(
      '停在',
      await g(
        'JSON.stringify([g.phase,g.paused,g.offers.length,s.time,s.v,s.day,s.progress,s.rivalsLeft,s.vehicles.filter((o)=>o.rival).map((o)=>[o.s-s.s,o.v,o.rival.state,!!o.fly])])',
      ),
    )
  ok('对手咬上来以后用脑子想', thinking)
  for (let n = 0; n < 200 && !(await g("g.phase==='over'")); n++)
    await p.evaluate(() => {
      const s = nc.live.sim
      s.armor = 1
      s.storm = -200
      s.engulf = 1
      nc.advance(0.04)
    })
  await p.getByText('换了脑子的对手，这把不记成绩').waitFor()
  ok('结算写明不记成绩', !(await p.evaluate(() => localStorage.getItem('nc:runs')))?.includes('score'))
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 3))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => (console.log('出错', e.message.slice(0, 400)), process.exit(1)))
