import { useFrame, useLoader } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import carUrl from '../assets/car.glb?url'
import { CFG } from '../game/config'
import type { GameEvent } from '../game/types'
import { live, useGame } from '../session'
import { makeCabin } from './cabin'
import { makeRng } from '../game/rng'
import { SIZE } from '../game/types'
import { makeFlame } from './Exhaust'
import { makeVolt } from './Volt'
import { makeRoofRain } from './Falling'
import { TALL } from './carShapes'
import { makeKit } from './kit'
import { shapeOf } from './Traffic'
import { FACING, NOISE, calm, BEND, U, bend, toZ } from './shared'

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
} as const
const VERT = `
  ${BEND} varying vec2 u;
  varying vec3 n,v;
  void main(){
    u=uv;
    vec4 p=modelViewMatrix*vec4(position,1.);
    n=normalize(normalMatrix*normal);
    v=normalize(-p.xyz);
    gl_Position=projectionMatrix*bent(p);
  }
`

/** 车漆的伤：先是细划痕，再是露底的擦伤和凹坑。按左右两侧各自的伤势显出来。 */
function wounded(m: THREE.MeshPhysicalMaterial) {
  if (m.userData.carX) return // 几块车身共用一份漆，只改一次
  const base = m.onBeforeCompile,
    carX = { value: 0 }
  m.userData.carX = carX
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r)
    sh.uniforms.uHurt = U.hurt
    sh.uniforms.uCarX = carX
    sh.vertexShader =
      'uniform float uCarX; varying vec3 vCar; varying float vSide;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvCar=transformed*vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz)); vSide=(modelMatrix*vec4(transformed,1.)).x-uCarX;',
      )
    sh.fragmentShader =
      `uniform vec3 uHurt; varying vec3 vCar; varying float vSide; ${NOISE}\n` +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        float hurt=mix(uHurt.x,uHurt.y,smoothstep(-.5,.5,vSide))*smoothstep(.15,.75,abs(vSide)); vec2 hq=vec2(vCar.y+vCar.x*.35,vCar.z); float patchy=fbm(hq*2.3+3.), lines=vn(hq*vec2(3.,70.))*.6+vn(hq*vec2(7.,140.)+9.)*.4;
        float thin=smoothstep(.62,.70,lines)*smoothstep(.75-hurt*.7,.95-hurt*.7,patchy+.28), bare=smoothstep(.90-hurt*.34,.93-hurt*.34,patchy+lines*.10); float wound=clamp(max(thin*.8,bare),0.,1.)*step(.02,hurt);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.105,.115,.13),vec3(.028,.03,.034),smoothstep(.45,.8,vn(hq*26.))),wound);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.82,wound);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.35,wound);',
        )
        .replace(
          '#include <lights_physical_fragment>',
          '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=1.-wound;\n#endif',
        )
  }
  m.customProgramCacheKey = () => 'wounded'
}
/** 车身此刻的姿态，车内镜头跟着它走。 */
export const rig = { yaw: 0, roll: 0, pitch: 0, /** 刹车灯和喷火多亮，路面照着它反光。 */ brake: 0, fire: 0 }
export function Player() {
  const gltf = useLoader(GLTFLoader, carUrl, (l) => l.setMeshoptDecoder(MeshoptDecoder))
  const p = useMemo(() => {
    const model = gltf.scene.clone(true),
      root = new THREE.Group(),
      body = new THREE.Group(),
      car = new THREE.Group(),
      wheels: { steer: THREE.Group; spin: THREE.Group; front: boolean; y: number; seed: number }[] = []
    model.updateMatrixWorld(true)
    const front = new THREE.Vector3(),
      rear = new THREE.Vector3()
    model.getObjectByName('WheelFrontL')?.getWorldPosition(front)
    model.getObjectByName('WheelRearL')?.getWorldPosition(rear)
    const bb = new THREE.Box3().setFromObject(model)
    model.rotation.y = front.z > rear.z ? Math.PI : 0
    model.position.y = -bb.min.y - 0.1
    const mats: Record<string, THREE.MeshPhysicalMaterial> = {}
    let brake: THREE.MeshPhysicalMaterial | null = null
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const src = o.material as THREE.MeshPhysicalMaterial,
        name = src.name
      o.frustumCulled = false
      const m = (mats[name] ??= bend(src.clone()))
      o.material = m
      if (/^Paint 1/.test(name)) {
        wounded(m)
        m.color.set('#0e5a78')
        m.map = null
        Object.assign(m, {
          metalness: 0.78,
          roughness: 0.3,
          clearcoat: 1,
          clearcoatRoughness: 0.13,
          envMapIntensity: 1.5,
        })
      }
      if (/^Paint 2/.test(name)) {
        m.color.set('#0b0e13')
        m.map = null
        m.roughness = 0.35
      }
      if (name === 'Glass') {
        m.color.set('#05080d')
        Object.assign(m, { transparent: true, opacity: 0.86, roughness: 0.05, metalness: 0.3 })
      }
      if (name === 'Rim2')
        Object.assign(m, { roughness: 0.32, metalness: 0.9, color: new THREE.Color('#9aa3b0') })
      if (name === 'Rim1') {
        m.color.set('#1a1e25')
        m.metalness = 0.6
      }
      if (name === 'Brakelight') {
        m.emissive.set('#ff0a05')
        m.emissiveIntensity = 5
        brake = m
      }
      if (name === 'Headlight') {
        m.emissive.set('#e2ecff')
        m.emissiveIntensity = 6
      }
    })
    // 车轮从车身里拆出来：车身在轮子上面侧倾、点头。原模型前轮是打着方向摆拍的，这里一并归正。
    model.updateMatrixWorld(true)
    for (const name of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
      const w = model.getObjectByName(name)
      if (!w) continue
      const steer = new THREE.Group(),
        spin = new THREE.Group()
      w.getWorldPosition(steer.position)
      w.position.set(0, 0, 0)
      w.rotation.set(0, model.rotation.y, 0)
      spin.add(w)
      steer.add(spin)
      car.add(steer)
      wheels.push({
        steer,
        spin,
        front: name.includes('Front'),
        y: steer.position.y,
        seed: wheels.length * 1.7,
      })
    }
    model.updateMatrixWorld(true)
    const kit = makeKit(model)
    const cabin = makeCabin(model)
    body.add(model, kit.body, cabin.root, cabin.lamp)
    car.add(body, kit.ground)
    root.add(car)
    // 火从看得见的排气口里出来：原厂一边一个，爆改之后一边两个。
    const flames = [
      makeFlame([
        [-0.52, 0.46, 2.08],
        [0.52, 0.46, 2.08],
      ]),
      makeFlame([-0.62, -0.42, 0.42, 0.62].map((x) => [x, 0.44, 2.28])),
    ]
    const r = makeRng(3),
      roof = makeRoofRain(
        Array.from({ length: 150 }, () => {
          const x = (r() - 0.5) * 1.5,
            z = (r() - 0.5) * 3.7
          return [x, kit.top(x, z) + 0.01, z]
        }).flat(),
      )
    // 灯带嵌在两盏尾灯中间
    const volt = makeVolt([0.83, kit.back(0, 0.83) + 0.012])
    body.add(...flames, roof.mesh, volt.root)
    const beam = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uBend: U.bend },
      vertexShader: VERT,
      fragmentShader:
        FACING +
        `
          varying vec2 u;
          varying vec3 n,v;
          void main(){
            gl_FragColor=vec4(vec3(.75,.86,1.)*.13*u.y*u.y*u.y*pow(facing(n,v),1.5),1.);
          }
        `,
    })
    const beams: THREE.Mesh[] = []
    for (const x of [-0.68, 0.68]) {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(2.4, 20, 20, 1, true).translate(0, -10, 0).rotateX(Math.PI / 2 + 0.02),
        beam,
      )
      m.position.set(x, 0.62, -2)
      m.frustumCulled = false
      body.add(m)
      beams.push(m)
    }
    return {
      paint: Object.values(mats).filter((m) => m.userData.carX),
      cabin,
      beams,
      root,
      kit,
      body,
      car,
      wheels,
      steer: 0,
      roll: 0,
      rear: 0,
      flames,
      volt,
      roof,
      brake: brake as THREE.MeshPhysicalMaterial | null,
      k: 0,
    }
  }, [gltf])
  // 哪边撞的伤在哪边，修好就褪；换局清零。
  useEffect(() => {
    const on = (e: GameEvent) => {
      const h = U.hurt.value,
        s = live.sim,
        add = (side: number, k: number) => {
          if (side <= 0) h.x += k
          if (side >= 0) h.y += k
        }
      if (e.type === 'hit') add(-Math.sign(s.vx), 0.55)
      if (e.type === 'scrape') add(e.side, 0.22)
      if (e.type === 'smash') add(Math.sign(e.x - s.x), 0.05)
      if (e.type === 'repair') h.multiplyScalar(0.4)
      if (e.type === 'launch') p.volt.launch()
    }
    live.listeners.add(on)
    return () => {
      live.listeners.delete(on)
    }
  }, [])
  useFrame((_, dt) => {
    {
      const h = U.hurt.value,
        s = live.sim,
        lost = Math.max(0, 1 - s.armor / Math.max(1, s.armorMax)),
        cap = Math.min(1, lost * 1.2 + 0.28)
      if (useGame.getState().phase === 'pick') h.set(0, 0, 0)
      h.x = Math.min(h.x, cap)
      h.y = Math.min(h.y, cap)
      h.z = lost
    }
    const s = live.sim,
      e = 1 - Math.exp(-dt * 12)
    p.k +=
      ((s.boosting ? Math.min(1, 0.35 + (0.65 * s.nitro) / CFG.nitro.low) : s.afterglow ? 0.4 : 0) - p.k) * e // 快没气时火变弱；火没灭就还能撞飞小车
    p.root.position.x = s.x
    for (const m of p.paint) m.userData.carX.value = s.x
    p.kit.update(dt)
    const { phase, view, paused } = useGame.getState(),
      near = (phase === 'run' || phase === 'station' || phase === 'over') && view !== 'chase',
      inside = near && view === 'cabin'
    p.cabin.update(dt, inside, near)
    for (const m of p.beams) m.visible = !near
    p.car.rotation.y = s.yaw // 和碰撞用同一个角度，看到哪就撞到哪
    // 悬挂：侧倾、加速抬头、刹车点头，外加一点路面颠簸；轮子始终贴地。
    const soft = 1 - Math.exp(-dt * 7),
      bump = calm ? 0 : Math.sin(s.s * 0.9) * 0.004 + Math.sin(s.s * 0.37) * 0.007,
      brakeOn = s.handbrake || s.drift !== 0 || (s.gas < 0 && s.v > 0)
    p.body.rotation.z += (s.vx * 0.0062 - p.body.rotation.z) * soft
    p.body.rotation.x += ((s.boosting ? 0.03 : brakeOn ? -0.026 : 0) - p.body.rotation.x) * soft
    p.body.position.y = bump
    // 转速封顶，否则按真实车速会在屏幕上看成倒转。
    p.steer += (live.input.steer * (s.drift ? 0.5 : -0.34) - p.steer) * e // 漂移时反打方向
    const turn = paused ? 0 : Math.min(s.v * 0.55, 24) * dt * live.flow
    p.roll = (p.roll - turn) % (Math.PI * 2)
    // 手刹抱死后轮，前轮还在滚；漂着的时候后轮转得比车快。
    if (!s.handbrake) p.rear = (p.rear - turn * (s.drift ? 1.35 : 1)) % (Math.PI * 2)
    const quick = calm ? 0 : Math.min(1, Math.abs(s.v) / 50),
      rough = 1 + s.sky.snow * 1.6,
      onBridge = s.themeHere === 'bridge'
    for (const w of p.wheels) {
      w.spin.rotation.x = w.front ? p.roll : p.rear
      // 四个轮子各走各的路：往下压一点点让胎面贴实，再各自跳；过桥面伸缩缝前后轮先后颠一下。
      const at = s.s + (w.front ? 1.4 : -1.4),
        seam = onBridge ? (((at % 30) + 15) % 30) / 2.2 : 9
      w.steer.position.y =
        w.y -
        0.012 +
        quick * rough * 0.006 * (Math.sin(at * 1.9 + w.seed) + Math.sin(at * 0.71 + w.seed * 3)) +
        quick * (seam < 1 ? Math.sin(seam * Math.PI) * 0.035 : 0)
      if (w.front) w.steer.rotation.y = p.steer
    }
    const electric = s.vehicle === 'electric',
      spark = p.volt.update(dt, p.k)
    p.flames.forEach((f, i) => {
      const fire = (f.material as THREE.ShaderMaterial).uniforms
      fire.c!.value.set(live.flame)
      fire.k!.value = p.k * (1 + s.level('burst') * 0.16)
      f.visible = !electric && p.k > 0.02 && i === (s.level('burst') >= 2 ? 1 : 0)
    })
    p.roof.set(inside ? 0 : U.sky.value.x * (1 - U.tunnel.value))
    rig.brake += ((brakeOn ? 1 : 0) - rig.brake) * e
    rig.fire = spark
    if (p.brake) p.brake.emissiveIntensity = brakeOn ? 14 : 5
    // 受伤后的无敌时间用闪烁告诉玩家。
    rig.yaw = p.car.rotation.y
    rig.roll = p.body.rotation.z
    rig.pitch = p.body.rotation.x
    p.car.visible =
      near ||
      !(s.time < s.hurtUntil - 0.4 && s.invulnerable > 0 && !s.dead && Math.floor(s.time * 14) % 2 === 0)
  })
  return <primitive object={p.root} />
}

