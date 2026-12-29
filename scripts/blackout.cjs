// 黑屏检查。nan：往场景里放一个会输出坏值的小方块；drop：反复降清晰度；看画面是否仍然完整。
const { chromium } = require('/app/node_modules/playwright')
const mode = process.argv[2]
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
    viewport: { width: 480, height: 300 },
    deviceScaleFactor: mode === 'drop' ? 1.5 : 1,
  })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => console.log('ERR', e.message))
  await p.addInitScript(() => localStorage.setItem('nc:lesson', '1')) // 教程另查，见 lesson.cjs
  await p.goto('file:///w/dist/index.html#lab')
  await p.waitForFunction(() => window.nc3 && nc.useGame.getState().ready)
  // HOUR=9 换到白天再查一遍
  if (process.env.HOUR) await p.evaluate((h) => (window.ncClock = h), Number(process.env.HOUR))
  await p.waitForTimeout(1500)
  // 按左右两半统计亮度，压缩后的截图在页面里解码。
  const look = async (name) => {
    // 停住渲染再拍，软件渲染一直画会把截图堵住
    await p.evaluate(() => window.nc3?.state().setFrameloop('never'))
    const png = await p
      .locator('canvas:not(.still)')
      .screenshot({ path: `/w/temp/screenshots/black-${mode}-${name}.png` })
    await p.evaluate(() => window.nc3?.state().setFrameloop('always'))
    const r = await p.evaluate(async (b64) => {
      const i = new Image()
      i.src = 'data:image/png;base64,' + b64
      await i.decode()
      const c = document.createElement('canvas')
      c.width = 48
      c.height = 30
      const g = c.getContext('2d')
      g.drawImage(i, 0, 0, 48, 30)
      const d = g.getImageData(0, 0, 48, 30).data
      let L = 0,
        R = 0,
        dead = 0
      for (let k = 0; k < 1440; k++) {
        const v = d[k * 4] + d[k * 4 + 1] + d[k * 4 + 2]
        if (v < 4) dead++
        if (k % 48 < 24) L += v
        else R += v
      }
      const cv = document.querySelector('canvas')
      return {
        左: Math.round(L / 720),
        右: Math.round(R / 720),
        纯黑占比: +(dead / 1440).toFixed(2),
        画布: cv.width + 'x' + cv.height,
        显示: cv.clientWidth + 'x' + cv.clientHeight,
      }
    }, png.toString('base64'))
    console.log(mode, name, JSON.stringify(r))
    return r
  }
  await p.evaluate(() => {
    nc.startRun()
    nc.choose(nc.useGame.getState().offers[0])
    nc.live.sim.invulnerable = 999
  })
  await p.waitForTimeout(1200)
  const a = await look('before')
  if (mode === 'nan')
    await p.evaluate(() => {
      const { scene, THREE } = nc3,
        m = new THREE.Mesh(
          new THREE.PlaneGeometry(0.4, 0.4),
          new THREE.ShaderMaterial({
            uniforms: { z: { value: 0 } },
            vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
            fragmentShader: 'uniform float z; void main(){gl_FragColor=vec4(vec3(z/z),1.);}',
          }),
        )
      m.position.set(-3, 2, -4)
      m.frustumCulled = false
      scene.add(m)
    })
  else
    await p.evaluate(() => {
      for (let i = 0; i < 4; i++) setTimeout(() => window.ncDrop?.(), i * 900)
    })
  await p.waitForTimeout(mode === 'nan' ? 1500 : 5000)
  if (mode !== 'nan')
    console.log('画质级别', await p.evaluate(() => window.nc.perf.getState().level), '，画布应当变小')
  const c = await look('after')
  await b.close()
  const bad = c.纯黑占比 > a.纯黑占比 + 0.15 || c.左 < a.左 * 0.5 || c.右 < a.右 * 0.5
  console.log(mode, bad ? '画面坏了' : '画面完整')
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(mode, e.message.slice(0, 400))
  process.exit(1)
})
