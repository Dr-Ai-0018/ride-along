import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { makeRng } from '../game/rng'
import { SIZE } from '../game/types'
import { live } from '../session'
import { rig } from './Player'
import { BEND, NOISE, U, ZONE, calm, toZ } from './shared'

const CARS = 12,
  PER = 46
/** 轮子甩出来的东西随路面变：湿路是水雾，雪地是雪粉，干路只有打滑时才冒胎烟。
 * 全部在着色器里算，靠近尾灯的部分被染红。第 0 格是玩家。 */
export function Mist() {
  const m = useMemo(() => {
    const n = CARS * PER,
      r = makeRng(11),
      p = new THREE.PlaneGeometry(1, 1),
      g = new THREE.InstancedBufferGeometry()
    g.index = p.index
    g.setAttribute('position', p.attributes.position!)
    g.instanceCount = n
    g.setAttribute(
      'seed',
      new THREE.InstancedBufferAttribute(
        new Float32Array(n * 4).map(() => r()),
        4,
      ),
    )
    g.setAttribute(
      'car',
      new THREE.InstancedBufferAttribute(
        new Float32Array(n).map((_, i) => Math.floor(i / PER)),
        1,
      ),
    )
    const x = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uBend: U.bend,
          time: U.time,
          uCar: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) },
          uTint: { value: new THREE.Color('#ff2a18') },
          uHot: { value: 0 },
          uSlide: { value: 0 },
          uAmt: { value: new Float32Array(CARS) },
          uSnow: { value: 0 },
          uSmoke: { value: 0 },
          uOdo: U.odo,
          uZone: U.zone,
          uTun: U.tun,
          uBrake: { value: 0 },
          uDay: U.day,
          uAmb: U.amb,
        },
        // uCar：x、车尾 z、轮距半宽、车速
        vertexShader: `
          ${BEND} ${ZONE} attribute vec4 seed;
          attribute float car;
          uniform vec4 uCar[${CARS}];
          uniform vec3 uDay,uAmb;
          uniform float time,uSlide,uSnow,uSmoke,uOdo,uBrake,uAmt[${CARS}];
          varying vec2 u;
          varying vec4 look;
          varying vec3 light;
          void main(){
            vec4 c=uCar[int(car+.5)];
            float mine=step(car,.5), smoke=mine*uSmoke, slide=mine*uSlide;
            /* 四成是甩出来的水丝，其余是贴地往后拖的水汽；雪和胎烟只有后一种 */
            float wire=step(.6,seed.w)*(1.-max(uSnow,smoke)), k=clamp(c.w/45.,0.,1.8), s=fract(seed.w*7.3);
            float age=fract(seed.x+time*mix(.9+seed.y*.7,2.1+seed.y,wire)), side=seed.z<.5?-1.:1., f=fract(seed.z*2.)-.5;
            vec3 p=vec3(c.x+side*(c.z-.14)+f*mix(.2+age*1.5,.16+age*.7,wire),0.,c.y-.55+age*mix(2.6+4.6*seed.y,2.+3.*s,wire)*k);
            p.y=mix(.10+pow(age,.65)*(.22+.52*s)*k,.06+age*(1.5*s+.25)*k-age*age*1.3*k,wire);
            p.x+=slide*age*f*3.4;
            p.y+=uSnow*age*(.35-age*.5)*k+smoke*age*(.5+1.1*s);
            p.y=max(p.y,.03);
            float w=mix(mix(.13,.62,sqrt(age))*(.7+.6*s)*(1.+slide*.5+smoke*.9),.010+.012*s,wire), l=mix(.30+.85*k*(1.-.6*max(slide,smoke)),.10+.24*k,wire);
            vec4 m=viewMatrix*vec4(p,1.), e=viewMatrix*vec4(0.,mix(.05,.3-age*.9,wire),1.,0.);
            float d=-m.z;
            vec2 along=length(e.xy)>1e-4?normalize(e.xy):vec2(0.,1.);
            m.xyz+=e.xyz*position.y*l;
            m.xy+=along*position.y*w*.8+vec2(-along.y,along.x)*position.x*w;
            u=position.xy*2.;
            float a=(1.-age)*smoothstep(0.,.12,age)*smoothstep(7.,32.,c.w)*uAmt[int(car+.5)]*step(.01,c.z)*smoothstep(1.4,4.2,d);
            look=vec4(a*mix(.17+.30*smoke+.10*uSnow,.42,wire),wire,seed.x*37.+car,age);
            /* 水汽自己不亮：路灯经过时亮一下，挨着尾灯那截被染红 */
            float dz=mod(uOdo-p.z+15.,30.)-15., back=max(p.z-c.y,0.);
            vec3 lamp=mix(vec3(1.,.70,.42),vec3(.70,.85,1.),brAt(p.z))*(.16+.95*exp(-dz*dz*.016))*uDay.y+uAmb*.55;
            float red=exp(-back*.9)*mix(.5,(.22+.55*uBrake)*(1.-.6*smoke),mine);
            light=mix(lamp+vec3(.10,.13,.19),vec3(.62,.62,.64)*(.35+.6*exp(-dz*dz*.016)),smoke)+vec3(1.,.07,.04)*red;
            gl_Position=projectionMatrix*bent(m);
          }
        `,
        fragmentShader: `
          uniform vec3 uTint;
          uniform float uHot,time;
          varying vec2 u;
          varying vec4 look;
          varying vec3 light;
          ${NOISE} void main(){
            float d=max(0.,1.-dot(u,u));
            /* 用噪声把团块啃散，看不出是一颗颗圆球 */
            float torn=smoothstep(.22,.78,fbm(u*vec2(1.5,.9)+vec2(look.z,look.z*1.7-look.w*1.3)));
            float shape=mix(d*torn*1.5,d,look.y);
            gl_FragColor=vec4((light+uTint*uHot*.25*step(look.z,1.)*(1.-look.w))*shape*look.x,1.);
          }
        `,
      }),
    )
    x.frustumCulled = false
    x.renderOrder = 3
    return x
  }, [])
  useFrame(() => {
    const s = live.sim,
      u = (m.material as THREE.ShaderMaterial).uniforms,
      C = u.uCar!.value as THREE.Vector4[]
    const amt = u.uAmt!.value as Float32Array,
      kick = Math.max(s.sky.wet, s.sky.snow * 0.95),
      here = s.inTunnel ? 0.12 : kick
    u.uSnow!.value = Math.min(1, s.sky.snow * 1.5)
    let n = 1
    const slide = u.uSlide!
    slide.value += ((s.drift || s.handbrake ? 1 : 0) - slide.value) * 0.14
    // 路越干，打滑冒的越是烟。
    const smoke = slide.value * (1 - Math.min(1, here * 1.8))
    u.uSmoke!.value = smoke
    u.uBrake!.value = rig.brake
    amt[0] = Math.max(here, smoke * 0.95)
    C[0]!.set(
      s.x + Math.sin(rig.yaw) * 1.4 * slide.value,
      2.0 - slide.value * 0.5,
      0.95,
      Math.max(0, s.v) * (s.drift ? 2.2 : 1),
    )
    u.uHot!.value += ((s.boosting ? 1 : 0) - u.uHot!.value) * 0.12
    ;(u.uTint!.value as THREE.Color).set(live.flame)
    for (const o of s.vehicles) {
      if (n >= CARS) break
      if (o.fly || o.s < s.s - 12 || o.s > s.s + 130) continue
      amt[n] = Math.abs(o.s - s.zone.at) < s.zone.half ? 0.1 : kick
      C[n++]!.set(o.x, toZ(o.s) + SIZE[o.kind].l, SIZE[o.kind].w, o.v * 1.25)
    }
    for (; n < CARS; n++) C[n]!.set(0, 0, 0, 0)
  })
  return calm ? null : <primitive object={m} />
}
