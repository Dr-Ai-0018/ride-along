import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { CFG } from '../game/config'
import { SIZE, type Vehicle } from '../game/types'
import { live } from '../session'
import { SHAPES, TALL, type Shape } from './carShapes'
import { makeFlame } from './Exhaust'
import { BEND, U, bend, capped, glow, toZ } from './shared'

const MAX = 40,
  NAMES = Object.keys(SHAPES) as Shape[]
const TINTS: Record<Shape, string[]> = {
  sedan: ['#8f9aa9', '#12161c', '#5a141c', '#15305a', '#c6cbd2', '#2f3b38'],
  suv: ['#1a1f26', '#aeb6bf', '#23384a', '#4a2a20'],
  van: ['#b4bbc3', '#8d949c', '#2c3947'],
  racer: ['#0c0f14'],
  hatch: ['#c4392f', '#e3e6ea', '#2f6f8f', '#d9a62b', '#20252c', '#5d7f52'],
  pickup: ['#23303d', '#8a2a22', '#c9ced4', '#5b4a36'],
  bus: ['#2c6b57', '#b9402f', '#d8dce1', '#2d4f86'],
  truck: ['#b9bdc2', '#2f5272', '#7d3f24', '#33504a'],
}
/** 按长相挑车型。大巴和货车一样大，皮卡、两厢、越野都在小车的外廓里。 */
export const shapeOf = (v: Vehicle): Shape => {
  const k = v.look ?? 0.5
  // 对手什么车都有：跑车最多，也有改过的轿车、两厢和越野。
  if (v.rival) return k < 0.4 ? 'racer' : k < 0.62 ? 'sedan' : k < 0.84 ? 'hatch' : 'suv'
  if (v.gold) return 'sedan'
  if (v.kind === 'truck') return k < 0.3 ? 'bus' : 'truck'
  if (v.kind === 'van') return 'van'
  return k < 0.36 ? 'sedan' : k < 0.6 ? 'hatch' : k < 0.84 ? 'suv' : 'pickup'
}
const mid = new THREE.Vector3()
const tailOf = (k: Shape) => {
  const g = SHAPES[k].body
  if (!g.boundingBox) g.computeBoundingBox()
  return g.boundingBox!.max.z
}
/** 对手身上多出来的两样：排气口喷的火，和前大灯打在路上的光。他还在你身后时，先看到光。 */
function makeAura() {
  const flame = makeFlame([
      [-0.46, 0.38, 0],
      [0.46, 0.38, 0],
    ]),
    pool = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 22, 1, 12).rotateX(-Math.PI / 2).translate(0, 0.05, -13),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uBend: U.bend, k: { value: 0 } },
        vertexShader: `
          ${BEND} varying vec2 u;
          void main(){
            u=uv;
            gl_Position=projectionMatrix*bent(modelViewMatrix*vec4(position,1.));
          }
        `,
        fragmentShader: `
          uniform float k;
          varying vec2 u;
          void main(){
            float x=(u.x-.5)*4.4, w=.35+u.y*.75, a=(x-.62)/w, b=(x+.62)/w;
            float lobes=exp(-a*a*2.)+exp(-b*b*2.), edge=smoothstep(0.,.18,u.x)*smoothstep(1.,.82,u.x);
            gl_FragColor=vec4(vec3(.95,.93,.82)*k*lobes*edge*smoothstep(0.,.10,u.y)*pow(max(1.-u.y,0.),1.6),1.);
          }
        `,
      }),
    ),
    root = new THREE.Group()
  pool.frustumCulled = false
  pool.renderOrder = 2
  root.add(flame, pool)
  root.visible = false
  return {
    root,
    flame,
    fire: (flame.material as THREE.ShaderMaterial).uniforms,
    beam: pool.material.uniforms,
    /** 上一帧的位置和车头朝向，用来让车身跟着横移偏头。 */ id: -1,
    x: 0,
    yaw: 0,
    lean: 0,
    k: 0,
  }
}

