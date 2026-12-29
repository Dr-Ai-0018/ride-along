import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { ShaderPass, ToneMappingMode } from 'postprocessing'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import nightUrl from '../assets/night.hdr?url'
import { ROAD_HALF } from '../game/config'
import { sandNear } from '../game/storm'
import { rememberCard } from '../feedback'
import { LEVELS, frame, usePerf } from '../perf'
import { advance, live, useGame } from '../session'
import { Debris } from './Debris'
import { Lamps } from './Lamps'
import { Mist } from './Mist'
import { Delivery, Items, Player, rig } from './Player'
import { Road } from './Road'
import { Traffic } from './Traffic'
import { World } from './World'
import { City } from './City'
import { Mountain } from './Mountain'
import { Gate } from './Gate'
import { Tunnel } from './Tunnel'
import { Turns } from './Turns'
import { Skid } from './Skid'
import { Contact } from './Contact'
import { Falling } from './Falling'
import { Sand } from './Sand'
import { daylight, skyBall } from './daylight'
import { LOOKS } from './looks'
import { NOISE, U, calm, passage, syncZone, veer } from './shared'

const smear = {
  k: { value: 0 },
  veil: { value: 1 },
  at: { value: new THREE.Vector2(0.5, 0.56) },
  car: { value: new THREE.Vector2(0.5, 0.3) },
}
const HAZE = new THREE.Color('#5a616c'),
  SAND = new THREE.Color('#6b533b'),
  sky4 = new THREE.Vector4()
const mark = new THREE.Vector3(),
  mark2 = new THREE.Color(),
  mark3 = new THREE.Color(),
  horizon = new THREE.Color(),
  LAB = location.hash === '#lab'
