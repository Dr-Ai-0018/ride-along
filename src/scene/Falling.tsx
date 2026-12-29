import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { makeRng } from '../game/rng'
import { live, useGame } from '../session'
import { BEND, NOISE, U, ZONE, calm } from './shared'

const RAIN = 4600,
  FLAKES = 2600,
  SPLASH = 1100
const uniforms = {
  uBend: U.bend,
  time: U.time,
  uZone: U.zone,
  uTun: U.tun,
  uOdo: U.odo,
  uSky: U.sky,
  uFlash: U.flash,
  uX: { value: 0 },
  v: { value: 40 },
  boost: { value: 0 },
  far: { value: 1 },
}
/** 雨本身不发光：路灯底下、车灯前面才亮，别处只有一点天光。 */
const LIT = `
  uniform float uOdo,uX,uFlash;
  vec3 lit(vec3 p){
    float dz=mod(uOdo-p.z+15.,30.)-15., dx=abs(p.x)-7.4, r=max(8.-p.y,0.)*.52+.5;
    float lamp=exp(-(dx*dx+dz*dz)/(r*r))*step(p.y,8.1)*(.25+.75*p.y/8.);
    float d=max(-p.z-1.8,0.), w=1.1+d*.13, hx=p.x-uX, hy=p.y-.75;
    float head=step(.01,d)*exp(-(hx*hx+hy*hy*1.6)/(w*w))*exp(-d*.045);
    return vec3(.50,.62,.85)*.07+mix(vec3(1.,.66,.36),vec3(.66,.83,1.),brAt(p.z))*lamp*1.15+vec3(.86,.93,1.)*head*.75+vec3(.8,.88,1.2)*uFlash*.45;
  }
  /* 雨一阵大一阵小 */
  float gust(float t){
    return .78+.16*sin(t*.63)+.12*sin(t*1.37+1.7);
  }
`
function cloud(count: number, material: THREE.ShaderMaterial, seed: number) {
  const r = makeRng(seed),
    p = new THREE.PlaneGeometry(1, 1),
    g = new THREE.InstancedBufferGeometry()
  g.index = p.index
  g.setAttribute('position', p.attributes.position!)
  g.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      new Float32Array(count * 4).map(() => r()),
      4,
    ),
  )
  const mesh = new THREE.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  return { mesh, g, count }
}
const glowing = (vertexShader: string, fragmentShader: string) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader,
    fragmentShader,
  })

/** 身边的雨丝：长短由车速决定，静止时直着落，快起来迎面扑。 */
const drops = () =>
  glowing(
    `
      ${ZONE} ${LIT} attribute vec4 seed;
      uniform float time,v,boost;
      varying vec3 c;
      varying vec2 q;
      void main(){
        vec3 b=vec3(36.,13.,66.), p=seed.xyz*b;
        float fall=11.+seed.w*4., wind=1.6+1.4*sin(time*.41);
        p.y=mod(p.y-time*fall,b.y);
        p.x=mod(p.x+time*1.2+p.y*wind*.09,b.x)-b.x*.5+uX*.6;
        p.z=mod(p.z+mod(uOdo,b.z),b.z)-58.;
        vec3 dir=vec3(-wind,-fall,v*.62+boost*26.)*(.021+.012*seed.w);
        vec3 at=p+dir*position.y;
        vec4 m=viewMatrix*vec4(at,1.), e=viewMatrix*vec4(dir,0.);
        float d=max(-m.z,.1);
        vec2 flow=(m.xy+e.xy*.5)/max(d-e.z*.5,.1)-(m.xy-e.xy*.5)/max(d+e.z*.5,.1), n=length(flow)>1e-5?normalize(vec2(-flow.y,flow.x)):vec2(1.,0.);
        m.xy+=n*position.x*(.0045+d*.0011);
        q=position.xy*2.;
        c=lit(p)*(.45+.75*seed.w)*smoothstep(1.2,5.,d)*(1.-smoothstep(38.,58.,d))*(1.-tunAt(p.z))*gust(time)*1.15;
        gl_Position=projectionMatrix*m;
      }
    `,
    `
      varying vec3 c;
      varying vec2 q;
      void main(){
        gl_FragColor=vec4(c*max(1.-q.x*q.x,0.)*max(1.-q.y*q.y,0.),1.);
      }
    `,
  )
