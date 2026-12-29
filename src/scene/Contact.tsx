import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { CFG } from '../game/config'
import { SIZE } from '../game/types'
import { live } from '../session'
import { rig } from './Player'
import { BEND, SKY, U, toZ } from './shared'

const MAX = 48
const TALL = { car: 1.45, van: 2.1, truck: 3.3 }
/** 白天的影子：车身轮廓沿着背太阳的方向拖出去，太阳越低拖得越长。 */
function Cast() {
  const m = useMemo(() => {
    const x = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
        uniforms: { uBend: U.bend, uSky: U.sky, uK: { value: 0 } },
        // 车身半宽、半长和影子拖出去的方向都在 car 里，片子刚好把它们包住。
        vertexShader: `
          ${BEND} attribute vec4 car;
          varying vec2 p;
          varying vec4 c;
          varying float d,turn;
          void main(){
            c=car;
            turn=instanceMatrix[1].x; /* 只借用平移，这一格存车身转了多少 */
            p=position.xz*2.*(mix(car.xy,vec2(length(car.xy)),min(1.,abs(turn)*3.))+abs(car.zw)*.5+.4)+car.zw*.5;
            vec4 w=instanceMatrix*vec4(0.,0.,0.,1.);
            vec4 m=viewMatrix*vec4(w.x+p.x,.012,w.z+p.y,1.);
            d=-m.z;
            gl_Position=projectionMatrix*bent(m);
          }
        `,
        fragmentShader: `
          ${SKY} uniform float uK;
          varying vec2 p;
          varying vec4 c;
          varying float d,turn;
          void main(){
            float a=0., cs=cos(turn), sn=sin(turn);
            for(int i=0;i<9;i++){
              float t=float(i)/8., soft=.08+t*.30;
              vec2 r=p-c.zw*t, q=abs(vec2(r.x*cs-r.y*sn,r.x*sn+r.y*cs)), h=c.xy*vec2(1.-.16*t,1.-.30*t);
              vec2 s=1.-smoothstep(h-soft,h+soft,q);
              a=max(a,s.x*s.y*(1.-t*.35));
            }
            gl_FragColor=vec4(.012,.016,.028,a*uK*(1.-murk(d)));
          }
        `,
      }),
      MAX,
    )
    x.geometry.setAttribute('car', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4))
    x.frustumCulled = false
    x.renderOrder = 1
    return x
  }, [])
  useFrame(() => {
    const s = live.sim,
      sun = U.sunD.value,
      // 太阳刚露头时影子慢慢浮出来，不整批冒
      k =
        Math.min(0.82, U.sunC.value.x * 0.4) *
        (1 - U.tunnel.value) *
        THREE.MathUtils.smoothstep(sun.y, 0.01, 0.1),
      car = m.geometry.getAttribute('car') as THREE.InstancedBufferAttribute
    m.visible = k > 0.01 && sun.y > 0.01
    if (!m.visible) return
    ;(m.material as THREE.ShaderMaterial).uniforms.uK!.value = k
    // 太阳贴着地平线时影子不能无限长
    const reach = Math.min(5, Math.hypot(sun.x, sun.z) / sun.y) / Math.max(1e-3, Math.hypot(sun.x, sun.z))
    let n = 0
    const put = (x: number, z: number, yaw: number, w: number, l: number, tall: number) => {
      if (n >= MAX) return
      spot.makeTranslation(x, 0, z).elements[4] = yaw
      m.setMatrixAt(n, spot)
      car.setXYZW(n++, w, l, -sun.x * reach * tall, -sun.z * reach * tall)
    }
    put(s.x, 0, rig.yaw, CFG.car.halfW, CFG.car.halfL, 1.4)
    for (const v of s.vehicles) {
      const z = toZ(v.s)
      if (z > 20 || z < -190 || (v.fly && v.fly.y > 0.6)) continue
      put(v.x, z, 0, SIZE[v.kind].w, SIZE[v.kind].l, TALL[v.kind])
    }
    m.count = n
    m.instanceMatrix.needsUpdate = car.needsUpdate = true
  })
  return <primitive object={m} />
}
const spot = new THREE.Matrix4()
/** 车底的影子和四个轮子压住地面的那一小片黑。没有它，车看着像飘着。 */
export function Contact() {
  const m = useMemo(() => {
    const x = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
        uniforms: { uBend: U.bend, uSky: U.sky },
        // 实例矩阵的缩放就是整片的宽和长，车身半宽半长从里面反推。
        vertexShader: `
          ${BEND} varying vec2 p,h;
          varying float d;
          void main(){
            h=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz))*.5;
            p=position.xz*2.*h;
            h-=vec2(.7,.8);
            vec4 m=viewMatrix*instanceMatrix*vec4(position,1.);
            d=-m.z;
            gl_Position=projectionMatrix*bent(m);
          }
        `,
        fragmentShader: `
          ${SKY} varying vec2 p,h;
          varying float d;
          void main(){
            vec2 q=abs(p), s=smoothstep(h+.55,h-.45,q), w=(q-vec2(h.x-.14,h.y*.63))/vec2(.17,.30);
            float a=max(s.x*s.y*.66,.93*exp(-dot(w,w)));
            gl_FragColor=vec4(vec3(.001,.0014,.002),a*(1.-murk(d)));
          }
        `,
      }),
      MAX,
    )
    x.frustumCulled = false
    x.renderOrder = 2
    return x
  }, [])
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame(() => {
    const s = live.sim
    let n = 0
    const put = (x: number, z: number, yaw: number, w: number, l: number) => {
      if (n >= MAX) return
      o.position.set(x, 0.014, z)
      o.rotation.y = yaw
      o.scale.set(w * 2 + 1.4, 1, l * 2 + 1.6)
      o.updateMatrix()
      m.setMatrixAt(n++, o.matrix)
    }
    put(s.x, 0, rig.yaw, CFG.car.halfW, CFG.car.halfL)
    for (const v of s.vehicles) {
      const z = toZ(v.s)
      if (z > 12 || z < -170 || (v.fly && v.fly.y > 0.6)) continue
      put(v.x, z, 0, SIZE[v.kind].w, SIZE[v.kind].l)
    }
    m.count = n
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <>
      <primitive object={m} />
      <Cast />
    </>
  )
}
