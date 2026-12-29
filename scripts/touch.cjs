// 触屏检查：node touch.cjs upright|flat。真的按下多根手指，量按钮有没有出屏、互相压住，并在 temp/ 留图。
const { chromium } = require('/app/node_modules/playwright')
const way = process.argv[2] === 'flat' ? 'flat' : 'upright'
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
  const p = await b.newPage({
    viewport: way === 'flat' ? { width: 844, height: 390 } : { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(15000)
  const t0 = Date.now(),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n, `${((Date.now() - t0) / 1000).toFixed(0)} 秒`)
      if (!v) bad.push(n)
    }
  p.on('pageerror', (e) => bad.push(e.message))
  const cdp = await p.context().newCDPSession(p),
    g = (f) =>
      p.evaluate(`(()=>{const s=nc.live.sim,g=nc.useGame.getState(),i=nc.live.input;return ${f}})()`),
    until = (f) =>
      p
        .waitForFunction(`(()=>{const s=nc.live.sim,g=nc.useGame.getState(),i=nc.live.input;return ${f}})()`)
        .catch(async (e) => {
          console.log('卡在', f, await g('JSON.stringify({phase:g.phase,paused:g.paused,i})'))
          throw e
        }),
    // 量按钮用不着 3D：平时藏起场景跑得快，留图时画几帧再停住，免得软件渲染堵住截图。
    shot = async (n, solid) => {
      await p.evaluate(async (solid) => {
        nc3.scene.visible = solid
        const s = nc3.state(),
          n = s.gl.info.render.frame
        while (solid && s.gl.info.render.frame < n + 30) await new Promise((r) => setTimeout(r, 50))
        s.setFrameloop('never')
      }, !!solid)
      await p.screenshot({ path: `/w/temp/touch-${way}-${n}.png`, timeout: 40000 })
      await p.evaluate(() => {
        nc3.scene.visible = false
        nc3.state().setFrameloop('always')
      })
    },
    at = async (sel) => {
      const r = await p.locator(sel).first().boundingBox()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    },
    fingers = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points }),
    tap = (name) => p.getByRole('button', { name }).first().tap()
  // 量可见控件：出屏、互相压住。列表里的滚动内容不算。
  const layout = async (where, sel) => {
    const out = await p.evaluate((sel) => {
      const all = [...document.querySelectorAll(sel)]
        .map((e) => [
          e.className?.split?.(' ')[0] || e.textContent.trim().slice(0, 8),
          e.getBoundingClientRect(),
          e,
        ])
        .filter(([, r, e]) => r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden')
      const say = []
      for (const [n, r] of all)
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          say.push(`${n} 出屏 ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`)
      all.forEach(([n, r, e], i) =>
        all.slice(i + 1).forEach(([m, q, f]) => {
          if (e.contains(f) || f.contains(e)) return
          const w = Math.min(r.right, q.right) - Math.max(r.left, q.left),
            h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top)
          if (w > 3 && h > 3) say.push(`${n} 压住 ${m} ${Math.round(w)}×${Math.round(h)}`)
        }),
      )
      return say
    }, sel)
    ok(`${where}布局 ${out.join('；')}`, !out.length)
  }
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto('file:///w/dist/index.html#lab')
  await p.waitForFunction(() => window.nc?.useGame.getState().ready, null, { timeout: 45000 })
  await p.evaluate(() => nc.perf.setState({ quality: 'smooth' })) // 固定画质，别让自动档半路换
  await p.evaluate(() => {
    nc3.state().setDpr(0.3)
    nc3.scene.visible = false
  })
  await p.addStyleTag({ content: '*{animation:none!important;transition:none!important}' }) // 量的是停稳后的位置
  await layout('首页', '.home button')
  await shot('menu')
  await tap('调车')
  await p.locator('.quality').getByRole('button', { name: '流畅' }).tap()
  ok('手机能选画质', (await p.evaluate(() => nc.perf.getState().quality)) === 'smooth')
  await shot('tune')
  await p.evaluate(() => nc3.state().setDpr(0.3))
  await tap('好了')
  await tap(/^上车/)
  await until("g.phase==='pick'&&g.offers.length===3")
  await shot('pick')
  await p.locator('.offers button').first().tap()
  await until("g.phase==='run'")
  await p.evaluate(() => {
    const s = nc.live.sim,
      step = s.step.bind(s)
    s.step = (dt, i) => {
      s.invulnerable = 0.2
      s.storm = 120
      step(dt, i)
    }
  })
  await until('s.v>12')
  ok('不碰油门也会往前开', true)
  await layout(
    '开车',
    '.touch button, .sound, .gauge, .seats, .day, .dial, .score, .quest, .duel, .coach, .turn, .pause',
  )
  await shot('run', true)
  // 两根手指：一边转向，一边漂移、冲刺
  const left = { ...(await at('.touch button:nth-child(1)')), id: 1 },
    hand = { ...(await at('.touch .hand')), id: 2 },
    go = { ...(await at('.touch .go')), id: 2 }
  await fingers('touchStart', [left])
  await until('i.steer===-1')
  await fingers('touchStart', [left, hand])
  await until('i.steer===-1&&i.drift')
  await fingers('touchEnd', []) // 调试接口不能只松一根，全松再按
  await until('i.steer===0&&!i.drift')
  await fingers('touchStart', [left, go])
  await until('i.steer===-1&&i.boost')
  ok('转向时能同时漂移、冲刺', true)
  await fingers('touchEnd', [])
  await until('i.steer===0&&!i.boost')
  ok('松手全部归零', true)
  const stop = { ...(await at('.touch .brake')), id: 1 }
  await fingers('touchStart', [stop])
  await until('i.throttle===-1')
  await fingers('touchEnd', [])
  await until('i.throttle===1')
  ok('刹车按住生效，松手接着走', true)
  // 关掉自动油门：右下角多出油门，按住才走
  await p.evaluate(() => nc.setAutoGas(false))
  await p.locator('.touch .gas').waitFor()
  await until('i.throttle===0')
  await layout(
    '自己踩油门',
    '.touch button, .sound, .gauge, .seats, .day, .dial, .score, .quest, .duel, .coach, .turn, .pause',
  )
  await shot('gas', true)
  const gas = { ...(await at('.touch .gas')), id: 2 }
  await fingers('touchStart', [left, gas])
  await until('i.steer===-1&&i.throttle===1')
  await fingers('touchEnd', [])
  await until('i.steer===0&&i.throttle===0')
  ok('油门按住才走，能边走边转向', true)
  await p.evaluate(() => nc.setAutoGas(true))
  await tap(/^暂停/)
  await until('g.paused')
  ok('能点到暂停', true)
  await layout('暂停', '.sheet button')
  await shot('pause')
  await tap('反馈')
  await p.locator('.say textarea').fill('左转有点飘')
  await p.locator('.say').getByRole('button', { name: '复制' }).tap()
  await p.waitForFunction(() => /复制好了|长按/.test(document.querySelector('.say .row').textContent))
  const said = await p.locator('.say pre').textContent()
  ok('反馈带上了写的话、设备和帧率', /左转有点飘/.test(said) && /设备：/.test(said) && /帧率：/.test(said))
  await shot('say')
  await p.locator('.say').getByRole('button', { name: '关闭' }).tap()
  await p.waitForFunction(() => !document.querySelector('.say'))
  ok('关掉反馈还停在暂停', (await g('g.paused')) && (await p.locator('.say').count()) === 0)
  await tap('接着开')
  await until('!g.paused')
  // 收费站前选人
  await p.evaluate(() => {
    const s = nc.live.sim
    s.s = s.dayStart + s.dayLength - 5
  })
  await until("g.phase==='station'")
  await p.waitForTimeout(400)
  await layout('过站选人', '.touch button, .sound, .gauge, .stop, .day, .dial, .quest, .duel, .pause')
  await shot('toll', true)
  await p.locator('.stop .pickrow').first().tap()
  await until("g.phase==='run'&&g.day===1")
  ok('过站能点到人', true)
  await tap(/^暂停/)
  await until('g.paused')
  await tap('回首页')
  await until("g.phase==='menu'")
  ok('暂停能回首页', true)
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 5))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.log('卡住', e.message.slice(0, 400))
  process.exit(1)
})
