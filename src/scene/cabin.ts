import * as THREE from 'three'
import { THEMES } from '../game/themes'
import crackUrl from '../assets/crack.jpg?url'
import { CFG, gearName } from '../game/config'
import { sandNear } from '../game/storm'
import { TIER_COLOR, live, useGame } from '../session'
import { BEND, NOISE, U, bend } from './shared'

const shade = new THREE.Color(),
  lit = new THREE.Color()
/** 车里：方向盘和座舱用车模自带的，仪表、两块小屏、后视镜是现场画的活画面，挡风玻璃上有雨和雨刮。 */
const FONT = '"Barlow Condensed", "PingFang SC", "Noto Sans CJK SC", sans-serif'
function panel(w: number, h: number, width: number, gain: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, (width * h) / w),
    bend(
      new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: new THREE.Color(gain, gain, gain) }),
    ),
  )
  m.frustumCulled = false
  return { m, x: c.getContext('2d')!, t, w, h }
}
export function makeCabin(model: THREE.Object3D) {
  const root = new THREE.Group(),
    column = model.getObjectByName('InteriorSteeringCylinder'),
    glass: THREE.Object3D[] = []
  const cloth = new Map<THREE.MeshStandardMaterial, THREE.Color>()
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const m = o.material as THREE.MeshStandardMaterial
    if (m.name === 'Glass') glass.push(o)
    if (/^Interior/.test(m.name)) cloth.set(m, m.color.clone())
  })
  // 原模型的方向盘是打着方向摆拍的，先归正，再绕转向柱转。
  const straight = column
      ? new THREE.Quaternion(column.quaternion.x, 0, 0, column.quaternion.w).normalize()
      : null,
    twist = new THREE.Quaternion(),
    axis = new THREE.Vector3(0, 1, 0)
  const cluster = panel(768, 256, 0.44, 1.5),
    route = panel(320, 200, 0.2, 1.25),
    state = panel(320, 200, 0.2, 1.25),
    mirror = panel(640, 150, 0.25, 1.1)
  cluster.m.position.set(0, 0.83, -1.22)
  cluster.m.rotation.x = -0.3
  route.m.position.set(-0.37, 0.7, -1.12)
  route.m.rotation.set(-0.4, 0.3, 0.1)
  state.m.position.set(0.37, 0.7, -1.12)
  state.m.rotation.set(-0.4, -0.3, -0.1)
  mirror.m.position.set(0, 1.158, -0.9)
  mirror.m.rotation.x = 0.22
  const shell = new THREE.MeshStandardMaterial({ color: '#0b0d11', roughness: 0.6, metalness: 0.2 })
  for (const p of [cluster, route, state, mirror]) {
    const g = p.m.geometry as THREE.PlaneGeometry,
      b = new THREE.Mesh(
        new THREE.BoxGeometry(g.parameters.width + 0.016, g.parameters.height + 0.016, 0.014).translate(
          0,
          0,
          -0.009,
        ),
        bend(shell.clone()),
      )
    b.frustumCulled = false
    p.m.add(b)
  }
  const strip = bend(new THREE.MeshBasicMaterial({ toneMapped: false })),
    tube = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          [
            [-0.7, 0.6, -0.72],
            [-0.6, 0.62, -1.08],
            [-0.3, 0.65, -1.3],
            [0, 0.66, -1.36],
            [0.3, 0.65, -1.3],
            [0.6, 0.62, -1.08],
            [0.7, 0.6, -0.72],
          ].map((p) => new THREE.Vector3(...(p as [number, number, number]))),
        ),
        48,
        0.004,
        6,
      ),
      strip,
    )
  tube.frustumCulled = false
  const lamp = new THREE.PointLight('#ffffff', 0, 2.6, 1.4)
  lamp.position.set(0, 0.92, -0.45)
  mirror.m.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      ;(o.material as THREE.Material).transparent = true
      o.renderOrder = o === mirror.m ? 8 : 7
    }
  })
  root.add(cluster.m, route.m, state.m, mirror.m, tube)
  // 雨刮扫过的地方干净，之后雨点再一颗颗长回来；进隧道就停雨。
  // 玻璃很斜，默认的缩小采样会把细裂纹抹没。
  const crack = new THREE.TextureLoader().load(crackUrl)
  crack.generateMipmaps = false
  crack.minFilter = THREE.LinearFilter
  const shield = model.getObjectByName('BodyWindshield') as THREE.Mesh | undefined,
    wet = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uBend: U.bend,
        time: U.time,
        dry: U.tunnel,
        uSky: U.sky,
        flash: U.flash,
        hurt: U.hurt,
        crack: { value: crack },
        eye: { value: new THREE.Vector3() },
      },
      vertexShader: `
        ${BEND} uniform vec3 eye;
        varying vec2 q;
        varying vec3 ray;
        varying float far;
        void main(){
          q=position.xy;
          ray=position-eye;
          vec4 m=modelViewMatrix*vec4(position,1.);
          far=length(m.xyz);
          gl_Position=projectionMatrix*bent(m);
        }
      `,
      fragmentShader: `
        uniform float time,dry,flash;
        uniform vec4 uSky;
        uniform vec3 hurt;
        uniform sampler2D crack;
        varying vec2 q;
        varying vec3 ray;
        varying float far;
        ${NOISE}
        const float T=1.7,A=1.75;
        float swing(float t){
          return A*(.5-.5*cos(t/T*6.2832));
        }
        void main(){
          vec2 p=vec2(q.x,q.y+.93);
          float since=9.,blade=0.,t=mod(time,T);
          for(int i=0;i<2;i++){
            vec2 v=p-vec2(i==0?-.62:.12,0.);
            float r=length(v),th=atan(v.y,-v.x)-.12;
            if(r<1.02&&th>0.&&th<A){
              float k=acos(clamp(1.-2.*th/A,-1.,1.))/6.2832*T;
              since=min(since,min(mod(t-k,T),mod(t+k,T)));
            }
            blade=max(blade,(1.-smoothstep(.013,.019,abs(th-swing(t))*r))*step(r,1.02)*step(.05,r));
          }
          float a=0.,l=0.;
          for(int k=0;k<2;k++){
            vec2 g=p*(k==0?52.:96.),c=floor(g);
            float h=h21(c+float(k)*17.),grow=smoothstep(h*T*.8,h*T*.8+.25,since);
            vec2 o=fract(g)-.5-(vec2(h21(c+3.),h21(c+9.))-.5)*.5;
            o.y*=.8;
            float rad=(1.-uSky.z*.6)*(.12+.24*h21(c+5.))*grow*step(h,.46*min(1.,uSky.x*1.3+uSky.z*.5))*step(dry,h*.6+.2)*(k==0?smoothstep(.28,.45,far):1.), d=length(o)/max(rad,.001);
            if(d<1.){
              vec2 e=o/max(rad,.001);
              float rim=smoothstep(.35,.95,d);
              a=max(a,.10+.30*rim);
              l=max(l,rim*smoothstep(.1,-.8,e.y)*.75+smoothstep(.20,.05,length(e-vec2(-.28,.42)))*.9);
            }
          }
          blade*=smoothstep(.01,.05,uSky.x+uSky.z);
          vec3 col=mix(vec3(.50,.58,.74)*l,vec3(.55,.60,.68)*(.5+l*.5),uSky.z)*(1.+flash*2.);
          /* 裂纹从右侧撞点往外长，伤得越重爬得越远 */ /* 按驾驶座看出去的方向贴，不然会被斜玻璃拉长 */ vec2 look=vec2(-ray.x,ray.z)/max(.05,-ray.y), cu=vec2(.757,.35)+(look-vec2(.44,.04))*vec2(.50,.75);
          if(hurt.z>.05&&cu.x>0.&&cu.x<1.&&cu.y>0.&&cu.y<1.){
            float reach=length((cu-vec2(.757,.35))*vec2(1.5,1.)), cr=smoothstep(.12,.65,texture2D(crack,cu).r)*(1.-smoothstep(hurt.z*.75,hurt.z*.75+.16,reach));
            col=mix(col,vec3(.62,.70,.82)*(1.+flash*2.),cr);
            a=max(a,cr*.85);
          }
          gl_FragColor=vec4(mix(col,vec3(.006),blade),max(a*smoothstep(.06,.14,far),blade*.96));
        }
      `,
    })
  if (shield) {
    const m = new THREE.Mesh(shield.geometry, wet)
    m.onBeforeRender = () => {
      if (!eyed) {
        eyed = true
        m.worldToLocal(
          (wet.uniforms.eye!.value as THREE.Vector3).set(
            root.getWorldPosition(new THREE.Vector3()).x,
            1.065,
            -0.47,
          ),
        )
      }
    }
    let eyed = false
    m.frustumCulled = false
    m.renderOrder = 6
    shield.parent!.add(m)
    m.position.copy(shield.position)
    m.quaternion.copy(shield.quaternion)
    m.scale.copy(shield.scale)
    root.userData.wet = m
  }
  const rain = root.userData.wet as THREE.Mesh | undefined,
    tint = new THREE.Color()
  let next = 0,
    turn = 0
  const label = (
    x: CanvasRenderingContext2D,
    s: string,
    px: number,
    py: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'left',
  ) => {
    x.font = `600 ${size}px ${FONT}`
    x.fillStyle = color
    x.textAlign = align
    x.fillText(s, px, py)
  }
  const paint = () => {
    const s = live.sim,
      tier = TIER_COLOR[s.tier]!,
      on = s.boosting ? live.flame : tier
    {
      const { x, w, h, t } = cluster,
        n = 32,
        electric = s.vehicle === 'electric',
        rpm = Math.min(1, s.rpm)
      x.fillStyle = '#04060a'
      x.fillRect(0, 0, w, h)
      for (let i = 0; i < n; i++) {
        const k = (i + 1) / n,
          y = 34 - Math.sin((i / (n - 1)) * Math.PI) * 16,
          // 电车：前十格往左是回收，后面往右是输出
          p = i < 10 ? (i - 10) / 10 : (i - 9) / 22,
          lit = !electric ? k <= rpm : p < 0 ? s.power <= p : s.power >= p
        x.fillStyle = !lit ? '#1a2029' : electric ? (p < 0 ? '#38e0a0' : on) : k > 0.86 ? '#ff3a30' : on
        x.fillRect(28 + i * 22.4, y, 15, 34)
      }
      label(
        x,
        electric ? (s.gear < 0 ? 'R' : 'D') : gearName(s.gear),
        w / 2,
        214,
        150,
        !electric && rpm > 0.88 ? '#ff5a4a' : '#f4f7fb',
        'center',
      )
      label(x, String(Math.round(Math.abs(s.v) * 3.6)), 236, 196, 104, '#f4f7fb', 'right')
      label(x, 'km/h', 236, 232, 28, '#7f8b9b', 'right')
      label(x, '氮气', 540, 128, 28, '#7f8b9b')
      x.fillStyle = '#1a2029'
      x.fillRect(540, 144, 190, 20)
      x.fillStyle = live.flame
      x.fillRect(540, 144, 1.9 * Math.min(100, s.nitro), 20)
      if (electric) {
        // 氮气下面细细一条是存的电，满了发亮
        x.fillStyle = '#1a2029'
        x.fillRect(540, 170, 190, 7)
        x.fillStyle = s.launchReady ? '#dffcff' : '#3fd0ff'
        x.fillRect(540, 170, 190 * s.charge, 7)
      }
      label(x, '漂移', 540, 216, 34, s.drift ? '#ffb54a' : '#2a323d')
      label(x, '手刹', 640, 216, 34, s.handbrake ? '#ff4a3c' : '#2a323d')
      t.needsUpdate = true
    }
    {
      // 前方 420 米的路形
      const { x, w, h, t } = route
      x.fillStyle = '#060a10'
      x.fillRect(0, 0, w, h)
      let a = 0,
        px = w / 2,
        py = h - 22
      const step = 7,
        pts: [number, number, boolean][] = [[px, py, false]]
      for (let d = 0; d < 420; d += step) {
        const at = s.s + d,
          q = s.turns.find((o) => at >= o.s && at < o.s + o.len)
        if (q) a += q.k * step
        px += Math.sin(a) * 2.9
        py -= Math.cos(a) * 2.9
        pts.push([px, py, !!q && Math.abs(q.k) > 0.0035])
      }
      x.lineCap = 'round'
      for (const [width, plain] of [
        [20, '#1d2734'],
        [9, '#7fb4ff'],
      ] as const)
        for (let i = 1; i < pts.length; i++) {
          x.beginPath()
          x.lineWidth = width
          x.strokeStyle = width < 10 && pts[i]![2] ? '#ff4d4d' : plain
          x.moveTo(pts[i - 1]![0], pts[i - 1]![1])
          x.lineTo(pts[i]![0], pts[i]![1])
          x.stroke()
        }
      x.fillStyle = '#fff'
      x.beginPath()
      x.moveTo(w / 2, h - 38)
      x.lineTo(w / 2 - 11, h - 12)
      x.lineTo(w / 2 + 11, h - 12)
      x.fill()
      const turnAt = s.turns.find((q) => q.s > s.s)
      label(x, turnAt ? `${Math.round(turnAt.s - s.s)} 米` : '直路', 14, 36, 30, '#e6edf6')
      label(x, s.inTunnel ? '隧道' : THEMES[s.themeHere].name, w - 14, 36, 26, '#7f8b9b', 'right')
      t.needsUpdate = true
    }
    {
      const { x, w, h, t } = state,
        close = sandNear(s)
      x.fillStyle = close > 0.45 && s.time % 0.5 < 0.25 ? '#2b1c0a' : '#060a10'
      x.fillRect(0, 0, w, h)
      label(x, '沙暴', 14, 36, 26, '#7f8b9b')
      label(
        x,
        `${Math.max(0, Math.round(s.storm))} 米`,
        w - 14,
        40,
        40,
        close > 0.45 ? '#ffab4a' : '#e6edf6',
        'right',
      )
      x.fillStyle = '#1a2029'
      x.fillRect(14, 58, w - 28, 10)
      x.fillStyle = close > 0.45 ? '#ff9a3c' : '#7fb4ff'
      x.fillRect(14, 58, (w - 28) * Math.min(1, s.storm / CFG.storm.max), 10)
      label(x, `${s.combo}`, 14, 164, 92, tier)
      label(x, '连击', 14, 190, 24, '#7f8b9b')
      label(x, '车况', w - 14, 122, 26, '#7f8b9b', 'right')
      for (let i = 0; i < Math.max(3, s.armor); i++) {
        x.fillStyle = i < s.armor ? '#f4f7fb' : '#2a323d'
        x.fillRect(w - 14 - (i + 1) * 34, 140, 26, 16)
      }
      t.needsUpdate = true
    }
    {
      // 后视镜：追上来的车灯、压过来的沙墙，还有后座的人影
      const { x, w, h, t } = mirror,
        close = Math.max(0, Math.min(1, 1 - s.storm / 170)),
        hz = h * 0.42,
        g = x.createLinearGradient(0, 0, 0, h)
      // 镜子里的天和路跟着外面的天色走
      const day = U.day.value.x * (1 - U.tunnel.value),
        tint = (night: string, light: THREE.Vector3, k: number) =>
          shade
            .set(night)
            .lerp(lit.setRGB(light.x * k, light.y * k, light.z * k), day)
            .getStyle()
      g.addColorStop(0, tint('#0a0f1a', U.zen.value, 0.75))
      g.addColorStop(
        0.42,
        tint(
          `rgb(${Math.round(22 + close * 92)},${Math.round(26 + close * 52)},${Math.round(40 - close * 2)})`,
          U.hor.value,
          0.7,
        ),
      )
      g.addColorStop(0.46, tint('#0c0f15', U.amb.value, 0.13))
      g.addColorStop(1, tint('#161a22', U.amb.value, 0.18))
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      const mid = w / 2 + s.k * 9000
      x.strokeStyle = '#8d97a6'
      x.lineWidth = 3
      for (const e of [-7.2, -3.6, 0, 3.6, 7.2]) {
        x.globalAlpha = Math.abs(e) > 7 ? 0.7 : 0.3
        x.beginPath()
        x.moveTo(mid, hz)
        x.lineTo(w / 2 - (e - s.x) * 62, h)
        x.stroke()
      }
      x.globalAlpha = 1
      if (close > 0) {
        // 一堵沙墙：离得越近顶越高，根部顺着路面往镜子跟前铺。
        const tall = close ** 1.6 * hz * 1.25,
          foot = hz + 4 + close ** 3 * (h - hz)
        for (const [n, tone] of [
          [0, '104,74,42'],
          [1, '134,97,56'],
        ] as const) {
          x.fillStyle = `rgba(${tone},${0.35 + close * 0.5})`
          x.beginPath()
          x.moveTo(0, foot)
          for (let i = 0; i <= 32; i++)
            x.lineTo(
              (i / 32) * w,
              hz -
                tall *
                  (1 - n * 0.35) *
                  (0.72 +
                    0.18 * Math.sin(i * 0.9 + s.time * 1.1 + n * 2) +
                    0.1 * Math.sin(i * 2.3 - s.time * 1.9)),
            )
          x.lineTo(w, foot)
          x.fill()
        }
      }
      for (const o of s.vehicles.filter((q) => q.s < s.s - 3 && q.s > s.s - 120).sort((p, q) => p.s - q.s)) {
        const d = s.s - o.s,
          k = 620 / (d + 6),
          px = mid + (w / 2 - mid) * Math.min(1, 9 / d) - (o.x - s.x) * k * 0.55,
          py = hz + k * 0.7,
          z = Math.max(2.5, k * 0.13)
        x.fillStyle = tint('#05070a', U.amb.value, 0.09)
        x.fillRect(px - z * 3.4, py - z * 4, z * 6.8, z * 4.6)
        x.fillStyle = o.rival ? o.rival.color : '#fff3d6'
        for (const e of [-1, 1]) {
          x.globalAlpha = 0.3
          x.beginPath()
          x.arc(px + e * z * 2.4, py - z, z * (1.9 - day), 0, 7)
          x.fill()
          x.globalAlpha = 1
          x.beginPath()
          x.arc(px + e * z * 2.4, py - z, z * 0.8, 0, 7)
          x.fill()
        }
      }
      useGame
        .getState()
        .seated.slice(0, 3)
        .forEach((o, i) => {
          const px = [w * 0.13, w * 0.87, w * 0.3][i]!
          x.fillStyle = '#05070b'
          x.beginPath()
          x.arc(px, h - 58, 27, 0, 7)
          x.fill()
          x.beginPath()
          x.ellipse(px, h + 8, 62, 46, 0, 0, 7)
          x.fill()
          x.strokeStyle = o.member.color
          x.globalAlpha = 0.75
          x.lineWidth = 3
          x.beginPath()
          x.arc(px, h - 58, 27, -2.6, -0.5)
          x.stroke()
          x.globalAlpha = 1
        })
      t.needsUpdate = true
    }
  }
  root.visible = false
  if (rain) rain.visible = false
  return {
    root,
    lamp,
    update(dt: number, inside: boolean, hood: boolean) {
      if (column && straight) {
        turn +=
          ((live.sim.drift ? live.input.steer * 1.7 : -live.input.steer * 1.05 - live.sim.k * 90) - turn) *
          (1 - Math.exp(-dt * 9))
        column.quaternion.copy(straight).multiply(twist.setFromAxisAngle(axis, turn))
      }
      root.visible = inside
      for (const g of glass) g.visible = !inside
      if (rain) rain.visible = inside
      void hood
      for (const [m, c] of cloth) m.color.copy(c).multiplyScalar(inside ? 0.38 : 1)
      const s = live.sim
      tint.set(s.boosting ? live.flame : TIER_COLOR[s.tier]!)
      lamp.color.copy(tint).lerp(mixWhite, 0.45)
      lamp.intensity = inside
        ? 0.22 + U.tunnel.value * 0.3 + U.flash.value * 0.6 + (s.boosting ? 0.15 : 0)
        : 0
      strip.color.copy(tint).multiplyScalar(s.boosting ? 3 : 1.5)
      if (inside && (next -= dt) <= 0) {
        next = 1 / 30
        paint()
      }
    },
  }
}
const mixWhite = new THREE.Color('#dfe8f5')
