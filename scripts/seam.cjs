// 量过收费站时远景跳不跳：过站那一帧的变化应当和平时开车差不多，明显变大就是硬切。
// 用法同 play.cjs：node scripts/seam.cjs [钟点]。先 pnpm build。
const { chromium } = require('/app/node_modules/playwright')
const hour = process.argv[2] ?? '9'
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
  const p = await b.newPage({ viewport: { width: 320, height: 180 } })
  p.setDefaultTimeout(100000)
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto(`file://${process.env.PAGE ?? '/w/dist/index.html'}#lab`)
  await p.waitForFunction(() => window.nc?.useGame.getState().ready && window.nc3?.state)
  const out = await p.evaluate(async (hour) => {
    const { live, useGame, startRun, choose } = window.nc,
      { setFrameloop, advance } = window.nc3.state(),
      gl = window.nc3.gl,
      render = gl.render
    window.ncClock = hour
    setFrameloop('never')
    startRun()
    choose(useGame.getState().offers[0])
    const s = live.sim
    s.seed = 4242
    s.route = ['city', 'bridge', 'mountain', 'city', 'bridge', 'city', 'mountain']
    s.weatherPick = 'clear'
    s.startDay(0)
    const step = s.step.bind(s)
    s.step = (dt, i) => {
      s.vehicles.length = s.cans.length = 0
      s.spawnAt = s.s + 9999
      s.rivalsLeft = 0
      s.storm = 180
      s.v = 43
      s.x = 0
      step(dt, i)
    }
    const small = document.createElement('canvas'),
      ctx = small.getContext('2d', { willReadFrequently: true })
    small.width = 80
    small.height = 45
    let t = 1
    /** 走一帧；shot 才真的画，返回上面六成的像素：天、远景和两侧。 */
    const go = (shot) => {
      gl.render = shot ? render : () => {}
      advance((t += 0.05))
      if (!shot) return null
      ctx.drawImage(gl.domElement, 0, 0, 80, 45)
      return ctx.getImageData(0, 0, 80, 27).data
    }
    const diff = (a, b) => a.reduce((n, v, i) => n + (i % 4 < 3 ? Math.abs(v - b[i]) : 0), 0) / (80 * 27 * 3)
    const rows = []
    for (let day = 0; day < 3; day++) {
      const end = s.dayStart + s.dayLength
      // 交界在上一段就排好了，得真开过来，不能直接挪车
      while (end - s.s > 4.4) {
        s.v = 43
        go(false)
      }
      const g = useGame.getState()
      if (g.phase === 'station') choose(g.offers[0])
      const a = go(true),
        b = go(true)
      let last = b,
        c = b
      const was = s.day
      for (let i = 0; i < 4 && s.day === was; i++) {
        last = c
        c = go(true)
      }
      rows.push(
        `${s.zone.from}→${s.zone.to} 过站前一帧 ${diff(a, b).toFixed(1)}，过站那帧 ${diff(last, c).toFixed(1)}`,
      )
    }
    return rows
  }, Number(hour))
  await b.close()
  console.log(out.join('\n'))
})().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
