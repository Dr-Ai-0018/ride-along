// 真实操作检查，只用键盘。三段可并行：drive 按键与漂移，gear 变速箱，flow 暂停、送氮气、收费站、结算、再来一把。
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
  // 软件渲染很慢，容易卡在超时线上：布局不变，只把渲染精度减半。
  const p = await b.newPage({ viewport: { width: 420, height: 260 }, deviceScaleFactor: 0.5 })
  p.setDefaultTimeout(20000)
  const bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    }
  p.on('pageerror', (e) => bad.push(e.message))
  const g = (f) => p.evaluate(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`),
    until = (f) =>
      p
        .waitForFunction(`(()=>{const s=nc.live.sim,g=nc.useGame.getState();return ${f}})()`)
        .catch(async (e) => {
          console.log(
            '卡在',
            f,
            await g(
              'JSON.stringify({v:s.v,gear:s.gear,box:s.gearbox,s:s.s,t:s.time,dead:s.dead,storm:s.storm,phase:g.phase,paused:g.paused,input:nc.live.input})',
            ),
          )
          throw e
        })
  const half = process.argv[2],
    done = async () => {
      if (!half && ++parts < 3) return
      await b.close()
      console.log('问题', bad.length, bad.slice(0, 3))
      process.exit(bad.length ? 1 : 0)
    }
  let parts = 0
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto('file:///w/dist/index.html#lab')
  await until('g.ready')
  await p.keyboard.press('Enter')
  await until("g.phase==='pick'&&g.offers.length===3")
  ok('回车上车，三选一', true)
  await p.keyboard.press('2')
  await until("g.phase==='run'")
  ok('数字键捎人', (await g('g.seated.length')) === 1)
  if (!half || half === 'drive') {
    // 改键：漂移换到空格，冲刺会自动对调到 F；再恢复默认。
    await p.keyboard.press('Escape')
    await until('g.paused')
    await p.getByRole('button', { name: '改按键' }).click()
    await p.getByRole('button', { name: /^漂移/ }).click()
    await p.keyboard.press('Space')
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('nc:keys')))
    const k1 = await saved()
    await p.getByRole('button', { name: '恢复默认' }).click()
    const k2 = await saved()
    ok('改键撞了会对调，能恢复默认', k1.drift === 'Space' && k1.boost === 'KeyF' && k2.drift === 'KeyF')
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: '接着开' }).click()
    await until('!g.paused')
    const x = await g('s.x')
    await p.keyboard.down('ArrowRight')
    await until(`s.x>${x}+1`)
    await p.keyboard.up('ArrowRight')
    ok('方向键换道', true)
    await p.keyboard.down('Space')
    await until('s.boosting')
    await p.keyboard.up('Space')
    await until('!s.boosting')
    ok('空格冲刺，松开就停', true)
    // 摆到一个急弯里，真按方向键和 F：按住才漂，松开就收。
    const key = await p.evaluate(() => {
      const s = nc.live.sim
      s.invulnerable = 999
      s.storm = 180
      s.vehicles = []
      s.merged = true
      s.turns = [{ s: s.s, len: 600, k: 0.005 }]
      s.x = -3
      s.v = 50
      return 'ArrowRight'
    })
    await p.keyboard.down(key)
    await p.keyboard.down('KeyF')
    await until('s.drift===1')
    const n0 = await g('s.nitro')
    await until(`s.nitro>${n0}+4&&s.drift===1`)
    await p.keyboard.up('KeyF')
    await until('s.drift===0')
    ok('按住 F 才漂，松开就收', await g('!s.handbrake'))
    await p.keyboard.up(key)
    await p.evaluate(() => {
      nc.live.sim.turns = []
    })
    const views = []
    for (let i = 0; i < 3; i++) {
      await p.keyboard.press('v')
      await p.waitForTimeout(250)
      views.push(await g('g.view'))
    }
    ok('V 轮换三个视角', views.join() === 'cabin,hood,chase')
    await p.keyboard.press('g')
    await p.keyboard.down('ShiftLeft')
    await p.waitForTimeout(400)
    ok('G 不再换变速箱，Shift 不再冲刺', await g("s.gearbox==='auto'&&!s.boosting&&!s.clutch"))
    await p.keyboard.up('ShiftLeft')
    await done()
  }
  if (!half || half === 'gear') {
    // 变速箱改到暂停菜单里换。
    const pick = async (name, id) => {
      await p.keyboard.press('Escape')
      await p.getByRole('button', { name, exact: true }).click()
      await p.keyboard.press('Escape')
      await until(`!g.paused&&s.gearbox==='${id}'`)
    }
    await pick('手自一体', 'semi')
    await p.evaluate(() => {
      const s = nc.live.sim
      s.gear = 2
      s.v = 18
      s.invulnerable = 999
    })
    await p.keyboard.press('e')
    await until('s.gear===3')
    ok('手自一体：E 直接升挡', true)
    await until('s.shiftLock===0')
    await pick('手动挡', 'manual')
    await p.evaluate(() => {
      nc.live.sim.gear = 2
    })
    await p.keyboard.press('e')
    await until('s.shiftLock===0')
    const kept = (await g('s.gear')) === 2
    await p.keyboard.down('ShiftLeft')
    await until('s.clutch')
    await p.keyboard.press('e')
    await until('s.gear===3')
    await p.keyboard.up('ShiftLeft')
    ok('手动挡：不踩离合换不了，踩了能换', kept)
    await pick('自动挡', 'auto')
    // 软件渲染帧数低，从低速开始测，免得等满整个刹车过程。
    const slow = () =>
      p.evaluate(() => {
        const s = nc.live.sim
        s.v = 1
        s.storm = 180
      })
    await slow()
    await p.keyboard.down('ArrowDown')
    await until('s.v<-0.3&&s.gear===-1')
    await p.keyboard.up('ArrowDown')
    await until('s.v>1')
    ok('自动挡：刹停后倒车，松开又往前', true)
    await slow()
    await p.keyboard.down('KeyX')
    await until('s.handbrake&&s.v===0')
    await p.keyboard.up('KeyX')
    await until('s.v>1')
    ok('手刹能拉停', true)
    await p.evaluate(() => {
      nc.live.sim.storm = 180
      nc.live.sim.invulnerable = 0
    })
    await done()
  }
  if (!half || half === 'flow') {
    await p.keyboard.press('Escape')
    await until('g.paused')
    const at = await g('s.s')
    await p.waitForTimeout(700)
    ok('暂停时车不动', (await g('s.s')) === at)
    await p.keyboard.press('Escape')
    await until('!g.paused')
    await p.evaluate(() => window.dispatchEvent(new Event('blur')))
    await until('g.paused')
    ok('切走窗口自动暂停', true)
    await p.getByRole('button', { name: '接着开' }).click()
    await until('!g.paused')
    await p.getByRole('button', { name: '小舟', exact: true }).click({ force: true })
    await p.evaluate(() => {
      const s = nc.live.sim
      s.invulnerable = 999
      // 软件渲染一帧要一秒多，先让玩法自己走两秒，这里只验朋友送不送得到。
      for (let i = 0; i < 120; i++) s.step(1 / 60, { steer: 0, throttle: 1, boost: false })
    })
    await until('s.cans.some(c=>c.live)||s.cansRemaining<5')
    ok('模拟请求后有氮气送来', true)
    await p.evaluate(() => {
      const s = nc.live.sim
      s.vehicles = []
      s.s = s.dayStart + s.dayLength - 400
      s.spawnAt = s.s + 9999
      s.combo = 7
      s.comboLeft = 60
    })
    // 快到站时不弹卡片，不打扰开车
    await p.waitForTimeout(400)
    ok('到站前不弹选人', await g("g.phase==='run'&&!g.offers.length&&!document.querySelector('.stop')"))
    // 过站后还是自己开，边开边选。
    await p.evaluate(() => {
      const s = nc.live.sim
      s.vehicles = []
      s.s = s.dayStart + s.dayLength - 5
      s.x = -4 // 刚下匝道时贴着右护栏，往右打不动
    })
    await until("g.phase==='station'")
    ok(
      '到收费站，分数是最新的',
      await g('g.offers.length>0&&g.hud.score===Math.round(s.score)&&g.hud.score>0'),
    )
    const s0 = await g('s.s')
    await p.keyboard.down('ArrowRight')
    await until(`s.s>${s0}+12&&s.vx>2`)
    await p.keyboard.up('ArrowRight')
    ok('选人时车照开，方向盘管用', await g("g.phase==='station'&&s.v>30"))
    await p.keyboard.press('0')
    await until("g.aiming==='exit'&&g.hud.aim>0.1")
    await p.keyboard.press('1')
    ok(
      '读条中途能换人',
      await g("g.phase==='station'&&g.aiming===g.offers[0]&&!!document.querySelector('.pickrow .aim')"),
    )
    // 软件渲染两秒一帧，读条要走 24 帧，这里直接把时间推过去。
    await p.evaluate(() => {
      for (let i = 0; i < 30 && nc.useGame.getState().phase === 'station'; i++) nc.advance(0.05)
    })
    await until("g.phase==='run'&&g.day===1")
    ok(
      '选完接着开，车速和连击没断，开头有保护',
      await g('s.v>=30&&s.combo>=7&&s.invulnerable>0&&s.zone.from!==s.zone.to&&s.zone.at>s.s'),
    )
    await p.evaluate(() => {
      nc.live.sim.calmUntil = -1e9
      nc.live.sim.storm = 0
      nc.live.sim.engulf = 0.99
      nc.live.sim.v = 5
      nc.live.sim.armor = 3
    })
    await until("g.phase==='over'")
    ok('沙暴吞到底会结算', (await g('g.result.reason')) === 'storm')
    await p.getByRole('textbox').fill('慢了一步')
    await p.keyboard.press('Enter')
    await until("g.phase==='pick'")
    ok('留言后直接再来一把', (await p.evaluate(() => localStorage.getItem('nc:wreck'))).includes('慢了一步'))
    // 返回首页的几条路，和中途重开。
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    await click('回首页')
    await until("g.phase==='menu'")
    ok('选人页能回首页', true)
    await click('成就')
    ok('首页能看成就', (await p.getByText('漆都没掉').count()) > 0)
    await p.keyboard.press('Escape')
    const runs = () => p.evaluate(() => localStorage.getItem('nc:runs'))
    const before = await runs()
    for (const [name, phase] of [
      ['重开一把', 'pick'],
      ['回首页', 'menu'],
    ]) {
      if (await g("g.phase==='menu'")) await click('上车')
      await until("g.phase==='pick'&&g.offers.length===3")
      await p.keyboard.press('1')
      await until("g.phase==='run'")
      await p.keyboard.press('Escape')
      await until('g.paused')
      await click(name)
      await until(`g.phase==='${phase}'&&!g.paused`)
      ok(`暂停页能${name}`, true)
    }
    ok('中途离开不记成绩', (await runs()) === before)
    await done()
  }
})().catch((e) => {
  console.error('失败', e.message.slice(0, 600))
  process.exit(1)
})