/** 朋友送氮气：一辆发光的全息车从后面追上，把罐子留在前面。 */
export function Delivery() {
  const g = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uBend: U.bend, time: U.time, c: { value: new THREE.Color() }, k: { value: 0 } },
      vertexShader: VERT,
      fragmentShader:
        FACING +
        `
          uniform float time,k;
          uniform vec3 c;
          varying vec2 u;
          varying vec3 n,v;
          void main(){
            float r=pow(1.-facing(n,v),1.5);
            gl_FragColor=vec4(c*(r*2.4+.16)*k,1.);
          }
        `,
    })
    const shell = new THREE.ExtrudeGeometry(
      new THREE.Shape(
        [
          [-2.2, 0.3],
          [-2.2, 0.8],
          [-1.5, 0.95],
          [-0.9, 1.35],
          [0.3, 1.38],
          [1.2, 0.9],
          [2.2, 0.6],
          [2.2, 0.3],
        ].map((q) => new THREE.Vector2(...(q as [number, number]))),
      ),
      { depth: 1.7, bevelSize: 0.1, bevelThickness: 0.1 },
    )
      .translate(0, 0, -0.85)
      .rotateY(Math.PI / 2)
    const tail = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 16, 1, 20).rotateX(-Math.PI / 2).translate(0, 0.03, 10),
        new THREE.ShaderMaterial({
          ...additive,
          uniforms: { uBend: U.bend, c: m.uniforms.c!, k: m.uniforms.k! },
          vertexShader: VERT,
          fragmentShader: `
              uniform float k;
              uniform vec3 c;
              varying vec2 u;
              void main(){
                gl_FragColor=vec4(c*k*.4*u.y*u.y*(1.-abs(u.x*2.-1.)),1.);
              }
            `,
        }),
      ),
      car = new THREE.Mesh(shell, m),
      root = new THREE.Group()
    for (const x of [tail, car]) x.frustumCulled = false
    root.add(car, tail)
    return { root, m }
  }, [])
  useFrame(() => {
    const d = live.delivery
    g.root.visible = !!d
    if (!d) return
    const k = d.t / 2.2
    g.root.position.set(d.x, 0, 22 - 175 * k * k * (1.6 - 0.6 * k))
    g.m.uniforms.c!.value.set(d.color)
    g.m.uniforms.k!.value = Math.min(1, d.t * 4) * Math.min(1, (1 - k) * 5)
  })
  return <primitive object={g.root} />
}