function Driver() {
  const { camera, scene, gl, get: state } = useThree(),
    cam = useRef({
      x: 0,
      fov: 40,
      side: 1,
      low: 0,
      yaw: 0,
      by: 0,
      t: 0,
      next: 3,
      clock: 0,
      head: 0,
      fog: new THREE.Color('#0d111b'),
    })
  useEffect(() => {
    if (location.hash === '#lab') Object.assign(window, { nc3: { scene, camera, gl, THREE, state } })
  }, [scene, camera, gl, state])
  useFrame((_, raw) => {
    advance(raw)
    const dt = Math.min(raw, 0.05),
      s = live.sim,
      c = cam.current,
      { phase, paused } = useGame.getState(),
      // 过站选人时镜头不动，速度感跟着世界一起慢下来。
      driving = phase === 'run' || phase === 'station',
      k = 1 - Math.exp(-raw * 7),
      pc = camera as THREE.PerspectiveCamera
    if (!paused) c.t += dt * live.flow
    U.s.value = s.s % 6300
    U.odo.value = s.s
    U.salt.value = (s.seed % 7919) * 0.0127
    U.time.value = c.t
    syncZone()
    const quick = driving
      ? THREE.MathUtils.clamp((s.v - 34) / 42, 0, 1) ** 1.25 * 0.85 + (s.boosting ? 0.25 : 0)
      : 0
    U.rush.value += (Math.min(1, quick) * live.flow - U.rush.value) * (1 - Math.exp(-dt * 3.5))
    const rush = U.rush.value
    const { mix, roof } = passage(),
      from = LOOKS[s.zone.from],
      to = LOOKS[s.zone.to],
      blend = (a: number, b: number) => a + (b - a) * mix,
      ease = c.t < 0.2 ? 1 : 1 - Math.exp(-raw * 4)
    U.cool.value += (blend(+from.cool, +to.cool) - U.cool.value) * ease
    U.far.value += (blend(+from.skyline, +to.skyline) - U.far.value) * ease
    U.tunnel.value += (roof - U.tunnel.value) * (1 - Math.exp(-dt * 14))
    U.ramp.value = s.rampEnd < -1e8 ? 1e4 : s.s - s.rampEnd
    // 看到什么弯就要开什么弯：把玩法里最近的三个弯换算成离镜头的距离。
    const eye = pc.position.z,
      near = s.turns.filter((q) => q.s + q.len > s.s - eye).slice(0, 3),
      flat = 1.35 - c.side * 1.1
    for (let i = 0; i < 3; i++) {
      const q = near[i],
        a = q ? q.s - s.s + eye : 0
      if (q) U.bend.value[i]!.set(Math.max(0, a), q.len + Math.min(0, a), q.k * flat, 0)
      else U.bend.value[i]!.set(0, 1, 0, 0)
    }
    c.by +=
      (-0.00005 +
        (Math.sin(s.s / 260 + U.salt.value) * 0.75 + Math.sin(s.s / 430 + U.salt.value * 2.7) * 0.6) *
          blend(from.wave, to.wave) -
        c.by) *
      ease
    U.bend.value[3]!.x = c.by
    if (driving && !paused) U.heading.value += s.k * s.v * dt * live.flow
    c.yaw += ((veer(85) / 85) * 13 * (1 - c.side) - c.yaw) * (1 - Math.exp(-dt * 4))
    // 沙暴越近雾越浓越黄，进了隧道能喘口气；被吞之后再往上加。
    const sand = U.sand.value,
      open = 1 - 0.55 * U.tunnel.value,
      out = phase !== 'menu' && phase !== 'pick' && phase !== 'wall'
    sand.x += ((out ? sandNear(s) : 0) * open - sand.x) * (1 - Math.exp(-raw * 3))
    sand.y += ((out ? s.engulf : 0) - sand.y) * (1 - Math.exp(-raw * 5))
    const dust = sand.x ** 1.7 * 0.95 + sand.y * 1.1
    // 天气平时按里程慢慢变，只有换局和首页点选是突然的，这里再抹平一次。
    const sky = s.sky,
      turnover = c.t < 0.2 ? 1 : 1 - Math.exp(-raw * 2.5)
    U.sky.value.lerp(
      sky4.set(sky.rain, sky.wet, sky.snow, sky.fog * (1 - 0.75 * U.tunnel.value) + dust),
      turnover,
    )
    U.clear.value +=
      (Math.max(0, 1 - 2 * Math.max(sky.wet, sky.fog, sky.flake, dust)) - U.clear.value) * turnover
    // 天上的钟点：平时跟着里程走。
    const lab = LAB ? (window as { ncClock?: number }).ncClock : undefined,
      clock = lab ?? (out ? s.clock : live.show)
    // 换局直接到位，不把一天倒着放一遍；暂停时太阳也停
    const jump = c.t < 0.2 || lab !== undefined || Math.abs(clock - c.clock) > 1.5
    if (jump || !paused) c.clock += (clock - c.clock) * (jump ? 1 : turnover)
    const cover = Math.min(
      1,
      Math.max(sky.rain * 0.85, sky.flake * 0.85, sky.fog * 0.95, sky.wet * 0.22, dust),
    )
    daylight(c.clock, cover, paused ? 0 : raw, jump)
    const day = U.day.value.x
    // 雾和雪会把城里的灯光散开，天色反而亮一点。
    c.fog.lerp(
      mark2
        .set(from.fog)
        .lerp(mark3.set(to.fog), mix)
        .lerp(HAZE, sky.fog * 0.85),
      ease,
    )
    U.fog.value.copy(c.fog).lerp(horizon.setRGB(...U.hor.value.toArray()), day)
    U.fog.value.lerp(
      mark2.copy(SAND).multiplyScalar(1 + U.day.value.z * 0.9),
      Math.min(0.94, sand.x ** 1.2 * 0.9 + sand.y),
    )
    ;(scene.background as THREE.Color | null)?.copy(U.fog.value)
    if ((c.next -= dt) < 0) {
      const bolt = s.sky.thunder > 0.4
      c.next = bolt ? 3 + Math.random() * 5 : 1
      if (bolt) live.thunder++
      if (!calm && bolt) {
        U.bolt.value.set(U.heading.value + (Math.random() - 0.5) * 1.1, Math.random() * 60)
        live.flash = Math.max(live.flash, 0.75)
      }
    }
    if (live.flash < 0.05) U.bolt.value.y = -1 // 撞车也会闪一下白，那种不劈闪电
    U.flash.value = calm ? 0 : live.flash * 0.7 * (1 - U.tunnel.value)
    const boost = s.boosting ? 1 : 0,
      choosing = phase === 'pick',
      showcase = phase === 'menu' || choosing ? 1 : 0
    c.low += ((choosing ? 1 : 0) - c.low) * (1 - Math.exp(-dt * 4))
    c.side += (showcase - c.side) * (1 - Math.exp(-raw * 2.2))
    c.x += (s.x * 0.86 - c.x) * k
    const narrow = innerWidth < innerHeight ? 1 : 0,
      fov =
        (showcase ? 40 : 54 + (calm ? 0.3 : rush) * 21) +
        (calm ? 0 : boost * 9 + (driving ? s.heat * 1.6 : 0)) +
        narrow * 12
    c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 5))
    pc.fov = c.fov
    pc.updateProjectionMatrix()
    const sh = calm
        ? 0
        : live.shake * 0.35 +
          Math.max(0, rush - 0.55) * 0.035 * (1 - c.side) +
          sand.x ** 3 * 0.018 +
          sand.y * 0.05,
      q = c.side,
      orbit = Math.sin(c.t * 0.13) * 0.5
    pc.position.set(
      THREE.MathUtils.lerp(
        c.x,
        Math.min(
          s.x + 5.2 + orbit * 2,
          s.zone.half > 0 && Math.abs(s.s - s.zone.at) < s.zone.half + 14 ? 8.2 : 99,
        ),
        q,
      ) +
        (Math.random() - 0.5) * sh,
      THREE.MathUtils.lerp(3.35 - (calm ? 0 : rush * 0.75), 1.55, q) + (Math.random() - 0.5) * sh,
      THREE.MathUtils.lerp(8.2 - (calm ? 0 : rush * 1.5) + boost * 0.4, 7.6, q),
    )
    pc.lookAt(
      THREE.MathUtils.lerp(c.x + (s.x - c.x) * 0.4 + c.yaw, s.x - (narrow ? 1.6 : 8.2), q),
      THREE.MathUtils.lerp(1.15, 1.35 + c.low * 2.5 - narrow * (1 - c.low) * 3.4, q),
      THREE.MathUtils.lerp(-13, -5, q),
    )
    pc.rotateZ(calm ? 0 : -s.vx * 0.0016 - s.k * s.v * 0.16 * (1 - q) - s.drift * 0.02)
    if (phase === 'wall') {
      // 大屏的几个机位，每个都在慢慢推；换机位时界面先叠一层上一帧
      const [px, py, pz, tx, ty, tz, wide] = SHOTS[live.wall.shot % SHOTS.length]!,
        t = c.t * 0.21,
        drift = calm ? 0 : 1
      pc.position.set(
        px + s.x * 0.8 + Math.sin(t) * 0.5 * drift,
        py + Math.sin(t * 0.7) * 0.12 * drift,
        pz + Math.cos(t * 0.9) * 0.9 * drift,
      )
      pc.lookAt(tx + s.x * 0.8 + c.yaw * (tz < -20 ? 1 : 0), ty, tz)
      pc.fov = wide + narrow * 14
      pc.updateProjectionMatrix()
    }
    // 坐进车里：头跟着车身走，但只转一半，眼睛始终往弯里看。
    const view = useGame.getState().view,
      inside = (driving || phase === 'over') && view !== 'chase',
      clip = inside ? 0.06 : 0.3
    if (pc.near !== clip) {
      pc.near = clip
      pc.updateProjectionMatrix()
    }
    if (inside) {
      const hood = view === 'hood',
        z = hood ? -1.05 : -0.47,
        look = rig.yaw * 0.55 - c.yaw * 0.012
      c.head += (THREE.MathUtils.clamp(-s.vx * 0.006 - s.k * s.v * 0.12, -0.05, 0.05) - c.head) * k
      pc.fov = (hood ? 58 : 65) + (calm ? 0 : rush * 14 + boost * 5) + narrow * 14
      pc.updateProjectionMatrix()
      const jolt = calm ? 0 : live.shake * 0.06 + boost * 0.0025 + sand.y * 0.004
      pc.position.set(
        s.x + Math.sin(rig.yaw) * z + c.head + (Math.random() - 0.5) * jolt,
        (hood ? 1.12 : 1.065) + (Math.random() - 0.5) * jolt,
        Math.cos(rig.yaw) * z + (calm ? 0 : boost * 0.03),
      )
      pc.rotation.set(
        (hood ? -0.05 : -0.1) + rig.pitch * 0.4,
        look,
        calm ? 0 : rig.roll * 0.6 - s.k * s.v * 0.1,
        'YXZ',
      )
    }
    // 画面边缘按速度往外拖，车身和正前方保持清楚；坐在车里时座舱不能糊，就不开。
    {
      const at = mark.set(s.x, 0.8, 0).project(pc)
      smear.car.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5)
      smear.at.value.set(0.5 + c.yaw * 0.012, 0.56)
      smear.k.value =
        calm || view === 'cabin' || !LEVELS[usePerf.getState().level]!.smear ? 0 : rush * 0.075 * (1 - c.side)
      // 坐在车里沙隔着玻璃，盖得轻一些。
      smear.veil.value = view === 'cabin' ? 0.45 : 1
    }
    // 得分从车边跳出来：把车的位置投到屏幕上，交给界面。
    if (driving) {
      pc.updateMatrixWorld()
      const v = inside ? mark.set(0, 0.16, 0) : mark.set(s.x, 1.5, 0).project(pc),
        st = document.documentElement.style
      st.setProperty('--day', (U.day.value.z * (1 - U.tunnel.value)).toFixed(2))
      st.setProperty('--cx', `${((v.x * 0.5 + 0.5) * 100).toFixed(1)}vw`)
      st.setProperty('--cy', `${((0.5 - v.y * 0.5) * 100).toFixed(1)}vh`)
    }
  }, -1)
  return null
}
/** 换局、回首页会换一条全新的路：留住上一帧叠在上面化开，不硬切。 */
function Still() {
  const { gl, advance: draw } = useThree()
  useEffect(() => {
    const lab = location.hash === '#lab',
      film = document.createElement('canvas'),
      ctx = film.getContext('2d')
    film.className = 'still'
    gl.domElement.parentElement?.append(film)
    live.still = () => {
      if (!ctx || document.hidden || (lab && !(window as { ncStill?: boolean }).ncStill)) return
      // 画布画完就会被清掉，得当场再画一帧才拍得到
      draw(performance.now())
      film.width = Math.min(1600, gl.domElement.width)
      film.height = Math.round((film.width * gl.domElement.height) / gl.domElement.width)
      ctx.drawImage(gl.domElement, 0, 0, film.width, film.height)
      film.getAnimations().forEach((a) => a.cancel())
      film.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.4,0,.3,1)' })
    }
    return () => {
      live.still = null
      film.remove()
    }
  }, [gl, draw])
  return null
}
/** 机位：站哪（x y z）、看哪（x y z）、视角多宽。车头朝 -z。 */
const SHOTS = [
  [-1.6, 6.4, 15, 1.2, -1.6, -26, 50],
  [3.6, 0.95, -6.8, -0.9, -0.1, 1.2, 46],
  [-9, 15, 27, 5, -7, -52, 52],
  [2.5, 0.75, 6.2, -0.9, 0.35, -12, 56],
] as const
function Light() {
  const hdr = useLoader(HDRLoader, nightUrl),
    { gl, scene } = useThree(),
    env = useRef<{
      pm: THREE.PMREMGenerator
      ball: THREE.Scene
      /** 夜里一直用实拍烤好的那张。 */ night: THREE.WebGLRenderTarget
      rt: THREE.WebGLRenderTarget | null
      wait: number
      hot: number
      sun: THREE.Vector3
    } | null>(null),
    sun = useRef<THREE.DirectionalLight>(null),
    dome = useRef<THREE.HemisphereLight>(null),
    moon = useRef<THREE.Group>(null)
  useEffect(() => {
    // 环境图里的路灯亮上百倍，细棱反射会满车碎闪；先封顶再生成反射。
    const px = hdr.image.data as unknown as Uint16Array,
      cap = THREE.DataUtils.toHalfFloat(5)
    for (let i = 0; i < px.length; i++) if (i % 4 !== 3 && px[i]! > cap) px[i] = cap
    hdr.needsUpdate = true
    hdr.mapping = THREE.EquirectangularReflectionMapping
    const pm = new THREE.PMREMGenerator(gl),
      ball = skyBall(hdr)
    env.current = {
      pm,
      ball,
      night: pm.fromEquirectangular(hdr),
      rt: null,
      wait: 0,
      hot: -1,
      sun: new THREE.Vector3(),
    }
    scene.environmentIntensity = 0.32
    useGame.setState({ ready: true })
    return () => {
      scene.environment = null
      env.current?.rt?.dispose()
      env.current?.night.dispose()
      ball.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      })
      pm.dispose()
    }
  }, [hdr, gl, scene])
  useFrame((_, raw) => {
    const e = env.current,
      open = 1 - U.tunnel.value,
      { x: day, z: bright } = U.day.value,
      hot = U.sunC.value
    if (!e) return
    // 天色或太阳方向变了一截才重烤，两次至少隔 0.7 秒，手机上也不连着卡。
    e.wait -= raw
    if (day <= 0) scene.environment = e.night.texture
    else {
      const tone = hot.x * 4 + U.hor.value.x * 14 + U.zen.value.z * 14 + day * 12,
        moved = Math.abs(tone - e.hot) > 0.8 || (hot.x > 0.3 && e.sun.dot(U.sunD.value) < 0.985)
      if (!e.rt || (moved && e.wait < 0)) {
        const old = e.rt
        e.rt = e.pm.fromScene(e.ball, 0, 0.1, 50, { size: 128 })
        e.hot = tone
        e.sun.copy(U.sunD.value)
        e.wait = 0.7
        old?.dispose()
      }
      scene.environment = e.rt.texture
    }
    scene.environmentIntensity = 0.32 * (1 - day * 0.6 * U.tunnel.value)
    if (sun.current) {
      sun.current.position.copy(U.sunD.value).multiplyScalar(30)
      sun.current.position.y = Math.max(sun.current.position.y, 0.4)
      sun.current.color.setRGB(hot.x, hot.y, hot.z)
      sun.current.intensity = open * 1.15
    }
    if (dome.current) {
      const a = U.amb.value
      dome.current.color.setRGB(a.x, a.y, a.z)
      dome.current.groundColor.setRGB(a.x * 0.35, a.y * 0.34, a.z * 0.32)
      dome.current.intensity = open * 1.1
    }
    if (moon.current)
      for (const l of moon.current.children as THREE.Light[])
        l.intensity = (l.userData.k ?? 1) * (1 - bright * 0.85)
  })
  return (
    <>
      <group ref={moon}>
        <directionalLight color="#ffc48a" userData={{ k: 1.1 }} position={[-12, 18, 14]} />
        <directionalLight color="#8fb0ff" position={[14, 12, -20]} />
      </group>
      <directionalLight ref={sun} intensity={0} />
      <hemisphereLight ref={dome} intensity={0} />
    </>
  )
}
/** 泛光之前的清洗：一个 NaN/Inf 像素会被泛光逐级放大成整屏黑，必须是独立的一遍。按位判断，避免被驱动优化掉。 */
const scrub = () =>
  new ShaderPass(
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        inputBuffer: { value: null },
        uK: smear.k,
        uAt: smear.at,
        uCar: smear.car,
        uVeil: smear.veil,
        uSand: U.sand,
        uFogC: U.fog,
        time: U.time,
      },
      vertexShader:
        'varying vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }',
      fragmentShader: `
        uniform highp sampler2D inputBuffer;
        uniform float uK,uVeil,time;
        uniform vec2 uAt,uCar,uSand;
        uniform vec3 uFogC;
        varying vec2 u;
        ${NOISE}
        float ok(float x){
          return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u?0.:clamp(x,0.,14.);
        }
        vec3 tap(vec2 p){
          vec4 c=texture2D(inputBuffer,p);
          return vec3(ok(c.r),ok(c.g),ok(c.b));
        }
        void main(){
          vec3 c=tap(u);
          if(uK>.002){
            vec2 d=u-uAt, o=(u-uCar)/vec2(.17,u.y<uCar.y?.40:.21); /* 车尾后面的火和电弧也保持清楚 */
            float k=uK*smoothstep(.12,.6,length(d))*mix(1.,.22,smoothstep(-.02,.10,d.y))*(1.-exp(-dot(o,o)*dot(o,o))), j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
            if(k>.001){
              for(int i=1;i<8;i++) c+=tap(u-d*k*(float(i)-j));
              c/=8.;
            }
          }
          /* 沙幕：从画面边缘往中间合，被吞到底时只剩一点影子 */
          float amt=uSand.x*uSand.x*.42+uSand.y*.95;
          if(amt>.01){
            vec2 p=(u-vec2(.5,.52))*vec2(1.25,1.05);
            float n=fbm(p*vec2(3.2,4.2)+vec2(sin(time*.5)*.6,time*.9))*.62+fbm(p*vec2(7.,2.6)-vec2(time*1.7,time*.4))*.38;
            float e=mix(.98,-.62,min(amt,1.)), k=smoothstep(e,e+.55,length(p)+(n-.44)*.75)*min(1.,amt*3.);
            c=mix(c,uFogC*(.45+1.35*n),k*.93*uVeil);
          }
          gl_FragColor=vec4(c,1.);
        }
      `,
    }),
  )
