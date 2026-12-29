import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ROAD_HALF } from '../game/config'
import { makeRng } from '../game/rng'
import { live } from '../session'
import { DAY, DAYLIGHT, BEND, NOISE, RAMP, RISE, SKY, U, ZONE } from './shared'

const EDGE = ROAD_HALF + 2,
  CELL = 5,
  DEPTH = 520,
  TREES = 420,
  LOOP = 1050
/** 山势：一侧是崖壁、另一侧是山谷，隔几百米慢慢换边。e 是离路肩的距离。地面和树共用。 */
const LAND = `
  uniform float uSalt;
  ${NOISE} ${ZONE} ${RISE}
  float land(float side,float e,float s){
    float sw=smoothstep(.40,.60,vn(vec2(s*.0024,7.3+uSalt))), wall=side>0.?sw:1.-sw, r=fbm(vec2(e*.045+side*31.+uSalt*3.,s*.022)), up=smoothstep(1.5,26.,e)*(12.+r*24.)+smoothstep(20.,150.,e)*(26.+r*46.), down=-smoothstep(2.,46.,e)*(20.+r*9.)+smoothstep(75.,175.,e)*(34.+r*58.);
    return mix(down,up,wall)+(vn(vec2(e*.35,s*.3))-.5)*1.6*smoothstep(1.,6.,e)-.05;
  }
  /* 山脚在交界处慢慢升起来，隧道两侧一定是山 */ float hill(float side,float e,float s,float z){
    float h=land(side,e,s), d=uZone.y==uZone.z?1e3:uZone.z==1.?uZone.x-z:z-uZone.x;
    h*=mix(1.,smoothstep(0.,110.,d),smoothstep(25.,70.,e));
    h*=mix(1.,rise(z,250.,490.),smoothstep(4.,40.,e));
    return mix(h,max(h,smoothstep(0.,22.,e)*30.),1.-smoothstep(uTun.y,uTun.y+70.,abs(z-uTun.x)));
  }
`
export function Mountain() {
  const g = useMemo(() => {
    const uniforms = {
        uBend: U.bend,
        uZone: U.zone,
        uTun: U.tun,
        uS: U.odo, // 山形不循环，里程归零会让整座山跳一下
        uSalt: U.salt,
        uRamp: U.ramp,
        uFlash: U.flash,
        fogC: U.fog,
        time: U.time,
        uSky: U.sky,
        ...DAYLIGHT,
      },
      root = new THREE.Group()
    const cols = 34,
      rows = DEPTH / CELL,
      pos: number[] = [],
      idx: number[] = []
    for (const side of [-1, 1]) {
      const base = pos.length / 3
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) pos.push(side, 180 * (i / cols) ** 1.9, 20 - j * CELL)
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const a = base + j * (cols + 1) + i,
            b = a + cols + 1
          idx.push(a, a + 1, b, b, a + 1, b + 1)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    // 网格跟着里程一格一格挪，山形才不会在地上游动。
    const ground = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms,
        vertexShader: `
          ${BEND} ${RAMP} ${LAND} uniform float uS;
          varying vec3 vP,vN;
          varying float vD;
          void main(){
            float side=position.x,e=position.y,z=position.z+mod(uS,${CELL.toFixed(1)}),s=uS-z, h=hill(side,e,s,z), hx=hill(side,e+1.,s,z)-h, hz=hill(side,e,s-1.,z+1.)-h;
            vN=normalize(vec3(-hx*side,1.,-hz));
            vec3 p=vec3(side*(${EDGE.toFixed(2)}+e+(side>0.?rampW(z):0.)),h,z);
            vP=vec3(e,h,s);
            vec4 m=viewMatrix*vec4(p,1.);
            vD=length(m.xyz);
            gl_Position=projectionMatrix*bent(m);
          }
        `,
        fragmentShader: `
          uniform float uFlash;
          uniform vec3 fogC;
          uniform float uS;
          varying vec3 vP,vN;
          varying float vD;
          ${NOISE} ${ZONE} ${SKY} ${DAY} void main(){
            if(mtAt(uS-vP.z)<.5) discard;
            vec3 n=vN/max(length(vN),1e-4);
            float steep=1.-clamp(n.y,0.,1.), t=fbm(vP.xz*vec2(.5,.35)+vP.y*.3);
            vec3 rock=mix(vec3(.085,.088,.098),vec3(.16,.155,.15),t)*(.65+.5*vn(vec2(vP.z*.25,vP.y*1.1))), grass=mix(vec3(.018,.034,.026),vec3(.040,.058,.036),t), a=mix(grass,rock,smoothstep(.22,.5,steep+t*.12-.06));
            a=mix(a,vec3(.30,.335,.40)*(.7+.5*t),uSky.z*smoothstep(.40,.72,n.y+t*.3-.12));
            float dz=mod(vP.z+15.,30.)-15., lamp=26./(vP.x*vP.x*.5+dz*dz*.35+vP.y*vP.y*.35+16.)*uDay.y;
            vec3 col=a*(daylit(n)*1.9+vec3(.20,.27,.44)*(.45+.9*max(dot(n,normalize(vec3(-.35,.75,-.5))),0.))+vec3(1.,.58,.26)*lamp*2.6+uFlash*vec3(.7,.75,1.));
            col=mix(col,haze(fogC,1.6)+vec3(.010,.014,.024)*uDay.y,1.-exp(-clearer(vD)*.0046));
            col=mix(col,fogC,murk(vD));
            gl_FragColor=vec4(col,1.);
          }
        `,
      }),
    )
    const // 六层往下垂的枝条，越往上越小；树干的 uv 记成 2，着色器靠它分辨。
      skirts = Array.from({ length: 6 }, (_, i) =>
        new THREE.ConeGeometry(1.95 - i * 0.27, 2.3 - i * 0.12, 11, 1, true)
          .rotateY(i * 1.3)
          .translate(0, 2 + i * 1.02, 0),
      ),
      trunk = new THREE.CylinderGeometry(0.1, 0.2, 2.4, 5).translate(0, 0.9, 0),
      tuv = trunk.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < tuv.count; i++) tuv.setY(i, 2)
    const pine = mergeGeometries([...skirts, trunk])!
    const tree = new THREE.InstancedBufferGeometry()
    tree.index = pine.index
    for (const k of ['position', 'normal', 'uv']) tree.setAttribute(k, pine.getAttribute(k))
    const at = new Float32Array(TREES * 4)
    tree.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4))
    tree.instanceCount = TREES
    // 树的位置每 LOOP 米循环一次，uS 自己每 6300 米循环，正好整除。
    const forest = new THREE.Mesh(
      tree,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms,
        vertexShader: `
          ${BEND} ${RAMP} ${LAND} attribute vec4 at;
          uniform float uS,time;
          varying vec3 vN;
          varying vec4 vI;
          varying vec2 vU;
          varying float vD;
          void main(){
            vU=uv;
            float z=16.-mod(at.z-uS,${LOOP.toFixed(1)}), s=uS-z;
            float lap=floor(s/${LOOP.toFixed(1)}), luck=h21(vec2(at.z*1.7,lap*2.3+uSalt));
            vec3 p=position*at.w*mix(.6,1.,luck);
            p.x+=sin(time*1.3+at.z)*.02*p.y;
            float h=hill(at.x,at.y,s,z);
            vI=vec4(at.y,position.y,mod(s+15.,30.)-15.,fract(at.z*7.31));
            vN=normal;
            p+=vec3(at.x*(${EDGE.toFixed(2)}+at.y+(at.x>0.?rampW(z):0.)),h-.3,z);
            vec4 m=viewMatrix*vec4(p,1.);
            vD=length(m.xyz);
            gl_Position=projectionMatrix*bent(m);
            if(mtAt(z-3.)*mtAt(z+3.)<.5||abs(z-uTun.x)<uTun.y+4.||h21(vec2(lap+uSalt,at.z*3.1))<.18) gl_Position=vec4(2.,2.,2.,1.);
          }
        `,
        fragmentShader: `
          uniform float uFlash;
          uniform vec3 fogC;
          varying vec3 vN;
          varying vec4 vI;
          varying vec2 vU;
          varying float vD;
          ${NOISE} ${SKY} ${DAY} void main(){
            vec3 n=vN/max(length(vN),1e-4);
            /* 每层下沿咬成一根根枝梢，中间再透几道缝 */
            float wood=step(1.5,vU.y), ang=vU.x*13.+vI.w*9., tooth=abs(fract(ang)-.5)*2., twig=vn(vec2(ang*3.,vU.y*9.+vI.w*40.));
            if(wood<.5&&(vU.y<.62*tooth*(.45+.8*twig)||twig<.22*(1.-vU.y))) discard;
            vec3 a=mix(vec3(.016,.036,.030),vec3(.040,.066,.040),vI.w)*(.50+.10*vI.y)*(.55+.9*twig)*mix(.55,1.25,1.-min(vU.y,1.));
            a=mix(a,vec3(.035,.028,.024),wood);
            a=mix(a,vec3(.30,.335,.40),uSky.z*(1.-wood)*smoothstep(.30,.62,twig+(1.-vU.y)*.35-tooth*.2));
            float lamp=24./(vI.x*vI.x*.5+vI.z*vI.z*.35+18.)*uDay.y;
            vec3 col=a*(daylit(n)*2.1+uSunC*.25+vec3(.24,.32,.50)*(.5+.8*max(dot(n,normalize(vec3(-.35,.75,-.5))),0.))+vec3(1.,.6,.28)*lamp*1.5+uFlash*vec3(.7,.75,1.));
            col=mix(col,haze(fogC,1.6)+vec3(.010,.014,.024)*uDay.y,1.-exp(-clearer(vD)*.0046));
            col=mix(col,fogC,murk(vD));
            gl_FragColor=vec4(col,1.);
          }
        `,
      }),
    )
    ground.frustumCulled = forest.frustumCulled = false
    root.add(ground, forest)
    return { root, where: tree.getAttribute('at') as THREE.InstancedBufferAttribute, seed: NaN }
  }, [])
  useFrame(() => {
    const z = U.zone.value,
      { seed } = live.sim
    // 每把松林重种一遍。
    if (g.seed !== seed) {
      g.seed = seed
      const r = makeRng(seed * 19 + 41)
      for (let i = 0; i < TREES; i++) {
        const size = 0.7 + r() * 0.95
        // 枝条最宽 1.95 倍，留出灯杆和箭头牌的位置
        g.where.setXYZW(i, i % 2 ? 1 : -1, 2.6 + size * 1.95 + r() ** 1.7 * 85, r() * LOOP, size)
      }
      g.where.needsUpdate = true
    }
    g.root.visible = (z.z === 1 && z.x > -540) || (z.y === 1 && z.x < 60)
  })
  return <primitive object={g.root} />
}