export function Items() {
  const g = useMemo(() => {
    const root = new THREE.Group(),
      column = (h: number, r: number) =>
        new THREE.CylinderGeometry(r, r, h, 16, 1, true).translate(0, h / 2, 0)
    const pillar = () =>
      new THREE.ShaderMaterial({
        ...additive,
        uniforms: { uBend: U.bend, c: { value: new THREE.Color() } },
        vertexShader: VERT,
        fragmentShader:
          FACING +
          `
            uniform vec3 c;
            varying vec2 u;
            varying vec3 n,v;
            void main(){
              /* 边缘化开，像照进雨里的一束光，不是一根柱子 */ gl_FragColor=vec4(c*.5*pow(clamp(1.-u.y,0.,1.),2.6)*pow(facing(n,v),2.6),1.);
            }
          `,
      })
    const cans = Array.from({ length: 4 }, () => {
      const o = new THREE.Group(),
        m = bend(new THREE.MeshBasicMaterial({ toneMapped: false })),
        p = pillar(),
        can = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.75, 6, 14), m),
        cap = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 32), m)
      can.position.y = cap.position.y = 1.15
      for (const x of [can, cap]) {
        x.frustumCulled = false
        o.add(x)
      }
      const col = new THREE.Mesh(column(10, 0.6), p)
      col.frustumCulled = false
      o.add(col)
      root.add(o)
      return { o, m, p, can, cap, lift: 0 }
    })
    const wrecks = Array.from({ length: 3 }, () => {
      const o = new THREE.Group(),
        hull = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 0.7, 4.2),
          bend(new THREE.MeshStandardMaterial({ color: '#3a2f2a', roughness: 0.9 })),
        ),
        roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 1.9), hull.material),
        p = pillar(),
        col = new THREE.Mesh(column(11, 1.3), p),
        lamp = new THREE.Mesh(
          new THREE.BoxGeometry(1.7, 0.14, 0.08),
          bend(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a1c').multiplyScalar(5) })),
        )
      hull.position.y = 0.6
      roof.position.set(0, 1.1, 0.2)
      lamp.position.set(0, 0.8, 2.14)
      hull.rotation.z = roof.rotation.z = 0.1
      o.rotation.y = 0.08
      o.add(hull, roof, col, lamp)
      for (const x of [hull, roof, col, lamp]) x.frustumCulled = false
      root.add(o)
      return { o, p, lamp }
    })
    return { root, cans, wrecks }
  }, [])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime,
      s = live.sim,
      near = s.cans.filter((c) => !c.taken),
      ws = s.wrecks.filter((w) => !w.taken && w.s > s.s - 12 && w.s < s.s + 330)
    g.cans.forEach((c, i) => {
      const d = near[i]
      c.o.visible = !!d
      if (!d) return
      c.o.position.set(d.x, 0, toZ(d.s))
      // 有车从罐子底下过，就从车顶越过去，不插在车里。
      let up = 0
      for (const q of s.vehicles)
        if (!q.fly && Math.abs(q.s - d.s) < SIZE[q.kind].l + 3 && Math.abs(q.x - d.x) < SIZE[q.kind].w + 0.7)
          up = Math.max(up, TALL[shapeOf(q)] - 0.2)
      c.lift += (up - c.lift) * (1 - Math.exp(-dt * 9))
      c.can.position.y = c.cap.position.y = 1.15 + c.lift
      c.m.color.set(d.from.color).multiplyScalar(2.6)
      c.p.uniforms.c!.value.set(d.from.color)
      c.can.rotation.set(0.35, t * 2.4, 0)
      c.cap.rotation.set(Math.PI / 2 + Math.sin(t * 2) * 0.25, 0, 0)
    })
    g.wrecks.forEach((c, i) => {
      const d = ws[i]
      c.o.visible = !!d
      if (!d) return
      c.o.position.set(d.x, 0, toZ(d.s))
      c.p.uniforms.c!.value.set(d.mine ? '#ffffff' : '#ff8a3c')
      c.lamp.visible = t % 0.9 < 0.5
    })
  })
  return <primitive object={g.root} />
}
