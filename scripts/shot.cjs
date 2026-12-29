// 用法见 shot.sh。每个画面独立一个浏览器，可并行。
const { chromium } = require('/app/node_modules/playwright')
// 画面.天气，例如 city.snow；不写天气就是小雨。
const name = process.argv[2],
  [view, sky = 'drizzle', hour, tenth = '0'] = name.split('.'), // 第三段是钟点，例如 city.clear.6.3 是 6.3 点
  phone = view.startsWith('phone')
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
  const p = await b.newPage(
    phone
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : {
          viewport:
            process.env.SEQ || ['tier', 'ramp', 'skid'].includes(view)
              ? { width: 800, height: 450 }
              : { width: 1120, height: 630 },
        },
  )
  p.setDefaultTimeout(45000)
  const bad = []
  p.on('pageerror', (e) => bad.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !/GPU stall|Timer|deprecat/i.test(m.text()))
      bad.push(m.text().slice(0, 500))
  })
  p.on('request', (r) => /^https?:/.test(r.url()) && bad.push('外网 ' + r.url()))
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto('file:///w/dist/index.html#lab')
  await p.waitForFunction(() => window.nc?.useGame.getState().ready)
  await p.evaluate((sky) => window.nc.setWeather(sky), sky)
  if (process.env.EV) await p.evaluate(() => window.nc.setVehicle('electric'))
  await p.addStyleTag({
    content: '.shade{transition:none!important}.sheet,.home,.wall{animation:none!important}',
  })
  if (hour) await p.evaluate((c) => (window.ncClock = c), Number(`${hour}.${tenth}`))
  await p.evaluate((v) => {
    const { live, useGame, startRun, choose, usage } = window.nc,
      g = () => useGame.getState(),
      run = (sec, input) => {
        for (let i = 0; i < sec * 60; i++) {
          live.sim.invulnerable = 0.2
          live.sim.storm = 140
          live.sim.step(1 / 60, input)
        }
        live.sim.drain()
        live.sim.invulnerable = 0
      },
      idle = { steer: 0, throttle: 0, boost: false }
    const press = (text) =>
      [...document.querySelectorAll('button')].find((b) => b.textContent === text).click()
    if (
      [
        'menu',
        'phonemenu',
        'wall',
        'wall1',
        'wall2',
        'wall3',
        'phonewall',
        'book',
        'medals',
        'phonemedals',
        'pause',
        'tune',
      ].includes(v)
    ) {
      const now = Date.now()
      // 造几把成绩，看里程册和大屏排版
      if (v !== 'menu') {
        window.nc.records.setState({
          runs: [42180, 31520, 28740, 19960, 15210, 8800].map((score, i) => ({
            v: 1,
            id: `demo${i}`,
            at: now - i * 9e6,
            seed: i,
            road: i % 3 ? 'free' : 'daily',
            dayKey: '2026-12-27',
            vehicle: i % 2 ? 'fuel' : 'electric',
            gearbox: 'auto',
            weather: 'auto',
            reason: i ? 'crash' : 'clear',
            score,
            raw: score * 2,
            stretches: 7 - i,
            km: 17.4 - i * 2.3,
            seconds: 420 - i * 50,
            topSpeed: 298 - i * 6,
            near: 88 - i * 9,
            threads: 12 - i,
            smashed: 20 - i,
            beaten: 6 - i,
            escapes: 1,
            drifts: 21 - i,
            combo: 64 - i * 7,
            sunrise: i < 2,
            passengers: ['bei'],
            best: { text: '64 连击入账', points: 5200 },
          })),
        })
        useGame.setState({ career: { ...g().career, km: 1284.6, runs: 97, sunrises: 23 }, best: 42180 })
      }
      const hour = window.ncClock
      if (hour) live.show = hour
      if (v === 'book') press('里程册')
      if (v.endsWith('medals')) {
        window.nc.records.setState({
          medals: {
            clean: 3,
            combo: 64,
            far: 7,
            score: 63270,
            leave: 0,
            thread: 12,
            drift: 21,
            rival: 6,
            both: 2,
            sunrise: 23,
            storm: 6,
            road: 1284,
          },
        })
        press('成就')
      }
      if (v === 'tune') press('调车')
      if (v === 'pause') {
        startRun()
        choose(g().offers[0])
        useGame.setState({ paused: true })
      }
      if (v.includes('wall')) {
        press('大屏')
        live.wall = { day: 2, shot: Number(v.slice(4)) || 0 }
      }
      return
    }
    if (v === 'keys') {
      press('调车')
      setTimeout(() => press('改按键'), 300)
      return
    }
    const kit = { kitA: ['heavy', 'burst', 'night'], kitB: ['steady', 'night'] }[v],
      members = usage.friends,
      by = { night: 0, burst: 1, steady: 2, heavy: 3 }
    if (kit) {
      live.seated = kit.map((habit) => ({ member: members[by[habit]], habit, level: 3 }))
      return
    }
    startRun()
    live.sim.route = ['city', 'mountain', 'bridge']
    live.sim.startDay(0)
    if (v === 'pick') {
      live.preview = { passenger: { member: members[1], habit: 'burst', level: 3 }, upgrade: false }
      return
    }
    choose(
      v === 'station'
        ? { passenger: { member: members[1], habit: 'burst', level: 3 }, upgrade: false }
        : g().offers[0],
    )
    live.sim.stretches = live.sim.stretches.map(() => 'mixed') // 截图要能前后对比，路段固定成普通
    if (v === 'ramp') {
      useGame.setState({ gearbox: 'semi' })
      live.sim.gearbox = 'semi'
      live.sim.v = 13.5
      const keep = live.sim.step.bind(live.sim)
      live.sim.step = (dt, i) => {
        if (live.sim.s < live.sim.rampEnd - 45) keep(dt, i)
      }
      return
    }
    if (v === 'station' || v === 'over') {
      run(20, idle)
      live.sim.ledger.near = 18420
      if (v === 'over') live.sim.armor = 1
      live.sim.events.push(v === 'over' ? { type: 'dead', reason: 'crash' } : { type: 'dayEnd' })
      return
    }
    // 速度对比与车损：钉住车速，伤用真事件打出来，不直接改画面参数。
    const pace = { slow: 41.7, fast: 61, top: 78, hurt: 45, crack: 45 }[v]
    if (pace) {
      const s = live.sim
      s.gearbox = 'auto'
      run(8, idle)
      s.vehicles.length = 0
      s.spawnAt = s.s + 9999
      if (v === 'crack') useGame.setState({ view: 'cabin' })
      const keep = s.step.bind(s)
      s.step = (dt, i) => {
        s.v = pace
        keep(dt, i)
        s.v = pace
      }
      if (v === 'hurt' || v === 'crack') {
        s.armor = 1
        setTimeout(() => {
          for (const f of live.listeners) {
            s.vx = -7
            f({ type: 'hit', armor: 1 })
            f({ type: 'hit', armor: 1 })
          }
          s.vx = 0
        }, 500)
      }
      return
    }
    // 换景：[进入哪天, 离交界多远, 视角]
    const at = {
      portal: [1, -205],
      tunnel: [1, -90],
      exit: [1, 92],
      shore: [2, 100],
      gate: [0, 0],
      land: [3, -90],
      cabin: [0, 0, 'cabin'],
      cabinrain: [1, -400, 'cabin'],
      cabintunnel: [1, -60, 'cabin'],
      cabinslide: [0, 0, 'cabin'],
      skid: [0, 0],
      hood: [1, 230, 'hood'],
      phonecabin: [0, 0, 'cabin'],
    }[v]
    if (at) {
      const s = live.sim,
        [d, off, view] = at
      s.gearbox = 'auto'
      if (view) useGame.setState({ view })
      if (d) {
        useGame.setState({ day: d })
        s.startDay(d - 1)
        s.startDay(d, 'roll')
        s.s = s.zone.at + off - 90
        s.spawnAt = s.s + 60
        s.vehicles.length = 0
        run(2, idle)
      } else run(8, idle)
      if (v === 'gate') {
        s.s = s.dayStart + 2300 - 45
        s.vehicles.length = 0
        s.v = 30
      }
      if (v === 'cabinslide' || v === 'skid') {
        const q = s.turns.find((t) => t.s > s.s + 100)
        s.s = q.s + 25
        s.vehicles.length = 0
        s.v = 48
        live.input.drift = true
        live.input.steer = Math.sign(q.k)
      }
      s.combo = 12
      s.comboLeft = 5
      return
    }
    // 沙暴：far 刚到、close 逼近、eaten 被吞一半、gone 快没了；sandcabin 是车里看。
    const sand = {
      far: [70, 0],
      close: [22, 0],
      eaten: [-3, 0.45],
      gone: [-9, 0.88],
      sandcabin: [16, 0, 'cabin'],
    }[v]
    if (sand) {
      const s = live.sim
      s.gearbox = 'auto'
      run(8, idle)
      if (sand[2]) useGame.setState({ view: sand[2] })
      const keep = s.step.bind(s)
      s.step = (dt, i) => {
        s.invulnerable = 0.1
        s.storm = sand[0]
        s.engulf = sand[1]
        s.swallowed = sand[1] > 0
        s.v = 52
        keep(dt, i)
        s.storm = sand[0]
        s.engulf = sand[1]
      }
      return
    }
    // 对手：duel 作势别你、duelfire 喷着氮气在前面、duelback 从后面冲、duelhit 撞上那一下；gatepick 离站选人。
    if (v.startsWith('duel') || v === 'gatepick') {
      const s = live.sim
      s.gearbox = 'auto'
      run(8, idle)
      s.vehicles = s.vehicles.filter((o) => o.s > s.s + 60)
      s.spawnAt = s.s + 9999
      s.v = 50
      if (v === 'gatepick') {
        s.s = s.dayStart + s.dayLength - 330
        s.combo = 9
        s.comboLeft = 5
        const keep = s.step.bind(s)
        s.step = (dt, i) => {
          const at = s.s
          keep(dt, i)
          s.s = at
        }
        return
      }
      s.rivalAt = s.s
      s.rivalsLeft = 1
      s.merged = true
      s.step(1 / 60, idle)
      const o = s.vehicles.find((q) => q.rival),
        r = o.rival,
        back = { duel: -1.2, duelfire: -9, duelback: 11, duelhit: 0 }[v],
        x = { duel: 3, duelfire: 1.5, duelback: 0, duelhit: 2.2 }[v]
      o.look = { duel: 0.1, duelfire: 0.7, duelback: 0.5, duelhit: 0.9 }[v]
      r.state = 'race'
      r.finish = s.s + 900
      if (v === 'duelhit') r.hp = 1
      const keep = s.step.bind(s)
      let n = 0
      s.step = (dt, i) => {
        s.invulnerable = 0.1
        s.storm = 150
        keep(dt, i)
        o.s = s.s - back
        o.x = s.x + x
        r.boosting = v === 'duelfire'
        r.move =
          v === 'duel' || v === 'duelback'
            ? { kind: v === 'duel' ? 'side' : 'rear', wind: 0.4, go: 1, dir: v === 'duel' ? -1 : 0 }
            : null
        if (v === 'duelhit' && n++ % 5 === 0)
          s.events.push({ type: 'clash', won: 1, points: 480, x: s.x + 1.1, s: s.s, left: 1 })
      }
      return
    }
    // 车尾：fire 喷氮气、brake 踩刹车、charge 电车存了七成电，都钉住别的车。
    if (v === 'fire' || v === 'brake' || v === 'charge') {
      const s = live.sim
      s.gearbox = 'auto'
      run(8, idle)
      s.vehicles = s.vehicles.filter((o) => o.s > s.s + 50)
      s.spawnAt = s.s + 9999
      live.flame = usage.friends[2].color
      const keep = s.step.bind(s)
      s.step = (dt, i) => {
        s.nitro = 90
        if (v === 'brake') s.v = 40
        keep(dt, { ...i, boost: v === 'fire' })
        if (v === 'charge') s.charge = 0.7
      }
      if (v === 'brake') live.input.throttle = -1
      return
    }
    if (v === 'bolt') {
      useGame.setState({ day: 2 })
      live.sim.startDay(2)
      run(8, idle)
      const keep = live.sim.step.bind(live.sim)
      live.sim.step = (dt, i) => {
        keep(dt, i)
        live.flash = 1
      }
      return
    }
    if (v === 'bridge') {
      useGame.setState({ day: 2 })
      live.sim.startDay(2)
      run(11, idle)
      live.sim.nitro = 100
      live.sim.combo = 14
      live.sim.comboLeft = 3
      live.flame = usage.friends[2].color
      live.input.boost = true
    } else {
      run(v === 'storm' ? 26 : 8, idle)
      live.sim.combo = 4
      live.sim.comboLeft = 3
      live.sim.cans.push({
        id: 999,
        x: 1.8,
        s: live.sim.s + 42,
        from: usage.friends[1],
        live: false,
        taken: false,
      })
      if (v === 'storm') live.sim.storm = 22
      if (v === 'traffic') {
        live.sim.vehicles.length = 0
        ;[
          ['car', 1, -1.8, 12],
          ['truck', 5, 5.4, 17],
          ['van', 8, 1.8, 15],
          ['car', 3, -5.4, 16],
          ['car', 7, -1.8, 26],
          ['car', 4, 5.4, 34],
        ].forEach(([kind, id, x, d], i) =>
          live.sim.vehicles.push({
            id,
            kind,
            lane: 0,
            toLane: 0,
            x,
            s: live.sim.s + d + 6,
            v: 43,
            tint: i / 6,
            signal: 0,
            passed: true,
            wasAhead: false,
            gold: i === 0,
            fly: null,
          }),
        )
      }
      if (v === 'super' || v === 'mark')
        Object.assign(live.sim, { combo: v === 'mark' ? 30 : 62, comboLeft: 99, pot: 9400, invulnerable: 0 })
      if (v === 'tier') {
        Object.assign(live.sim, { combo: 21, comboLeft: 9, pot: 2600, invulnerable: 99 })
        setTimeout(() => {
          live.sim.ledger.near += 1
          live.sim.addCombo(1)
          live.sim.events.push({
            type: 'smash',
            points: 1840,
            x: live.sim.x + 1,
            s: live.sim.s + 4,
            kind: 'car',
            gold: true,
          })
        }, 2600)
      }
      if (v === 'rival') {
        live.sim.vehicles = live.sim.vehicles.filter((o) => o.s > live.sim.s + 60)
        live.sim.invulnerable = 9
        live.sim.vehicles.push({
          id: 900,
          kind: 'car',
          lane: 2,
          toLane: 2,
          x: 1.8,
          s: live.sim.s + 11,
          v: 43,
          tint: 0,
          signal: 0,
          passed: true,
          wasAhead: true,
          rival: {
            ...{ name: 'K·0123', color: '#b06bff', finish: live.sim.s + 700, state: 'race', hp: 2, hpMax: 3 },
            ...{ ram: 0.5, gas: 0.5, corner: 0.5, nitro: 50, boosting: false, stun: 0, cool: 0, itch: 9 },
            ...{ move: null, push: 0 },
          },
          fly: null,
        })
      }
      if (v === 'bend' || v === 'mountain' || v === 'slide') {
        const s = live.sim
        if (v !== 'bend') {
          useGame.setState({ day: 1 })
          s.startDay(1)
          s.gearbox = 'auto'
        }
        const q = s.turns.find((t) => Math.abs(t.k) > 0.0035 && t.s > s.s)
        s.s = q.s + (v === 'slide' ? 45 : v === 'bend' ? -45 : -95)
        s.v = 50
        s.x = Math.sign(q.k) * -1
        s.vehicles = [40, 75, 120].map((d, i) => ({
          id: 700 + i,
          kind: i === 1 ? 'van' : 'car',
          lane: i,
          toLane: i,
          x: -5.4 + i * 3.6,
          s: s.s + d,
          v: 25,
          tint: i / 3,
          signal: 0,
          passed: true,
          wasAhead: false,
          fly: null,
        }))
        const keep = s.step.bind(s)
        s.step = (dt, i) => {
          const at = s.s
          keep(dt, v === 'slide' ? { ...i, steer: Math.sign(q.k), drift: true } : i)
          s.s = at
          s.storm = 150
          if (v === 'slide') s.x = Math.sign(q.k) * 2
          s.vehicles.forEach((o, n) => {
            o.s = at + [40, 75, 120][n]
          })
        }
        return
      }
      if (v === 'drift') {
        live.sim.vehicles = live.sim.vehicles.filter((o) => o.s > live.sim.s + 50)
        const keep = live.sim.step.bind(live.sim)
        live.input.drift = true
        live.sim.step = (dt, i) => {
          live.sim.v = 45
          live.sim.x = Math.min(live.sim.x, 1)
          keep(dt, { ...i, steer: 1, drift: true })
        }
      }
      if (v === 'turn') {
        live.sim.invulnerable = 0.3
        Object.defineProperty(live.input, 'steer', { get: () => 1, set() {} })
      }
    }
  }, view)
  await p.waitForTimeout(view === 'bridge' ? 5000 : ['tier', 'ramp', 'skid'].includes(view) ? 14000 : 3500)
  const info = await p.evaluate(() => ({
    phase: nc.useGame.getState().phase,
    v: Math.round(nc.live.sim.v),
    cars: nc.live.sim.vehicles.length,
  }))
  if (view === 'tier')
    await p.evaluate(() => {
      nc.useGame.setState({
        banner: { id: 9e6, tier: 3 },
        popups: [
          { id: 9e6, text: '贴脸 +412', tone: 'near', side: 1 },
          { id: 9e6 + 1, text: '金车！ +5,840', tone: 'gold', side: 0 },
          { id: 9e6 + 2, text: '穿针 +760', tone: 'thread', side: 0 },
        ],
      })
    })
  if (view === 'tier') {
    await p.addStyleTag({
      content: '.popups p,.banner{animation-delay:-.3s!important;animation-play-state:paused!important}',
    })
    await p.waitForTimeout(600)
  }
  // 超神横幅、整十连数字：停在最显眼的那一刻
  if (view === 'super' || view === 'mark') {
    await p.evaluate(
      (v) =>
        nc.useGame.setState(
          v === 'super' ? { banner: { id: 9e6, tier: 6 } } : { banner: null, mark: { id: 9e6, combo: 30 } },
        ),
      view,
    )
    await p.addStyleTag({
      content:
        '.mark,.banner,.banner::after{animation-delay:-.3s!important;animation-play-state:paused!important}',
    })
    await p.waitForTimeout(600)
  }
  if (process.env.BARE) await p.addStyleTag({ content: '.hud{display:none}' }) // 藏起界面，只看画面
  if (process.env.SEQ)
    for (let i = 1; i < 3; i++) {
      await p.screenshot({ path: `/w/temp/screenshots/${name}-${i}.png`, timeout: 40000 })
      await p.waitForTimeout(300)
    }
  await p.screenshot({ path: `/w/temp/screenshots/${name}.png`, timeout: 40000 })
  // HOURS="6 9.5" 同一个画面接着换几个钟点拍，省得重开。
  for (const h of (process.env.HOURS ?? '').split(' ').filter(Boolean)) {
    await p.evaluate((c) => (window.ncClock = c), Number(h))
    await p.waitForTimeout(3500)
    await p.screenshot({ path: `/w/temp/screenshots/${name}@${h}.png`, timeout: 40000 })
  }
  console.log(name, JSON.stringify(info), '问题', bad.length, [...new Set(bad)].slice(0, 2).join('\n'))
  await b.close()
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.error(view, e.message)
  process.exit(1)
})
