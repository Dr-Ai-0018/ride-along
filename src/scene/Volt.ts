import * as THREE from 'three'
import { makeRng } from '../game/rng'
import { live } from '../session'
import { BEND, NOISE, U, calm } from './shared'

// 电车车尾的两样东西：灯带显示回收了多少电，氮气和弹射时从车底往路面放电。

const ARCS = 12,
  SEG = 10
/** 灯带从中间往两边亮，亮多长就是存了多少电；能弹射时整条呼吸，回收时有光往里流。 */
function lightBar(at: [y: number, z: number]) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(1.16, 0.03, 0.03, 8, 1, 1).translate(0, ...at),
    new THREE.ShaderMaterial({
      toneMapped: false,
      uniforms: {
        uBend: U.bend,
        time: U.time,
        fill: { value: 0 },
        ready: { value: 0 },
        regen: { value: 0 },
        hit: { value: 0 },
      },
      vertexShader: `
        ${BEND} varying float x;
        void main(){
          x=abs(position.x)/.58;
          gl_Position=projectionMatrix*bent(modelViewMatrix*vec4(position,1.));
        }
      `,
      fragmentShader: `
        uniform float time,fill,ready,regen,hit;
        varying float x;
        void main(){
          float on=1.-smoothstep(fill-.02,fill+.02,x);
          vec3 c=vec3(.010,.022,.030)+on*vec3(.10,1.0,1.5)*(.9+ready*(1.1+1.1*sin(time*11.)));
          /* 一格格光往中间收 */
          c+=regen*vec3(.10,1.5,.65)*pow(.5+.5*sin((x*3.+time*2.6)*6.2832),6.);
          c+=hit*vec3(2.6,3.4,4.2);
          gl_FragColor=vec4(c,1.);
        }
      `,
    }),
  )
  m.frustumCulled = false
  return m
}
/** 电弧：从车底接到路面的折线，一秒换十几次样子；每条在屏幕上永远有宽度，不会细成锯齿。 */
function arcs() {
  const r = makeRng(29),
    g = new THREE.InstancedBufferGeometry(),
    pos: number[] = [],
    idx: number[] = []
  for (let i = 0; i <= SEG; i++) pos.push(-1, i / SEG, 0, 1, i / SEG, 0)
  for (let i = 0; i < SEG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: ARCS * 4 }, r)), 4),
  )
  g.instanceCount = ARCS
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uBend: U.bend,
        time: U.time,
        c: { value: new THREE.Color() },
        k: { value: 0 },
        /** 长短，弹射和爆改时更长。 */ far: { value: 1 },
      },
      vertexShader: `
        ${BEND} ${NOISE} attribute vec4 seed;
        uniform float time,k,far;
        varying float side,t,live_;
        vec3 path(float t,float f){
          vec3 a=vec3((floor(seed.x*4.)-1.5)*.42,.30,2.02), b=vec3(a.x+(h21(vec2(f,seed.y))-.5)*1.3,.025,2.25+(.25+.75*seed.z)*far*(.5+.8*h21(vec2(seed.w,f))));
          vec3 p=mix(a,b,t);
          /* 中段往上拱一点，再加折 */
          float bow=t*(1.-t)*4.;
          p.y+=bow*.10*seed.w;
          p.x+=(h21(vec2(floor(t*10.+.5)+f*7.,seed.x*50.))-.5)*min(1.,bow*1.6)*.26;
          p.y=max(.02,p.y+(h21(vec2(floor(t*10.+.5)+f*5.,seed.z*50.))-.5)*bow*.16);
          return p;
        }
        void main(){
          float f=floor(time*(${calm ? '3.' : '16.'}+seed.x*5.)+seed.y*9.);
          t=position.y;
          side=position.x;
          live_=step(h21(vec2(f,seed.w*31.)),.25+.3*k);
          vec4 m=modelViewMatrix*vec4(path(t,f),1.), n=modelViewMatrix*vec4(path(min(1.,t+.1),f),1.), o=modelViewMatrix*vec4(path(max(0.,t-.1),f),1.);
          vec2 d=n.xy-o.xy;
          d=length(d)>1e-4?normalize(d):vec2(0.,1.);
          m.xy+=vec2(-d.y,d.x)*side*max(.006,-m.z*.0014)*(.5+seed.w);
          gl_Position=projectionMatrix*bent(m);
        }
      `,
      fragmentShader: `
        uniform vec3 c;
        uniform float k;
        varying float side,t,live_;
        void main(){
          float e=max(1.-abs(side),0.), core=smoothstep(.35,.8,e);
          vec3 col=c*e*2.5+vec3(.75,.92,1.)*core*5.;
          gl_FragColor=vec4(col*live_*k*(1.-.45*t),1.);
        }
      `,
    }),
  )
  m.frustumCulled = false
  m.renderOrder = 4
  return m
}
export function makeVolt(at: [y: number, z: number]) {
  const root = new THREE.Group(),
    bar = lightBar(at),
    arc = arcs(),
    b = (bar.material as THREE.ShaderMaterial).uniforms,
    a = (arc.material as THREE.ShaderMaterial).uniforms,
    tint = new THREE.Color('#6fd8ff')
  root.add(bar, arc)
  let hit = 0
  return {
    root,
    /** 弹射那一下。 */
    launch() {
      hit = 1
    },
    /** boost 是氮气喷得多足；返回这一刻放电多亮，路面照着它反光。 */
    update(dt: number, boost: number) {
      const s = live.sim,
        on = s.vehicle === 'electric'
      root.visible = on
      if (!on) return boost
      hit = Math.max(0, hit - dt * 2.2)
      const k = Math.max(boost, hit)
      b.fill!.value += (s.charge - b.fill!.value) * (1 - Math.exp(-dt * 14))
      b.ready!.value = s.launchReady ? 1 : 0
      b.regen!.value += (Math.max(0, -s.power) - b.regen!.value) * (1 - Math.exp(-dt * 10))
      b.hit!.value = calm ? 0 : hit
      a.c!.value.set(live.flame).lerp(tint, hit > boost ? 0.8 : 0.35)
      a.k!.value = k
      a.far!.value = 0.8 + hit * 0.9 + s.level('burst') * 0.18
      arc.visible = k > 0.02
      return k
    },
  }
}