const flakes = () =>
  glowing(
    `
      ${ZONE} attribute vec4 seed;
      uniform float time,uOdo,v,boost;
      varying float a;
      varying vec2 q;
      void main(){
        vec3 b=vec3(34.,15.,62.), p=seed.xyz*b;
        p.y=mod(p.y-time*(1.5+seed.w*1.4),b.y);
        p.x+=sin(time*(.7+seed.w)+seed.z*40.)*.7;
        p.x=mod(p.x+time*1.1,b.x)-b.x*.5;
        p.z=mod(p.z+mod(uOdo,b.z),b.z)-52.;
        /* 一帧里走过的那一小段，静止时就是一个圆点 */
        vec3 dir=vec3(.02,-.02,1.)*(v*.006+boost*.3);
        vec4 m=viewMatrix*vec4(p,1.), e=viewMatrix*vec4(dir,0.);
        float w=.028+.034*seed.w*seed.w;
        vec2 along=length(e.xy)>1e-4?normalize(e.xy):vec2(0.,1.);
        m.xyz+=e.xyz*position.y;
        m.xy+=along*position.y*w+vec2(-along.y,along.x)*position.x*w;
        a=(.30+.45*seed.w)*smoothstep(2.5,9.,-m.z)*(1.-tunAt(p.z));
        q=position.xy*2.;
        gl_Position=projectionMatrix*m;
      }
    `,
    `
      varying float a;
      varying vec2 q;
      void main(){
        float k=(1.-smoothstep(.2,1.,abs(q.x)))*(1.-smoothstep(.4,1.,abs(q.y)));
        gl_FragColor=vec4(vec3(.82,.88,1.)*a*k,1.);
      }
    `,
  )
/** 水花的样子：砸下去一个亮点，往上蹿两三根歪斜的细水丝，转眼就散。 */
const CROWN = `
  varying vec3 c;
  varying vec3 q;
  flat varying float id;
  void main(){
    vec2 p=clamp(q.xy,-1.,1.);
    float up=p.y*.5+.5, lean=id*2.-1.;
    vec2 o=vec2(p.x*1.1,(up-.08)*4.);
    float a=exp(-dot(o,o)*7.)*(1.-q.z);
    float x1=p.x-(lean*.5+.25)*up, x2=p.x+(.55-lean*.3)*up, h=.25+.75*q.z;
    a+=(exp(-x1*x1*160.)+.7*exp(-x2*x2*220.))*smoothstep(h,h-.35,up)*smoothstep(q.z*.7-.2,q.z*.7+.1,up)*.7;
    gl_FragColor=vec4(c*a*(1.-q.z)*smoothstep(1.,.75,max(abs(p.x),abs(p.y))),1.);
  }
`
const splashes = () =>
  glowing(
    `
      ${BEND} ${ZONE} ${NOISE} ${LIT} attribute vec4 seed;
      uniform float time;
      varying vec3 c,q;
      flat varying float id;
      void main(){
        float ph=time*(3.4+seed.w)+seed.x*9., turn=floor(ph), t=fract(ph);
        /* 每溅完一次换个地方；溅着的时候钉在路面上，跟着地一起往后走 */
        vec2 at=vec2(h21(vec2(seed.y*61.,turn)),h21(vec2(turn,seed.z*47.)));
        vec3 p=vec3((at.x-.5)*26.,0.,mod(at.y*48.+mod(uOdo,48.),48.)-42.);
        id=at.x;
        float size=.045+.07*seed.w*seed.w;
        vec4 m=viewMatrix*vec4(p,1.);
        m.xy+=vec2(position.x*2.,position.y+.5)*size*(.6+.9*t)*(1.+max(-m.z-10.,0.)*.03);
        c=lit(p+vec3(0.,.4,0.))*2.6*smoothstep(2.,5.,-m.z)*(1.-smoothstep(28.,44.,-m.z))*(1.-tunAt(p.z));
        q=vec3(position.xy*2.,t);
        gl_Position=projectionMatrix*bent(m);
      }
    `,
    CROWN,
  )
