import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { live } from '../session'
import { BEND, SKY, U } from './shared'
import { rig } from './Player'

const MAX = 1000,
  REAR = 1.32,
  HALF = 0.84,
  WIDTH = 0.15
/** 轮子在路上留下什么：胶印、雪里的车辙、湿路上压开的水痕。 */
const RUBBER = 0,
  RUT = 1,
  WATER = 2
type Mark = [x: number, z: number, depth: number, born: number]
/** 后轮留在路面上的痕迹。按世界里程存，车开走了痕迹还在原地；干路上只有漂移和急刹才留。 */
export function Skid() {
  const g = useMemo(() => {
    const geo = new THREE.BufferGeometry(),
      at = new THREE.BufferAttribute(new Float32Array(MAX * 4 * 4), 4),
      how = new THREE.BufferAttribute(new Float32Array(MAX * 4 * 2), 2),
      idx: number[] = []
    at.setUsage(THREE.DynamicDrawUsage)
    how.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < MAX; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3)
    // at：横向位置、离原点的里程、深浅、横向 uv；how：哪种痕迹、什么时候留的
    geo.setAttribute('at', at)
    geo.setAttribute('how', how)
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 4 * 3), 3))
    geo.setIndex(idx)
    const mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
        side: THREE.DoubleSide,
        uniforms: { uBend: U.bend, uSky: U.sky, time: U.time, uAt: { value: 0 } },
        vertexShader: `
          ${BEND} attribute vec4 at;
          attribute vec2 how;
          uniform float uAt,time;
          varying vec3 q;
          varying float d,age;
          flat varying float kind;
          void main(){
            q=at.zwy;
            kind=how.x;
            age=time-how.y;
            vec4 m=viewMatrix*vec4(at.x,.012,uAt-at.y,1.);
            d=-m.z;
            gl_Position=projectionMatrix*bent(m);
          }
        `,
        fragmentShader: `
          ${SKY} varying vec3 q;
          varying float d,age;
          flat varying float kind;
          void main(){
            float u=abs(q.y), e=1.-u*u, far=1.-smoothstep(60.,140.,d);
            vec3 c=vec3(.002,.0022,.003);
            float a=q.x*smoothstep(0.,.45,e)*(.78+.22*cos(q.y*9.));
            if(kind>1.5){ /* 水被轮子挤开，过一会儿又流回来 */
              c=vec3(.016,.019,.024);
              a=q.x*smoothstep(0.,.3,e)*exp(-age*2.2)*.42;
            }else if(kind>.5){ /* 雪压实了露出路面，两边翻起一道雪棱 */
              float tread=.5+.5*cos((q.z*7.+u*1.6)*6.283), near=1.-smoothstep(6.,22.,d), rim=smoothstep(.66,.80,u);
              c=mix(vec3(.075,.083,.100)*(1.-near*.28*tread),vec3(.24,.265,.31),rim);
              a=q.x*mix(.72,.42*(1.-smoothstep(.86,1.,u)),rim);
            }
            gl_FragColor=vec4(c,a*far*(1.-murk(d)));
          }
        `,
      }),
    )
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    return {
      mesh,
      at,
      how,
      base: 0,
      next: 0,
      kind: -1,
      last: [null, null] as (null | Mark)[],
      foes: new Map<number, (null | Mark)[]>(),
    }
  }, [])
  useFrame(() => {
    const s = live.sim,
      sliding = s.drift !== 0 || s.handbrake || Math.abs(s.tail) > 0.3,
      braking = s.gas < 0 && s.v > 14,
      snowy = !s.inTunnel && s.sky.snow > 0.3,
      wet = !s.inTunnel && s.sky.wet > 0.3,
      kind = snowy ? RUT : sliding || (braking && !wet) ? RUBBER : wet ? WATER : -1,
      on = kind >= 0 && Math.abs(s.v) > 2
    // 换局或里程走远了就换原点，避免浮点精度变粗。
    if (s.s < g.base || s.s - g.base > 6000) {
      ;(g.at.array as Float32Array).fill(0)
      g.at.needsUpdate = true
      g.base = s.s
      g.last = [null, null]
      g.foes.clear()
    }
    ;(g.mesh.material as THREE.ShaderMaterial).uniforms.uAt!.value = s.s - g.base
    if (!on || kind !== g.kind) g.last = [null, null]
    g.kind = kind
    // 对手漂的时候也留胎印；雪里和水里就不画了。
    for (const id of g.foes.keys())
      if (!s.vehicles.some((o) => o.id === id && o.rival?.drift)) g.foes.delete(id)
    const a = g.at.array as Float32Array,
      h = g.how.array as Float32Array,
      now = U.time.value,
      dark =
        kind === RUBBER
          ? (sliding ? Math.min(1, 0.45 + Math.abs(rig.yaw) * 1.1) : 0.4) * (wet ? 0.6 : 1)
          : kind === RUT
            ? Math.min(1, s.sky.snow * 1.2)
            : Math.min(1, s.sky.wet * 1.1),
      wide = WIDTH * (kind === RUT ? 1.35 : 1) * (sliding ? 1.25 : 1),
      step = sliding ? 0.35 : 0.8
    const lay = (
      last: (null | Mark)[],
      at: { x: number; s: number },
      yaw: number,
      kind: number,
      dark: number,
      wide: number,
      step: number,
    ) => {
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw)
      for (const i of [0, 1] as const) {
        const k = i ? HALF : -HALF,
          x = at.x + sin * REAR + cos * k,
          z = at.s - g.base - cos * REAR + sin * k,
          l = last[i]
        if (l && z - l[1] < step) continue
        const here: Mark = [x, z, l ? dark : 0, now] // 起头淡入，不会凭空冒出一截
        if (l) {
          const o = g.next * 4
          for (const [j, [px, pz, pd, born]] of [l, here].entries())
            for (const e of [0, 1]) {
              a.set([px + (e ? wide : -wide), pz, pd, e ? 1 : -1], (o + j * 2 + e) * 4)
              h.set([kind, born], (o + j * 2 + e) * 2)
            }
          g.next = (g.next + 1) % MAX
          g.at.needsUpdate = g.how.needsUpdate = true
        }
        last[i] = here
      }
    }
    if (on) lay(g.last, s, rig.yaw, kind, dark, wide, step)
    if (!snowy)
      for (const o of s.vehicles) {
        if (!o.rival?.drift || o.fly || Math.abs(o.s - s.s) > 140) continue
        let last = g.foes.get(o.id)
        if (!last) g.foes.set(o.id, (last = [null, null]))
        lay(last, o, -o.rival.drift * 0.42, RUBBER, wet ? 0.5 : 0.85, WIDTH * 1.25, 0.6)
      }
  })
  return <primitive object={g.mesh} />
}
