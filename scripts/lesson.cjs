// 新手教程真走一遍：第一次回车就进教程，照提示用真按键按完；再查跳过、首页重上、WASD 开关。用法同 play.cjs，后面带目录就存截图。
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
    p = await b.newPage({ viewport: { width: 760, height: 460 }, deviceScaleFactor: dir ? 1 : 0.5 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    },
    g = (f) => p.evaluate(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`),
    until = (f) => p.waitForFunction(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`),
    tap = (name) => p.getByRole('button', { name, exact: true }).first().click()
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => bad.push(e.message))
  await p.goto('file:///w/dist/index.html#lab')
  await until('g.ready')
  await p.keyboard.press('Enter')
  await until('g.lesson')
  ok('第一次上车先进教程', (await g('g.phase')) === 'run')
  await p.keyboard.down('KeyW')
  ok('WASD 默认不管用', (await g('nc.live.input.throttle')) === 0)
  await p.keyboard.up('KeyW')
  const t0 = await g('s.time')
  await p.waitForTimeout(1500)
  ok('不按就停着等', (await g('s.time')) === t0)

  const KEY = {
      left: 'ArrowLeft',
      right: 'ArrowRight',
      up: 'ArrowUp',
      down: 'ArrowDown',
      drift: 'KeyF',
      boost: 'Space',
    },
    down = new Set(),
    hold = async (want) => {
      for (const k of [...down]) if (!want.includes(k)) (down.delete(k), await p.keyboard.up(KEY[k]))
      for (const k of want) if (!down.has(k)) (down.add(k), await p.keyboard.down(KEY[k]))
    }
  let shot = -1
  // 软件渲染太慢，按键是真的，时间一小步一小步推。
  for (let n = 0; n < 900; n++) {
    const q = await g(
      `(()=>{const c=s.vehicles.find(o=>!o.fly&&o.s>s.s-6);return {l:g.lesson,x:s.x,car:c&&{x:c.x,d:c.s-s.s}}})()`,
    )
    if (q.l.done) break
    let want = q.l.keys
    const c = q.car
    if (want[0] === 'left' && want[1] === 'right') {
      const to = !c
        ? q.x
        : c.d > 60 && q.l.text.includes('货车')
          ? q.x
          : c.x - Math.sign(c.x - q.x || 1) * 2.7
      want = Math.abs(to - q.x) < 0.25 ? [] : [to > q.x ? 'right' : 'left']
    } else if (want[0] === 'boost' && (!c || c.d > 60)) want = []
    await hold(want)
    if (dir && q.l.at !== shot && q.l.keys.length && (!c || c.d < 60)) {
      shot = q.l.at
      await p.waitForTimeout(400)
      await p.screenshot({ path: `${dir}/step-${shot + 1}.png` })
    }
    await p.evaluate(() => {
      for (let i = 0; i < 2; i++) nc.advance(0.04)
    })
  }
  await hold([])
  if (!(await g('g.lesson.done')))
    console.log(
      '卡在',
      await g('JSON.stringify([g.lesson,s.x,s.v,nc.live.input,s.vehicles.map(o=>[o.x,o.s-s.s,o.v])])'),
    )
  ok('八步都做完了', await g('g.lesson.done'))
  if (dir) (await p.waitForTimeout(500), await p.screenshot({ path: `${dir}/end.png` }))
  await p.keyboard.press('Enter')
  await until("g.phase==='pick'")
  ok('上完回车就上车', !(await g('g.lesson')))
  await p.keyboard.press('Escape')
  await until("g.phase==='menu'")
  await p.getByRole('button', { name: '新手教程' }).click()
  await until('g.lesson&&!g.lesson.done')
  ok('首页能重新上', true)
  await p.keyboard.press('Escape')
  await until('g.paused')
  await tap('改按键')
  await tap('WASD 开车')
  ok('WASD 能打开', (await p.evaluate(() => localStorage.getItem('nc:wasd'))) === '1')
  await tap('好了')
  await p.getByRole('main').getByRole('button', { name: '跳过教程' }).click()
  await until("g.phase==='pick'")
  ok('随时能跳过', true)
  ok('教程不记成绩', !(await p.evaluate(() => localStorage.getItem('nc:runs')))?.includes('score'))
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 3))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.log(String(e).slice(0, 400))
  process.exit(1)
})
