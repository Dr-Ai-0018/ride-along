import { useFrame, useLoader } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import skylineUrl from '../assets/skyline.webp?url'
import { ROAD_HALF } from '../game/config'
import { live } from '../session'
import { LAMP } from './Road'
import {
  DAY,
  DAYLIGHT,
  FACING,
  RAMP,
  SKY,
  roadside,
  BEND,
  NOISE,
  U,
  ZONE,
  bend,
  calm,
  capped,
  glow,
} from './shared'

const SPAN = 16
/** 真实的灯在高速下拖出的光：直接拉长灯本身，所以每道光都连着一个实物。 */
function trail(geo: THREE.BufferGeometry, metres: number) {
  const at = geo.attributes.position as THREE.BufferAttribute,
    base = Array.from({ length: at.count }, (_, i) => Math.sign(at.getZ(i))),
    rest = Math.abs(at.getZ(0))
  return (rush: number) => {
    base.forEach((side, i) => at.setZ(i, side * (rest + (rush * metres) / 2)))
    at.needsUpdate = true
  }
}
function repeated(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  xs: { x: number; flip?: boolean }[],
  gap: number,
  count: number,
) {
  const m = new THREE.InstancedMesh(geo, mat, xs.length * count),
    o = new THREE.Object3D()
  let i = 0
  for (const { x, flip } of xs)
    for (let k = 0; k < count; k++) {
      o.position.set(x, 0, -k * gap)
      o.rotation.y = flip ? Math.PI : 0
      o.updateMatrix()
      m.setMatrixAt(i++, o.matrix)
    }
  m.frustumCulled = false
  return { m, gap }
}
const BULB = ['#ffb765', '#bfe0ff']
export function World() {
  const group = useRef<THREE.Group>(null),
    far = useLoader(THREE.TextureLoader, skylineUrl)
  const w = useMemo(() => {
    const steel = roadside(
        capped(
          new THREE.MeshStandardMaterial({
            color: '#8993a1',
            metalness: 0.8,
            roughness: 0.42,
            side: THREE.DoubleSide,
          }),
        ),
      ),
      dark = roadside(new THREE.MeshStandardMaterial({ color: '#262e3a', metalness: 0.6, roughness: 0.55 })),
      pole = roadside(dark.clone(), 'open'),
      H = ROAD_HALF + 1.6
    const both = [{ x: -H }, { x: H, flip: true }],
      arm = new THREE.CatmullRomCurve3(
        [
          [0, 0, 0],
          [0, 5, 0],
          [0.06, 7, 0],
          [0.5, 7.8, 0],
          [1.6, 8.02, 0],
        ].map((p) => new THREE.Vector3(...(p as [number, number, number]))),
      ),
      lampX = [{ x: -LAMP.x - 1.6 }, { x: LAMP.x + 1.6, flip: true }]
    const rail = new THREE.BoxGeometry(0.07, 0.3, SPAN / 2, 1, 1, 2).translate(0, 0.72, -SPAN / 4)
    const stud = new THREE.BoxGeometry(0.05, 0.1, 0.1).translate(0.06, 0.98, 0),
      heads = [0, 1].map(() => new THREE.BoxGeometry(1, 0.04, 0.26).translate(2, 7.95, 0)),
      trails = [trail(stud, 3.2), ...heads.map((g) => trail(g, 1.6))]
    const items = [
      repeated(rail, steel, both, SPAN / 2, 58),
      repeated(new THREE.BoxGeometry(0.12, 0.8, 0.14).translate(-0.08, 0.4, 0), dark, both, SPAN / 4, 110),
      repeated(stud, roadside(glow('#ffb04a', 1.8)), both, SPAN / 2, 50),
      repeated(new THREE.TubeGeometry(arm, 18, 0.08, 6), pole, lampX, LAMP.gap, 15),
      repeated(new THREE.BoxGeometry(1.2, 0.1, 0.36).translate(2, 8.02, 0), pole, lampX, LAMP.gap, 15),
    ]
    const bulbs = BULB.map((c, i) =>
      repeated(heads[i]!, roadside(glow(c, 6), i ? 'cool' : 'warm'), lampX, LAMP.gap, 15),
    )
    const cone = repeated(
      new THREE.ConeGeometry(4, 7.8, 24, 1, true).translate(2, 4, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uBend: U.bend, uZone: U.zone, uTun: U.tun, uRamp: U.ramp, uSky: U.sky, uDay: U.day },
        vertexShader: `
          ${BEND} ${RAMP} ${ZONE} varying float h,vB,vD;
          varying vec3 n,v;
          void main(){
            h=uv.y;
            vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
            n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
            vec4 wp=modelMatrix*instanceMatrix*vec4(position,1.);
            p.xyz+=mat3(viewMatrix)*vec3(wp.x>0.?rampW(wp.z):0.,0.,0.);
            v=normalize(-p.xyz);
            vD=-p.z;
            gl_Position=projectionMatrix*bent(p);
            float oz=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).z;
            vB=brAt(oz);
            if(tunAt(oz)>.5) gl_Position=vec4(2.,2.,2.,1.);
          }
        `,
        fragmentShader:
          FACING +
          `
            varying float h,vB,vD;
            varying vec3 n,v;
            ${SKY} uniform vec3 uDay; void main(){
              /* 空气里有雾、有雨雪，光柱才看得见；晴夜几乎没有 */
              float air=.25+uSky.x*.8+uSky.z*1.2+uSky.w*1.6;
              gl_FragColor=vec4(uDay.y*air*(1.-murk(vD))*mix(vec3(1.,.62,.29),vec3(.6,.8,1.),vB)*.11*h*h*pow(facing(n,v),2.2),1.);
            }
          `,
      }),
      lampX,
      LAMP.gap,
      12,
    )
    // 跨海大桥的塔和拉索，每 240 米一组。
    const bridge = new THREE.Group(),
      white = bend(new THREE.MeshStandardMaterial({ color: '#aeb9c8', metalness: 0.2, roughness: 0.6 })),
      o = new THREE.Object3D(),
      T = 240,
      rope = new THREE.BoxGeometry(0.09, 0.09, 1, 1, 1, 6),
      ropeMat = bend(new THREE.MeshBasicMaterial({ color: '#5a6c86' }))
    for (let k = 0; k < 4; k++) {
      const tower = new THREE.Group(),
        cable: THREE.Matrix4[] = []
      tower.position.z = -k * T - 105 // 和路灯错开半档，拉索不从灯杆里穿过去
      bridge.add(tower)
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(2, 58, 3, 1, 8, 1), white)
        p.position.set(side * (H + 3.4), 25, 0)
        p.frustumCulled = false
        tower.add(p)
        for (let c = 1; c <= 9; c++)
          for (const dir of [-1, 1]) {
            const top = new THREE.Vector3(side * (H + 3.2), 50 - c * 1.6, 0),
              end = new THREE.Vector3(side * (H + 0.6), 0.6, dir * c * 12)
            o.position.copy(top).lerp(end, 0.5)
            o.lookAt(end)
            o.scale.set(1, 1, top.distanceTo(end))
            o.updateMatrix()
            cable.push(o.matrix.clone())
          }
        if (side > 0)
          for (const y of [12, 46]) {
            const b = new THREE.Mesh(new THREE.BoxGeometry(H * 2 + 7, 1.6, 2), white)
            b.position.set(0, y, 0)
            b.frustumCulled = false
            const l = new THREE.Mesh(new THREE.BoxGeometry(H * 2 + 6, 0.14, 0.1), glow('#58b7ff', 3))
            l.position.set(0, y - 0.9, 1.1)
            l.frustumCulled = false
            tower.add(b, l)
          }
      }
      const cables = new THREE.InstancedMesh(rope, ropeMat, cable.length)
      cable.forEach((m, i) => cables.setMatrixAt(i, m))
      cables.frustumCulled = false
      tower.add(cables)
    }
    far.colorSpace = THREE.SRGBColorSpace
    far.wrapS = THREE.RepeatWrapping
    far.generateMipmaps = false
    far.minFilter = THREE.LinearFilter
    far.needsUpdate = true
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(800, 32, 18),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          time: U.time,
          uFlash: U.flash,
          uBridge: U.cool,
          fogC: U.fog,
          far: { value: far },
          uFar: U.far,
          uSky: U.sky,
          uClear: U.clear,
          uBolt: U.bolt,
          ...DAYLIGHT,
          uSunL: U.sunL,
        },
        vertexShader: `
            varying vec3 d;
            void main(){
              d=position;
              gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }
          `,
        fragmentShader: `
          uniform float time,uFlash,uBridge,uFar,uClear;
          uniform sampler2D far;
          uniform vec3 fogC;
          uniform vec2 uBolt;
          uniform vec3 uSunL;
          varying vec3 d;
          ${NOISE} ${SKY} ${DAY} void main(){
            vec3 v=normalize(d);
            float h=max(v.y,0.);
            float c=smoothstep(.30,.74,fbm(v.xz/(h+.13)*.75+time*.01))*(1.-uClear*.72);
            vec3 warm=mix(vec3(.17,.09,.05),vec3(.05,.09,.16),uBridge);
            vec3 col=mix(vec3(.034,.050,.090),vec3(.008,.012,.026),smoothstep(0.,.42,h))+mix(warm,vec3(.026,.036,.068),smoothstep(0.,.26,h))*c*.85+warm*1.2*exp(-h*15.);
            if(uClear>.01){
              vec2 sp=vec2(atan(v.x,-v.z),asin(clamp(v.y,-1.,1.)))*62., sc=floor(sp);
              float sh=h21(sc);
              vec2 so=fract(sp)-.5-(vec2(h21(sc+3.),h21(sc+8.))-.5)*.7;
              float star=step(.90,sh)*exp(-dot(so,so)*(260.-(sh-.9)*1700.))*(.75+.25*sin(time*2.+sh*400.))*smoothstep(.04,.2,h);
              vec3 md=normalize(vec3(-.42,.33,-1.));
              float ma=acos(clamp(dot(v,md),-1.,1.)), moon=1.-smoothstep(.026,.028,ma), sea=fbm(v.xy*95.);
              col+=uClear*(1.-c)*(star*vec3(1.3,1.45,1.7)*(1.-moon)+moon*vec3(1.05,1.02,.92)*(.62+.5*sea)+vec3(.30,.36,.48)*(exp(-ma*26.)*.5+exp(-ma*6.)*.10));
            }
            if(uDay.x>.001){
              float up=dot(v,uSunL), sun=max(up,0.), veil=smoothstep(.34,.80,fbm(v.xz/(h+.16)*.62+time*.006+7.))*(1.-uClear*.35);
              vec3 air=mix(uHor,uZen,1.-exp(-h*4.6));
              air+=uSunC*(.10*pow(sun,6.)+.16*pow(sun,48.))*exp(-h*1.6);
              /* 云：朝太阳的一边被照亮，背着的压暗；太阳低的时候云底是红的 */
              vec3 puff=uAmb*.52+uHor*.18+uSunC*(.05+.13*pow(sun,3.));
              air=mix(air,puff,veil*smoothstep(.015,.16,h)*.78);
              air+=uSunC*(smoothstep(.99962,.99978,up)*4.2+.42*pow(sun,900.))*(1.-veil*.6);
              col=mix(col,air,uDay.x);
              warm*=1.-uDay.x;
            }
            col+=uFlash*(.25+c)*vec3(.35,.38,.6);
            if(uFlash>.12&&uBolt.y>=0.&&v.y>.01&&v.y<.62){
              /* 闪电：一条主干带细抖，半腰分出一杈 */
              float az=mod(atan(v.x,-v.z)-uBolt.x+3.14159,6.28318)-3.14159, e=v.y, k=uBolt.y;
              float trunk=(fbm(vec2(e*8.+k,k*1.3))-.45)*.34+(vn(vec2(e*60.,k+4.))-.5)*.030;
              float da=abs(az-trunk), up=max(.30-e,0.), fork=trunk+up*(fract(k)>.5?.9:-.9)+(vn(vec2(e*75.,k+9.))-.5)*.035;
              float db=abs(az-fork)+step(.30,e);
              float line=smoothstep(.0045,.0008,da)+.55*smoothstep(.003,.0005,db)+.22*exp(-da*70.)+.10*exp(-db*90.);
              col+=line*uFlash*vec3(3.,3.4,4.6)*smoothstep(.62,.45,e);
            }
            col=mix(col,fogC+warm*.4,exp(-h*40.));
            /* 远处的城：一整圈两遍，前面 1 度埋进雾里 */ float el=v.y/.30;
            if(el<1.&&el>-.02){
              vec3 t=texture2D(far,vec2(atan(v.x,-v.z)/3.14159+.18,clamp(el,.004,1.))).rgb;
              float lit=dot(t,vec3(.3,.5,.2));
              col=mix(col,t*(.95+uBridge*.35)+t*smoothstep(.25,.7,lit)*1.3+uFlash*.05,uFar*(1.-uDay.x)*(1.-smoothstep(.45,1.,el)*(1.-smoothstep(.10,.3,lit)))*.92);
              if(uDay.x>.001){
                /* 白天远处的城只剩一层层楼影 */
                float az=atan(v.x,-v.z);
                for(int i=0;i<2;i++){
                  float f=i==0?92.:58., q=az*f+float(i)*3.7, b=floor(q), top=(.05+.30*pow(h21(vec2(b,float(i)+2.)),2.6)*(.35+.9*vn(vec2(az*3.1,float(i)*5.))))*(i==0?1.15:.80);
                  top+=step(.80,h21(vec2(b,9.)))*step(abs(fract(q)-.5),.05)*.05;
                  col=mix(col,mix(fogC,uAmb*.16,i==0?.22:.42),uFar*uDay.x*(1.-smoothstep(top-.004,top+.004,el)));
                }
              }
              col=mix(col,haze(fogC,1.4)+warm*.25,uFar*exp(-max(el,0.)*16.)*.75);
            }
            col=mix(col,fogC*(1.-.35*smoothstep(0.,.6,h)),smoothstep(0.,1.,uSky.w)*.98);
            gl_FragColor=vec4(col,1.);
          }
        `,
      }),
    )
    sky.renderOrder = -10
    const root = new THREE.Group()
    root.add(sky, cone.m, bridge, ...bulbs.map((b) => b.m), ...items.map((i) => i.m))
    return { trails, root, sky, items: [...items, cone, ...bulbs], bulbs, bridge, T }
  }, [far])
  useFrame(() => {
    // 天亮路灯就灭，灯头只剩一点白塑料的颜色
    w.bulbs.forEach((b, i) =>
      (b.m.material as THREE.MeshBasicMaterial).color
        .set(BULB[i]!)
        .multiplyScalar(0.25 + 5.75 * U.day.value.y ** 2),
    )
    if (!calm) for (const pull of w.trails) pull(U.rush.value)
    const s = live.sim.s,
      [edge, from, to] = U.zone.value.toArray()
    for (const { m, gap } of w.items) m.position.z = (s % gap) + (gap > 20 ? 0 : gap * 2)
    w.sky.rotation.y = U.heading.value
    w.bridge.position.z = s % w.T
    for (const t of w.bridge.children) {
      const z = t.position.z + w.bridge.position.z
      t.visible = (z > edge! ? from : to) === 2 && Math.abs(z - edge!) > 12
    }
  })
  return <primitive ref={group} object={w.root} />
}