export function Traffic() {
  const t = useMemo(() => {
    const paint = bend(
        capped(
          new THREE.MeshPhysicalMaterial({
            vertexColors: true,
            metalness: 0.55,
            roughness: 0.34,
            clearcoat: 0.8,
            clearcoatRoughness: 0.12,
            envMapIntensity: 1.1,
          }),
        ),
      ),
      parts = bend(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.22 })),
      red = glow('#ff1d10', 3.6),
      amber = glow('#ff9a1c', 6)
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n = MAX) => {
      const x = new THREE.InstancedMesh(g, m, n)
      x.frustumCulled = false
      x.count = 0
      return x
    }
    const kinds = Object.fromEntries(
      NAMES.map((k) => [
        k,
        {
          body: inst(SHAPES[k].body, paint),
          parts: inst(SHAPES[k].parts, parts),
          tail: inst(SHAPES[k].tail, red),
        },
      ]),
    ) as Record<Shape, Record<'body' | 'parts' | 'tail', THREE.InstancedMesh>>
    // 金色出租车的顶灯，亮到隔着雨也看得见。
    const sign = inst(new THREE.BoxGeometry(0.62, 0.2, 0.2).translate(0, 1.56, 0.15), glow('#ffc93d', 7), 8)
    const signal = inst(new THREE.BoxGeometry(0.24, 0.16, 0.08), amber),
      // 对手堵在前面要急刹时的刹车灯，比平时的尾灯大一圈、亮得多。
      brake = inst(new THREE.BoxGeometry(0.42, 0.2, 0.08), glow('#ff1d10', 9), 8),
      root = new THREE.Group()
    const auras = [makeAura(), makeAura()]
    root.add(
      ...auras.map((a) => a.root),
      signal,
      brake,
      sign,
      ...Object.values(kinds).flatMap((k) => Object.values(k)),
    )
    return { kinds, auras, signal, brake, sign, root, o: new THREE.Object3D(), c: new THREE.Color() }
  }, [])
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05)
    let duel = 0
    const n = Object.fromEntries(NAMES.map((k) => [k, 0])) as Record<Shape, number>
    let sig = 0,
      stops = 0,
      gold = 0
    const { o, c } = t
    for (const v of live.sim.vehicles) {
      const shape = shapeOf(v),
        k = t.kinds[shape],
        i = n[shape]
      if (i >= MAX) continue
      n[shape]++
      o.position.set(v.x, v.fly?.y ?? 0, toZ(v.s))
      o.rotation.set(
        v.fly ? v.fly.rot * 0.6 : 0,
        v.fly
          ? v.fly.rot * 0.5
          : -(v.lane !== v.toLane && v.signal === 0 ? Math.sign(v.toLane - v.lane) * 0.06 : 0),
        v.fly ? -v.fly.rot : 0,
      )
      const r = v.rival,
        a = r && !v.fly ? t.auras[duel++] : undefined
      if (r && a) {
        if (a.id !== v.id) Object.assign(a, { id: v.id, x: v.x, yaw: 0, lean: 0, k: 0 })
        // 车头跟着横移偏过去；作势要别你时先往外一沉，被撞懵了就甩尾。
        const e = 1 - Math.exp(-dt * 9),
          side = dt > 0 ? THREE.MathUtils.clamp((v.x - a.x) / dt, -9, 9) : 0,
          windup = !!r.move && r.move.wind > 0 && (r.move.kind === 'side' || r.move.kind === 'rear'),
          swing = r.stun > 0 ? Math.sin(live.sim.time * 15) * 0.2 * Math.min(1, r.stun) : -r.drift * 0.42
        a.x = v.x
        a.yaw += (-side * 0.028 + swing - a.yaw) * e
        a.lean += ((windup && r.move!.dir ? r.move!.dir * 0.07 : side * 0.007) - a.lean) * e
        a.k += ((r.boosting ? 1 : 0) - a.k) * e
        o.rotation.set(r.boosting ? 0.02 : 0, a.yaw, a.lean)
        a.root.visible = true
        a.root.position.copy(o.position)
        a.root.rotation.y = a.yaw
        a.flame.position.z = tailOf(shape) + 0.02
        a.flame.visible = a.k > 0.02
        a.fire.c!.value.set(r.color)
        a.fire.k!.value = a.k * 1.1
        // 要动手时大灯连闪，提前给你看见。
        a.beam.k!.value = windup ? (Math.floor(live.sim.time * 11) % 2 ? 0.12 : 1.15) : 0.34
      }
      // 个头各差一点，只往小里缩，不超出碰撞的外廓。
      const q = ((v.look ?? 0.5) * 7.3) % 1,
        long = v.rival ? 1 : 0.93 + q * 0.07
      o.scale.set(v.rival ? 1 : 0.95 + ((q * 5) % 1) * 0.05, v.rival ? 1 : 0.95 + ((q * 11) % 1) * 0.08, long)
      if (v.fly) {
        // 绕车身中心翻，最低的一角不钻进地里。
        const h = TALL[shape] / 2,
          e = o.matrix.makeRotationFromEuler(o.rotation).elements,
          low = Math.abs(e[1]!) * SIZE[v.kind].w + Math.abs(e[5]!) * h + Math.abs(e[9]!) * SIZE[v.kind].l
        mid.set(0, -h, 0).applyEuler(o.rotation)
        o.position.x += mid.x
        o.position.y = Math.max(h + v.fly.y, low) + mid.y
        o.position.z += mid.z
      }
      o.updateMatrix()
      for (const m of [k.body, k.parts, k.tail]) m.setMatrixAt(i, o.matrix)
      if (v.gold && gold < 8) t.sign.setMatrixAt(gold++, o.matrix)
      const list = TINTS[shape]
      k.body.setColorAt(
        i,
        c.set(
          v.rival
            ? v.rival.color
            : v.gold
              ? '#ffb01f'
              : list[Math.floor(v.tint * list.length) % list.length]!,
        ),
      )
      // 要急刹了：先急闪，真刹的时候常亮。
      const b = r?.move?.kind === 'block' && (r.move.team || r.move.wind <= CFG.rival.lamp) ? r.move : null
      if (b && (b.wind <= 0 || Math.floor(live.sim.time * 11) % 2 === 0))
        for (const side of [-1, 1]) {
          if (stops >= 8) break
          o.position.set(v.x + side * (SIZE.car.w - 0.24), 0.92, toZ(v.s) + tailOf(shape) + 0.03)
          o.rotation.set(0, 0, 0)
          o.scale.setScalar(1)
          o.updateMatrix()
          t.brake.setMatrixAt(stops++, o.matrix)
        }
      // 对手作势要别过来，靠你那一侧的灯急闪。
      const lunge = r?.move && r.move.wind > 0 ? r.move.dir : 0,
        turning = lunge || (v.lane !== v.toLane ? Math.sign(v.toLane - v.lane) : 0)
      if (turning && Math.floor(live.sim.time * (lunge ? 11 : 5)) % 2 === 0 && sig < MAX) {
        o.position.set(
          v.x + turning * (SIZE[v.kind].w - 0.05),
          1,
          toZ(v.s) + (shape === 'hatch' ? 1.96 : SIZE[v.kind].l) * long + 0.02,
        )
        o.rotation.set(0, 0, 0)
        o.scale.setScalar(1)
        o.updateMatrix()
        t.signal.setMatrixAt(sig++, o.matrix)
      }
    }
    for (let i = duel; i < t.auras.length; i++) t.auras[i]!.root.visible = false
    for (const k of NAMES)
      for (const m of Object.values(t.kinds[k])) {
        m.count = n[k]
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
      }
    t.sign.count = gold
    t.sign.instanceMatrix.needsUpdate = true
    t.brake.count = stops
    t.brake.instanceMatrix.needsUpdate = true
    t.signal.count = sig
    t.signal.instanceMatrix.needsUpdate = true
  })
  return <primitive object={t.root} />
}
