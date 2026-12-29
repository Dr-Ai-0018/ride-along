import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { ROAD_HALF } from '../game/config'
import { makeRng } from '../game/rng'
import { BEND, NOISE, U, ZONE, calm } from './shared'

// 沙暴逼近时看得见的三样：贴着路面淌的沙流、从车后往前翻的沙团、打着旋掠过的沙粒。
// 远处的雾色和最后盖住屏幕的沙幕在 Stage.tsx 里。

const PUFFS = 64,
  GRAINS = 220,
  N = PUFFS + GRAINS
/** 沙自己不亮，只有路灯经过时亮一下；和别处同一套 30 米一盏的灯。 */
const LIT = `
  uniform vec3 uDay,uAmb,uSunC;
  vec3 lit(float z){
    float dz=mod(uS-z+15.,30.)-15.;
    return (vec3(.17,.12,.075)+mix(vec3(1.,.62,.30),vec3(.75,.74,.70),brAt(z))*.42*uDay.y*exp(-dz*dz*.014)+(uAmb*.42+uSunC*.09)*vec3(1.,.80,.56))*(1.-.35*tunAt(z));
  }
`
const uniforms = {
  uBend: U.bend,
  uZone: U.zone,
  uTun: U.tun,
  uS: U.s,
  uSand: U.sand,
  uDay: U.day,
  uAmb: U.amb,
  uSunC: U.sunC,
  time: U.time,
}
function blown() {
  const r = makeRng(29),
    p = new THREE.PlaneGeometry(1, 1),
    g = new THREE.InstancedBufferGeometry()
  g.index = p.index
  g.setAttribute('position', p.attributes.position!)
  g.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      new Float32Array(N * 4).map(() => r()),
      4,
    ),
  )
  g.setAttribute(
    'grain',
    new THREE.InstancedBufferAttribute(
      new Float32Array(N).map((_, i) => (i < PUFFS ? 0 : 1)),
      1,
    ),
  )
  g.instanceCount = N
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms,
      vertexShader: `
        ${BEND} ${ZONE} attribute vec4 seed;
        attribute float grain;
        uniform float time,uS;
        uniform vec2 uSand;
        varying vec2 u;
        varying vec4 look;
        varying vec3 light;
        ${LIT} void main(){
          float near=uSand.x, age=fract(seed.x+time*mix(.26+.16*seed.w,.55+.5*seed.w,grain)), side=seed.z<.5?-1.:1., f=fract(seed.z*2.);
          /* 远的时候只在两边翻，越近越往路中间合拢 */
          vec3 p=vec3(side*mix(mix(11.+f*13.,1.+f*12.,near*near),f*9.,grain),0.,mix(16.-age*88.,10.-age*46.,grain));
          float size=mix(2.6+4.2*seed.w,1.,grain);
          p.y=mix(size*.20+seed.y*mix(.4,3.2,near),.15+seed.y*seed.y*4.+.25*sin(time*5.+seed.x*40.),grain);
          p.x+=sin(time*1.7+seed.x*30.+age*6.)*mix(.8,.35,grain);
          vec4 m=viewMatrix*vec4(p,1.);
          float d=-m.z;
          vec4 e=viewMatrix*vec4(.12*sin(seed.x*50.),.06,1.,0.);
          vec2 along=length(e.xy)>1e-4?normalize(e.xy):vec2(0.,1.);
          float w=.008+.010*seed.w;
          if(grain>.5){
            m.xyz+=e.xyz*position.y*(.14+.30*seed.w);
            m.xy+=along*position.y*w+vec2(-along.y,along.x)*position.x*w;
          }else m.xy+=position.xy*vec2(1.55,.85)*size;
          u=position.xy*2.;
          float want=mix(.05,.95,fract(seed.w*7.7)), there=smoothstep(want-.12,want+.12,near+uSand.y*.4);
          float a=there*smoothstep(0.,.14,age)*smoothstep(1.,.72,age)*smoothstep(mix(3.,.8,grain),mix(9.,2.4,grain),d);
          look=vec4(a*mix(.34+.24*near,.62,grain),grain,seed.x*37.,age);
          light=lit(p.z)*mix(1.,1.7,grain);
          gl_Position=projectionMatrix*bent(m);
          if(a<.004) gl_Position=vec4(2.,2.,2.,1.);
        }
      `,
      fragmentShader: `
        varying vec2 u;
        varying vec4 look;
        varying vec3 light;
        ${NOISE} void main(){
          float d=max(0.,1.-dot(u,u)), torn=1.;
          vec3 c=light;
          if(look.y<.5){
            /* 噪声把边啃散，里面有明有暗，看不出是一张张贴片 */
            float n=fbm(u*vec2(1.6,1.3)+vec2(look.z,look.z*1.7-look.w*2.2));
            torn=smoothstep(.20,.70,n)*1.25;
            c*=.55+.9*n+.25*u.y;
          }
          gl_FragColor=vec4(max(c,0.),clamp(d*torn*look.x,0.,1.));
        }
      `,
    }),
  )
  m.renderOrder = 5
  return m
}
/** 贴着路面淌过去的沙流，比沙团先到。 */
function stream() {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry((ROAD_HALF + 1.1) * 2, 150, 6, 60).rotateX(-Math.PI / 2).translate(0, 0.045, -64),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
        ${BEND} varying vec3 w;
        varying float vD;
        void main(){
          w=position;
          vec4 m=viewMatrix*vec4(position,1.);
          vD=-m.z;
          gl_Position=projectionMatrix*bent(m);
        }
      `,
      fragmentShader: `
        uniform float time,uS;
        uniform vec2 uSand;
        varying vec3 w;
        varying float vD;
        ${NOISE} ${ZONE} ${LIT} void main(){
          float s=uS-w.z-time*52., sway=sin((uS-w.z)*.05+time*1.3)*.7;
          float n=fbm(vec2((w.x+sway)*.95,s*.055))*.65+vn(vec2((w.x+sway)*3.4,s*.16))*.35;
          float a=smoothstep(.66-.34*uSand.x,.86-.22*uSand.x,n)*smoothstep(0.,.25,uSand.x)*(.42+.45*uSand.x);
          a*=smoothstep(2.,7.,vD)*smoothstep(${(ROAD_HALF + 1.1).toFixed(2)},${(ROAD_HALF - 0.6).toFixed(2)},abs(w.x))*smoothstep(-139.,-80.,w.z);
          gl_FragColor=vec4(lit(w.z)*(.6+.7*n),clamp(a,0.,1.));
        }
      `,
    }),
  )
  m.renderOrder = 2
  return m
}
export function Sand() {
  const root = useMemo(() => {
    const g = new THREE.Group()
    g.add(stream(), blown())
    for (const m of g.children) m.frustumCulled = false
    return g
  }, [])
  useFrame(() => {
    root.visible = U.sand.value.x > 0.01
    root.children[1]!.visible = !calm
  })
  return <primitive object={root} />
}
