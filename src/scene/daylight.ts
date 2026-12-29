import * as THREE from 'three'
import { sunHeight } from '../game/daylight'
import { U } from './shared'

// 一天的光。钟点对应一行颜色，中间插值；天、路、楼、树、车都从 U 里读同一套太阳和天光。

type V = [number, number, number]
interface Key {
  at: number
  /** 天顶、地平线。 */ zen: V
  hor: V
  /** 直射的太阳、四面来的天光。 */ sun: V
  amb: V
}
const KEYS: Key[] = [
  { at: 4, zen: [0.012, 0.02, 0.045], hor: [0.036, 0.052, 0.095], sun: [0, 0, 0], amb: [0, 0, 0] },
  { at: 5, zen: [0.024, 0.05, 0.13], hor: [0.2, 0.15, 0.2], sun: [0, 0, 0], amb: [0.05, 0.08, 0.15] },
  { at: 5.6, zen: [0.05, 0.1, 0.24], hor: [0.62, 0.3, 0.2], sun: [0.25, 0.07, 0.02], amb: [0.17, 0.2, 0.32] },
  { at: 6.1, zen: [0.09, 0.17, 0.35], hor: [0.8, 0.4, 0.2], sun: [2.1, 0.85, 0.3], amb: [0.34, 0.36, 0.47] },
  {
    at: 7,
    zen: [0.12, 0.23, 0.44],
    hor: [0.68, 0.49, 0.35],
    sun: [2.9, 1.75, 0.95],
    amb: [0.52, 0.57, 0.68],
  },
  { at: 9, zen: [0.1, 0.23, 0.47], hor: [0.47, 0.55, 0.62], sun: [3, 2.55, 1.95], amb: [0.62, 0.74, 0.9] },
  {
    at: 12.5,
    zen: [0.09, 0.22, 0.48],
    hor: [0.43, 0.54, 0.65],
    sun: [3.1, 2.8, 2.4],
    amb: [0.68, 0.8, 0.96],
  },
  { at: 15.8, zen: [0.1, 0.22, 0.44], hor: [0.54, 0.53, 0.52], sun: [3, 2.4, 1.7], amb: [0.62, 0.7, 0.82] },
  {
    at: 17.2,
    zen: [0.11, 0.18, 0.36],
    hor: [0.8, 0.45, 0.22],
    sun: [2.7, 1.25, 0.48],
    amb: [0.44, 0.44, 0.54],
  },
  { at: 18, zen: [0.07, 0.1, 0.24], hor: [0.72, 0.24, 0.13], sun: [0.9, 0.22, 0.06], amb: [0.22, 0.2, 0.32] },
  { at: 18.8, zen: [0.03, 0.05, 0.14], hor: [0.24, 0.12, 0.16], sun: [0, 0, 0], amb: [0.07, 0.08, 0.16] },
  { at: 20, zen: [0.012, 0.02, 0.045], hor: [0.036, 0.052, 0.095], sun: [0, 0, 0], amb: [0, 0, 0] },
]
const { smoothstep: smooth, lerp } = THREE.MathUtils
const blend = (out: THREE.Vector3, a: V, b: V, t: number) =>
  out.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))
const grey = new THREE.Vector3()
/** 往同样亮的灰里靠，阴天用。 */
const dull = (v: THREE.Vector3, k: number, dim: number) => {
  const l = v.x * 0.3 + v.y * 0.5 + v.z * 0.2
  v.lerp(grey.set(l * 0.93, l, l * 1.08), k).multiplyScalar(1 - dim * k)
}
/** 太阳在天上的方位：日出日落都落在路的前方，中午慢慢挪过去。 */
let az = 0
/** cover 是云有多厚，0–1；snap 是换局那一下直接到位。 */
export function daylight(clock: number, cover: number, dt: number, snap: boolean) {
  let i = 0
  while (i < KEYS.length - 2 && clock > KEYS[i + 1]!.at) i++
  const a = KEYS[i]!,
    b = KEYS[i + 1]!,
    t = THREE.MathUtils.clamp((clock - a.at) / (b.at - a.at), 0, 1)
  blend(U.zen.value, a.zen, b.zen, t)
  blend(U.hor.value, a.hor, b.hor, t)
  blend(U.sunC.value, a.sun, b.sun, t).multiplyScalar((1 - cover) ** 1.6)
  blend(U.amb.value, a.amb, b.amb, t)
  dull(U.zen.value, cover * 0.95, -0.25)
  dull(U.hor.value, cover * 0.9, 0.18)
  dull(U.amb.value, cover * 0.8, 0.25)
  const h = sunHeight(clock),
    // 中午挪到侧面，街的一边亮一边暗，影子横过路面
    aim = U.heading.value + lerp(lerp(-0.2, -0.95, smooth(clock, 7, 9)), 0.24, smooth(clock, 11.5, 16.5)),
    low = clock > 5 && clock < 19 && h < 0.35
  az += (aim - az) * (snap || clock < 4.8 || clock > 19.5 ? 1 : 1 - Math.exp(-dt * (low ? 0.07 : 0.5)))
  const w = az - U.heading.value,
    up = Math.max(h, -0.2)
  U.sunL.value.set(Math.sin(az) * Math.cos(up), Math.sin(up), -Math.cos(az) * Math.cos(up))
  U.sunD.value.set(Math.sin(w) * Math.cos(up), Math.sin(up), -Math.cos(w) * Math.cos(up))
  U.day.value.set(
    smooth(clock, 4, 5.3) * (1 - smooth(clock, 18.7, 20)),
    1 - smooth(clock, 6.05, 6.7) * (1 - smooth(clock, 17.5, 18.1)) * (1 - cover * 0.35),
    smooth(clock, 5, 7.2) * (1 - smooth(clock, 17, 18.7)),
  )
}
/** 车漆要照见的那片天：夜里是实拍的环境图，天亮后换成现在的天色。 */
export function skyBall(night: THREE.Texture) {
  const scene = new THREE.Scene()
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        toneMapped: false,
        uniforms: {
          night: { value: night },
          uDay: U.day,
          uZen: U.zen,
          uHor: U.hor,
          uSunC: U.sunC,
          uSunD: U.sunD,
        },
        vertexShader:
          'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `
          uniform sampler2D night;
          uniform vec3 uDay,uZen,uHor,uSunC,uSunD;
          varying vec3 d;
          void main(){
            vec3 v=normalize(d);
            vec3 n=texture2D(night,vec2(atan(v.z,v.x)*.1591549+.5,asin(clamp(v.y,-1.,1.))*.3183099+.5)).rgb;
            vec3 c=mix(uHor,uZen,1.-exp(-max(v.y,0.)*3.));
            c+=uSunC*(.22*pow(max(dot(v,uSunD),0.),10.)+1.6*pow(max(dot(v,uSunD),0.),220.));
            c=mix(c,uHor*.22+uSunC*.03,1.-smoothstep(-.06,.02,v.y));
            /* 环境强度是按夜里定的，白天补回来 */
            gl_FragColor=vec4(mix(n,c*2.6,uDay.x),1.);
          }
        `,
      }),
    ),
  )
  return scene
}
