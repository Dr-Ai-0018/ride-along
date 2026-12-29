import * as THREE from 'three'
import type { Habit } from '../game/usage'
import { live } from '../session'
import { BEND, U, bend } from './shared'

/** 乘客带来的加装件：每种习惯三级，颜色就是那位朋友的颜色。选人时把鼠标移上去能先看到。 */
export function makeKit(model: THREE.Object3D) {
  // 直接量车身表面来安装，换车模也不用重调坐标。
  const ray = new THREE.Raycaster(),
    hit = (o: [number, number, number], d: [number, number, number]) => {
      ray.set(new THREE.Vector3(...o), new THREE.Vector3(...d))
      return ray.intersectObject(model, true)[0]?.point
    }
  const top = (x: number, z: number) => hit([x, 4, z], [0, -1, 0])?.y ?? 1,
    side = (y: number, z: number) => hit([4, y, z], [-1, 0, 0])?.x ?? 1,
    back = (x: number, y: number) => hit([x, y, 6], [0, 0, -1])?.z ?? 2.2
  const body = new THREE.Group(),
    ground = new THREE.Group()
  const color: Record<Habit, THREE.Color> = {
    night: new THREE.Color(),
    burst: new THREE.Color(),
    steady: new THREE.Color(),
    heavy: new THREE.Color(),
  }
  const lit = Object.fromEntries(
    (Object.keys(color) as Habit[]).map((h) => [h, bend(new THREE.MeshBasicMaterial({ toneMapped: false }))]),
  ) as Record<Habit, THREE.MeshBasicMaterial>
  const steel = bend(new THREE.MeshStandardMaterial({ color: '#8d97a5', metalness: 0.95, roughness: 0.32 })),
    carbon = bend(
      new THREE.MeshPhysicalMaterial({
        color: '#0a0c10',
        metalness: 0.4,
        roughness: 0.35,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      }),
    )
  const box = (w: number, h: number, l: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, l).translate(x, y, z)
  const tube = (pts: number[][], r: number) =>
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(
        pts.map((p) => new THREE.Vector3(...(p as [number, number, number]))),
        false,
        'catmullrom',
        0.15,
      ),
      40,
      r,
      8,
    )
  const both = <T>(f: (k: number) => T) => [f(-1), f(1)]
  const parts: { habit: Habit; level: number; g: THREE.Group; t: number }[] = []
  const add = (
    habit: Habit,
    level: number,
    to: THREE.Group,
    ...ms: [THREE.Material, ...THREE.BufferGeometry[]][]
  ) => {
    const g = new THREE.Group()
    for (const [m, ...gs] of ms)
      for (const q of gs) {
        const x = new THREE.Mesh(q, m)
        x.frustumCulled = false
        g.add(x)
      }
    g.visible = false
    to.add(g)
    parts.push({ habit, level, g, t: 0 })
  }
  const deck = top(0.5, 1.9),
    wy = deck + 0.31,
    sill = Math.max(side(0.3, -0.6), side(0.3, 0), side(0.3, 0.6)) + 0.02,
    tail = Math.max(back(0, 0.56), back(0.4, 0.56)) + 0.02
  const line = (k: number, x: number, zs: number[]) =>
    tube(
      zs.map((z) => [k * x, top(x, z) + 0.012, z]),
      0.011,
    )
  const wing = new THREE.ExtrudeGeometry(
    new THREE.Shape(
      [
        [-0.24, 0],
        [-0.1, 0.045],
        [0.12, 0.05],
        [0.26, 0.1],
        [0.26, 0.075],
        [0.1, 0.0],
        [-0.1, -0.02],
      ].map((p) => new THREE.Vector2(...(p as [number, number]))),
    ),
    { depth: 1.9, bevelEnabled: false },
  )
    .translate(0, 0, -0.95)
    .rotateY(-Math.PI / 2)

  add('burst', 1, body, [
    carbon,
    wing.clone().scale(0.94, 1, 0.8).translate(0, wy, 1.98),
    ...both((k) => box(0.025, 0.34, 0.16, k * 0.52, wy - 0.15, 1.94)),
  ])
  add(
    'burst',
    2,
    body,
    [
      steel,
      ...[-0.62, -0.42, 0.42, 0.62].map((x) =>
        new THREE.CylinderGeometry(0.085, 0.095, 0.24, 20, 1, true)
          .rotateX(Math.PI / 2)
          .translate(x, 0.44, 2.16),
      ),
    ],
    [
      lit.burst,
      ...[-0.62, -0.42, 0.42, 0.62].map((x) =>
        new THREE.TorusGeometry(0.075, 0.012, 6, 20).translate(x, 0.44, 2.27),
      ),
    ],
  )
  add(
    'burst',
    3,
    body,
    [carbon, ...both((k) => box(0.022, 0.17, 0.44, k * 0.9, wy + 0.03, 1.98))],
    [
      lit.burst,
      ...both((k) => box(0.024, 0.014, 0.44, k * 0.9, wy + 0.122, 1.98)),
      box(1.76, 0.014, 0.014, 0, wy + 0.09, 2.19),
    ],
  )

  add('heavy', 1, body, [
    steel,
    tube(
      [
        [-0.98, 0.42, 1.75],
        [-0.9, 0.42, 2.3],
        [-0.5, 0.42, 2.42],
        [0.5, 0.42, 2.42],
        [0.9, 0.42, 2.3],
        [0.98, 0.42, 1.75],
      ],
      0.055,
    ),
    tube(
      [
        [-0.62, 0.42, 2.41],
        [-0.55, 0.68, 2.44],
        [0.55, 0.68, 2.44],
        [0.62, 0.42, 2.41],
      ],
      0.042,
    ),
  ])
  add(
    'heavy',
    2,
    body,
    [carbon, box(1.06, 0.05, 0.12, 0, top(0, -0.12) + 0.03, -0.12)],
    [
      lit.heavy,
      ...[-0.44, -0.22, 0, 0.22, 0.44].flatMap((x) => [
        new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16)
          .rotateX(Math.PI / 2)
          .translate(x, top(0, -0.12) + 0.1, -0.19),
        box(0.1, 0.022, 0.02, x, top(0, -0.12) + 0.075, -0.045),
      ]),
    ],
  )
  add('heavy', 3, ground, [
    carbon,
    ...[-1.42, 1.38].flatMap((z) =>
      both((k) =>
        new THREE.TorusGeometry(0.44, 0.075, 8, 26, Math.PI)
          .rotateY(Math.PI / 2)
          .scale(1.7, 1, 1)
          .translate(k * 0.99, 0.4, z),
      ),
    ),
  ])

  // 车底霓虹：一片柔光，贴着湿路面。
  const pool = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uBend: U.bend, c: { value: color.night }, k: { value: 0 } },
    vertexShader: `
      ${BEND} varying vec2 u;
      void main(){
        u=uv*2.-1.;
        gl_Position=projectionMatrix*bent(modelViewMatrix*vec4(position,1.));
      }
    `,
    fragmentShader: `
        uniform vec3 c;
        uniform float k;
        varying vec2 u;
        void main(){
          float d=max(0.,1.-length(u*vec2(1.,1.)));
          gl_FragColor=vec4(c*d*d*k,1.);
        }
      `,
  })
  add(
    'night',
    1,
    ground,
    [pool, new THREE.PlaneGeometry(4.6, 7.4).rotateX(-Math.PI / 2).translate(0, 0.03, 0.1)],
    [lit.night, ...both((k) => box(0.02, 0.02, 1.7, k * (sill - 0.04), 0.19, 0))],
  )
  add('night', 2, ground, [
    lit.night,
    ...[-1.42, 1.38].flatMap((z) =>
      both((k) =>
        new THREE.TorusGeometry(0.27, 0.011, 6, 40).rotateY(Math.PI / 2).translate(k * 1.09, 0.36, z),
      ),
    ),
  ])
  add('night', 3, body, [
    lit.night,
    ...both((k) => line(k, 0.5, [-0.7, -0.45, -0.2, 0.05, 0.3, 0.55, 0.8, 1.05, 1.3, 1.55])),
  ])

  // 流光：亮点沿侧裙往后跑，连击越长跑得越密。
  const flow = new THREE.ShaderMaterial({
    uniforms: { uBend: U.bend, time: U.time, c: { value: color.steady }, k: { value: 0 } },
    vertexShader: `
      ${BEND} varying float z;
      void main(){
        z=position.z+position.x*.4;
        gl_Position=projectionMatrix*bent(modelViewMatrix*vec4(position,1.));
      }
    `,
    fragmentShader: `
        uniform vec3 c;
        uniform float time,k;
        varying float z;
        void main(){
          float f=fract(z*(.5+k*.6)-time*1.4);
          gl_FragColor=vec4(c*(.5+3.4*f*f*f),1.);
        }
      `,
  })
  add(
    'steady',
    1,
    body,
    [flow, ...both((k) => box(0.02, 0.03, 1.7, k * (sill + 0.05), 0.3, 0))],
    [carbon, ...both((k) => box(0.12, 0.045, 1.8, k * sill, 0.26, 0))],
  )
  add('steady', 2, body, [flow, box(1.0, 0.024, 0.03, 0, 0.56, tail)])
  add(
    'steady',
    3,
    body,
    [
      carbon,
      new THREE.ExtrudeGeometry(
        new THREE.Shape(
          [
            [0, 0],
            [0.62, 0],
            [0.62, 0.17],
          ].map((p) => new THREE.Vector2(...(p as [number, number]))),
        ),
        { depth: 0.03, bevelEnabled: false },
      )
        .rotateY(-Math.PI / 2)
        .translate(0.015, top(0, 1.1) - 0.03, 0.75),
    ],
    [flow, box(0.036, 0.17, 0.02, 0, top(0, 1.1) + 0.055, 1.38)],
  )

  const update = (dt: number) => {
    const list = [...live.seated],
      o = live.preview
    if (o) {
      const i = list.findIndex((p) => p.habit === o.passenger.habit)
      if (i < 0) list.push(o.passenger)
      else list[i] = o.passenger
    }
    for (const p of list) {
      color[p.habit].set(p.member.color)
      lit[p.habit].color.copy(color[p.habit]).multiplyScalar(p.habit === 'heavy' ? 4.5 : 3)
    }
    pool.uniforms.k!.value =
      0.55 + 0.2 * (list.find((p) => p.habit === 'night')?.level ?? 0) + live.sim.heat * 0.1
    flow.uniforms.k!.value = Math.min(1, live.sim.combo / 20)
    // 装上时弹一下，拆掉时缩回去。
    for (const q of parts) {
      const on = list.some((p) => p.habit === q.habit && p.level >= q.level)
      q.t = Math.max(0, Math.min(1, q.t + (on ? dt * 3 : -dt * 7)))
      // 电车没有排气管
      q.g.visible = q.t > 0 && !(q.habit === 'burst' && q.level === 2 && live.sim.vehicle === 'electric')
      const t = q.t - 1,
        s = 1 + 2.4 * t * t * t + 1.4 * t * t
      q.g.scale.setScalar(Math.max(0.001, s))
    }
  }
  return { body, ground, update, top, back }
}