function Fx() {
  const { samples, smear: rich } = LEVELS[usePerf((s) => s.level)]!
  const clean = useMemo(scrub, [])
  const offset = useMemo(() => new THREE.Vector2(), [])
  useFrame(() => {
    const k = calm ? 0 : (live.sim.boosting ? 0.0016 : 0.0003) + live.shake * 0.002
    offset.x += (k - offset.x) * 0.15
    offset.y = offset.x * 0.4
  })
  return (
    <EffectComposer multisampling={samples}>
      <primitive object={clean} />
      <Bloom mipmapBlur intensity={0.75} luminanceThreshold={0.9} luminanceSmoothing={0.3} radius={0.72} />
      {rich ? <ChromaticAberration offset={offset} radialModulation modulationOffset={0.25} /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.28} darkness={0.62} />
    </EffectComposer>
  )
}
/** 数帧。自动档掉帧就降一级，手感优先于画质。 */
function Pace() {
  const gl = useThree((s) => s.gl)
  useEffect(() => rememberCard(gl.getContext()), [gl])
  useFrame((_, dt) => {
    if (document.hidden) return
    const g = useGame.getState()
    if (g.ready) frame(dt, g.phase === 'run' && !g.paused)
  })
  return null
}
export function Stage() {
  const level = usePerf((s) => s.level),
    dpr = Math.min(devicePixelRatio, LEVELS[level]!.dpr)
  return (
    <Canvas
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      camera={{ fov: 58, near: 0.3, far: 1000, position: [0, 3.3, 8] }}
      flat
      scene={{ background: new THREE.Color('#0a101c') }}
      aria-label={`从深夜开到天亮的高速，路宽 ${ROAD_HALF * 2} 米`}
    >
      <Suspense fallback={null}>
        <Driver />
        <Light />
        <Lamps />
        <World />
        <City />
        <Mountain />
        <Tunnel />
        <Gate />
        <Road />
        <Turns />
        <Skid />
        <Contact />
        <Traffic />
        <Player />
        <Delivery />
        <Items />
        <Mist />
        <Debris />
        <Falling />
        <Sand />
        <Fx />
        <Still />
        <Pace />
      </Suspense>
    </Canvas>
  )
}