/** 砸在车顶和引擎盖上的水花；点是从车身表面量出来的，挂在车身上。 */
export function makeRoofRain(points: number[]) {
  const p = new THREE.PlaneGeometry(1, 1),
    g = new THREE.InstancedBufferGeometry()
  g.index = p.index
  g.setAttribute('position', p.attributes.position!)
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(points), 3))
  const mesh = new THREE.Mesh(
    g,
    glowing(
      `
        ${BEND} ${ZONE} ${NOISE} ${LIT} uniform float time;
        attribute vec3 at;
        varying vec3 c,q;
      flat varying float id;
        void main(){
          float ph=time*4.6+h21(at.xz*9.)*11., t=fract(ph), on=step(.45,h21(vec2(floor(ph),at.x*31.+at.z*7.)));
          id=h21(vec2(floor(ph),at.z*13.));
          vec4 m=modelViewMatrix*vec4(at,1.);
          m.xy+=vec2(position.x*1.8,position.y+.45)*(.03+.035*id);
          c=(lit(vec3(uX,1.5,at.z))+.05)*1.7*on;
          q=vec3(position.xy*2.,t);
          gl_Position=projectionMatrix*bent(m);
        }
      `,
      CROWN,
    ),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  return {
    mesh,
    set(rain: number) {
      g.instanceCount = Math.round((points.length / 3) * rain)
      mesh.visible = !calm && rain > 0.02
    },
  }
}
/** 远处的雨幕：三层细密的雨，被风吹成一片浓一片淡，路灯经过时那一片会亮。 */
function curtains() {
  const g = new THREE.InstancedBufferGeometry(),
    p = new THREE.PlaneGeometry(1, 1)
  g.index = p.index
  g.setAttribute('position', p.attributes.position!)
  g.setAttribute('z', new THREE.InstancedBufferAttribute(new Float32Array([-80, -46, -26]), 1))
  g.instanceCount = 3
  const mesh = new THREE.Mesh(
    g,
    glowing(
      `
        ${ZONE} attribute float z;
        varying vec3 w;
        varying float open;
        void main(){
          w=vec3(position.x*(30.-z*2.),(position.y+.5)*(14.-z*.42),z);
          open=1.-tunAt(z);
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }
      `,
      `
        ${ZONE} ${NOISE} ${LIT} uniform float time;
        uniform vec4 uSky;
        varying vec3 w;
        varying float open;
        float sheet(vec2 p,float n,float seed){
          p.x+=p.y*.07;
          float id=floor(p.x*n), h=h21(vec2(id,seed)), y=p.y*.16+time*(1.5+h*.7)+h*13.;
          float k=h21(vec2(id,floor(y)+seed)), f=fract(y), x=abs(fract(p.x*n)-.5);
          return step(.45,k)*smoothstep(0.,.5,f)*smoothstep(1.,.55,f)*smoothstep(.5,.1,x);
        }
        void main(){
          float n=90./-w.z, s=sheet(w.xy,n,-w.z)+.7*sheet(w.xy+7.3,n*1.7,3.-w.z);
          float drift=smoothstep(.25,.8,vn(vec2(w.x*.05-time*.35,w.y*.03+time*.22-w.z)));
          float edge=smoothstep(0.,2.5,w.y);
          vec3 c=(lit(w)*.9+vec3(.035,.045,.065))*(s*.34+.10)*(.35+.9*drift)*gust(time);
          gl_FragColor=vec4(c*edge*open*uSky.x*uSky.x*(1.-uSky.w*.4),1.);
        }
      `,
    ),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  return mesh
}

/** 天上落下来的雨和雪。量跟着天气走，进隧道就没了；速度越快，越是迎面扑来。 */
export function Falling() {
  const w = useMemo(() => {
    const root = new THREE.Group(),
      rain = cloud(RAIN, drops(), 5),
      splash = cloud(SPLASH, splashes(), 31),
      snow = cloud(FLAKES, flakes(), 9),
      sheet = curtains()
    root.add(sheet, splash.mesh, rain.mesh, snow.mesh)
    return { root, rain, splash, snow, sheet, flake: 0 }
  }, [])
  useFrame((_, dt) => {
    const s = live.sim,
      wet = U.sky.value.x,
      inside =
        ['run', 'station', 'over'].includes(useGame.getState().phase) && useGame.getState().view === 'cabin'
    uniforms.boost.value += ((s.boosting ? 1 : 0) - uniforms.boost.value) * 0.12
    uniforms.uX.value = s.x
    uniforms.v.value = Math.max(0, s.v)
    w.flake += (s.sky.flake - w.flake) * (1 - Math.exp(-dt * 2.5))
    for (const [k, amount] of [
      [w.rain, wet ** 1.2],
      [w.splash, inside ? 0 : wet],
      [w.snow, w.flake],
    ] as const) {
      k.g.instanceCount = Math.round(k.count * amount)
      k.mesh.visible = amount > 0.01
    }
    w.sheet.visible = wet > 0.15
  })
  return calm ? null : <primitive object={w.root} />
}
