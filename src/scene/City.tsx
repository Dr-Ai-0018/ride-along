import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { ROAD_HALF } from '../game/config'
import { makeRng, type Rng } from '../game/rng'
import type { Sim } from '../game/sim'
import { live } from '../session'
import { DAY, DAYLIGHT, BEND, FACING, NOISE, RAMP, SKY, U, ZONE, RISE } from './shared'

// 城里护栏外的一切：绿化带、行道树、隔音屏和楼。横断面和 Road.tsx 里的 town 那段对应。

/** 楼每隔这么远重复一遍；路边的东西 LOOP 一遍，能整除 U.s 的 6300。 */
const CITY = 1000,
  LOOP = 525,
  /** 灌木矮，只铺近处，也能整除。 */ NEAR = 262.5,
  /** 临街的楼从离路肩这么远的地方开始。 */ FRONT = ROAD_HALF + 17.2
const uniforms = {
  uBend: U.bend,
  uZone: U.zone,
  uTun: U.tun,
  uRamp: U.ramp,
  uS: U.s,
  uOdo: U.odo,
  uSalt: U.salt,
  uSky: U.sky,
  uFlash: U.flash,
  fogC: U.fog,
  time: U.time,
  ...DAYLIGHT,
}

/** 一座城：每把按种子重新排一遍，街口、楼距、高矮都不一样。 */
function planCity(r: Rng) {
  const at: number[] = [],
    dim: number[] = []
  // x 是靠路那一面的位置；base 是从多高开始往上盖。
  const box = (
    side: number,
    x: number,
    s: number,
    w: number,
    h: number,
    l: number,
    base: number,
    seed: number,
    style: number,
  ) => {
    at.push(side * (x + w / 2), s, base, seed)
    dim.push(w, h, l, style)
  }
  for (const side of [-1, 1]) {
    // 临街一排：挨着盖，有裙楼、主楼、退台和楼顶机房。
    for (let s = 6; s < CITY - 24;) {
      const l = Math.min(15 + r() * 15, CITY - 4 - s), // 最后一栋不能压到下一圈的头一栋
        w = 13 + r() * 7,
        h = 11 + r() * 17,
        seed = r(),
        style = r(),
        mid = s + l / 2
      box(side, FRONT, mid, w, h, l, 0, seed, style)
      if (r() < 0.45)
        box(side, FRONT + 2.5, mid, w - 3, 7 + r() * 26, l * (0.55 + r() * 0.25), h, seed, style)
      else box(side, FRONT + w * 0.35, mid + l * (r() - 0.5) * 0.4, 4.5, 2.8, 5, h, seed, -1)
      s += l + (r() < 0.25 ? 9 + r() * 8 : 1.5 + r() * 2.5)
    }
    // 后面两排越远越高，撑出城市的层次；一栋挨一栋排，互不相插。
    for (const row of [1, 2])
      for (let s = 5; s < CITY - 20;) {
        const l = Math.min(12 + r() * 15, CITY - 4 - s)
        box(
          side,
          FRONT + (row === 1 ? 26 + r() * 6 : 56 + r() * 12),
          s + l / 2,
          13 + r() * (row === 1 ? 7 : 13),
          22 + r() * 22 + row * 10 + r() ** 4 * 75,
          l,
          0,
          r(),
          r(),
        )
        s += l + 3 + r() * 22
      }
  }
  return { at, dim }
}
const HOUSES = 900
function buildings() {
  const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    g = new THREE.InstancedBufferGeometry(),
    city = { value: 0 }
  g.index = cube.index
  g.setAttribute('position', cube.attributes.position!)
  g.setAttribute('normal', cube.attributes.normal!)
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(HOUSES * 4), 4))
  g.setAttribute('dim', new THREE.InstancedBufferAttribute(new Float32Array(HOUSES * 4), 4))
  g.instanceCount = 0
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uCity: city },
      vertexShader: `
        ${BEND} ${ZONE} ${RAMP} ${NOISE} ${RISE} attribute vec4 at,dim;
        uniform float uCity,uOdo,uSalt;
        varying vec3 vL,vN,vW;
        flat varying vec4 vS,vD;
        varying float vZ;
        void main(){
          float side=sign(at.x), oz=60.-mod(at.y-uCity,${CITY}.);
          /* 每过一圈就换一座城：同一栋楼的高矮、窗格、用途都重掷，偶尔空出一块地；叠在一起的几层共用 at.w，所以一起变 */
          float lap=floor((uOdo-oz)/${CITY}.)+uSalt, h1=h21(vec2(at.w*91.7,lap*3.1)), h2=h21(vec2(lap*5.3,at.w*57.3));
          float tall=mix(.65,1.3,h21(vec2(lap*7.7,1.3)))*mix(.62,1.5,h1);
          /* 城郊：离山、离海越近楼越矮 */
          float shore=uZone.y==uZone.z?1e3:abs(oz-uZone.x);
          tall*=mix(1.,mix(.34,1.,smoothstep(20.,300.,shore)),step(shore,300.))*rise(oz,560.,900.);
          vec3 size=vec3(dim.x,dim.y*tall,dim.z), p=position*size;
          vL=p+vec3(dim.x*.5,0.,dim.z*.5);
          vN=normal;
          vD=vec4(size,at.z*tall);
          vS=vec4(fract(at.w+h2),dim.w<-.5?dim.w:fract(dim.w+h1*3.7),at.xy+floor(lap*17.));
          p+=vec3(at.x+side*brAt(oz)*(150.+abs(at.x)*1.5)+(side>0.?rampW(oz):0.),at.z*tall,oz);
          vW=p;
          vec4 m=viewMatrix*vec4(p,1.);
          vZ=-m.z;
          gl_Position=projectionMatrix*bent(m);
          /* 整栋都要在山和隧道外面，半截插进山里的不要 */
          float half_=dim.z*.5+3.;
          if(mtAt(oz-half_)+mtAt(oz+half_)>.5||abs(oz-uTun.x)<uTun.y+half_||(abs(at.x)<60.&&h2<.09)) gl_Position=vec4(2.,2.,2.,1.);
        }
      `,
      fragmentShader: `
        uniform float time,uFlash,uS;
        uniform vec3 fogC;
        varying vec3 vL,vN,vW;
        flat varying vec4 vS,vD;
        varying float vZ;
        ${NOISE} ${SKY} ${DAY}
        float span(float v,float a,float b,float w){
          return smoothstep(a-w,a+w,v)*(1.-smoothstep(b-w,b+w,v));
        }
        void main(){
          float office=step(.52,vS.y), plain=step(vS.y,-.5), street=exp(-max(abs(vW.x)-${FRONT.toFixed(1)},0.)*.09), dz=mod(uS-vW.z+15.,30.)-15.;
          vec3 wall=mix(mix(vec3(.062,.060,.060),vec3(.088,.074,.060),vS.x),vec3(.036,.044,.056),office);
          wall*=.8+.4*vn(vL.zy*vec2(.5,.35)+vS.x*30.);
          vec3 lamp=vec3(1.,.58,.27)*street*(.35+.65*exp(-dz*dz*.012))*exp(-max(vW.y-3.,0.)*.16)*2.1*uDay.y;
          vec3 day=vec3(.16,.20,.31)*(.55+.45*max(vN.z,0.))+uFlash*vec3(.9,1.,1.4), col;
          /* 白天的墙面：夜里压得很暗的底色提回来，街谷里下半截晒不到低太阳 */
          day+=daylit(vN)*mix(1.,.6+.4*smoothstep(2.,26.,vW.y),uDay.x)*3.1;
          if(vN.y>.5){
            col=mix(wall,vec3(.30,.33,.39),uSky.z)*(day+lamp*.3);
          }else{
            bool fx=abs(vN.x)>.5;
            vec3 rd=normalize(vW-cameraPosition);
            float along=fx?rd.z:rd.x, inward=max(abs(fx?rd.x:rd.z),.02);
            vec2 uv=vec2(fx?vL.z:vL.x,vL.y), size=vec2(fx?vD.z:vD.x,vD.y);
            float ground=step(vD.w,.1)*step(uv.y,4.6);
            vec2 cs=mix(mix(vec2(3.1,3.1),vec2(2.7,3.7),office),vec2(5.4,4.6),ground);
            uv.y-=(1.-ground)*step(vD.w,.1)*4.6;
            /* 窗格按墙宽取整，墙角不会切半扇窗 */
            cs.x=size.x/max(1.,floor(size.x/cs.x+.5));
            vec2 c=floor(uv/cs), p=fract(uv/cs)*cs, fw=fwidth(uv)*.8+.006;
            float soft=smoothstep(.35,1.4,max(fw.x,fw.y)), id=h21(c+vS.zw*.37), fl=h21(vec2(c.y+3.,vS.x*91.));
            /* 开窗：住宅是一扇扇的，写字楼是整排玻璃，底层是落地门厅 */
            vec2 lo=mix(mix(vec2(.62,.95),vec2(.07,.95),office),vec2(.22,.12),ground), hi=mix(mix(vec2(cs.x-.62,2.62),vec2(cs.x-.07,cs.y-.14),office),vec2(cs.x-.22,3.55),ground);
            float win=span(p.x,lo.x,hi.x,fw.x)*span(p.y,lo.y,hi.y,fw.y), frame=1.-span(p.x,lo.x+.07,hi.x-.07,fw.x)*span(p.y,lo.y+.07,hi.y-.07,fw.y);
            float mull=abs(p.x-cs.x*.5);
            frame=max(frame,(1.-smoothstep(.03,.03+fw.x,mull))*(1.-office*(1.-ground)));
            win=mix(win,(hi.x-lo.x)*(hi.y-lo.y)/(cs.x*cs.y),soft);
            frame*=1.-soft;
            win*=(1.-plain)*step(c.y*cs.y+cs.y,size.y-(1.-ground)*step(vD.w,.1)*4.6+.05);
            /* 看进屋里：视线打到天花板、地板、侧墙还是后墙 */
            float deep=mix(3.6,6.5,ground), tx=(along>0.?cs.x-p.x:p.x)/max(abs(along),.001), ty=(rd.y>0.?cs.y-p.y:p.y)/max(abs(rd.y),.001), tz=deep/inward, t=min(tz,min(tx,ty));
            vec3 q=vec3(p.x+along*t,p.y+rd.y*t,inward*t/deep);
            float room=t==ty?(rd.y>0.?.85+1.6*span(q.x,cs.x*.35,cs.x*.65,.05)*span(q.z,.25,.7,.05):.30):t==tx?.62-.22*q.z:.60;
            /* 靠后墙的柜子、沙发，只看得见轮廓 */
            float seat=.5+1.3*h21(vec2(floor(q.x*1.6),id*77.));
            if(t==tz) room*=mix(1.,.28,1.-smoothstep(seat,seat+.05,q.y));
            float cover=(1.-office)*(1.-ground)*step(.45,h21(c+21.)), pull=.15+.7*h21(c+31.);
            room=mix(room,.55+.12*sin(p.x*34.),cover*step(pull,abs(p.x/cs.x-.5)*2.2));
            room*=1.-ground*.45*smoothstep(1.2,0.,p.y);
            /* 门厅里的前台和柱子 */
            room*=1.-ground*.55*step(.55,h21(vec2(floor(q.x*.9),id*31.)))*(1.-smoothstep(1.,1.06,q.y));
            room=mix(room,.62,soft);
            float on=max(step(mix(mix(.70,.50,vS.x),mix(.78,.52,vS.x),office),id*.72+fl*mix(.18,.42,office)),ground*step(.3,id));
            vec3 lc=mix(mix(vec3(1.,.58,.27),vec3(1.,.80,.55),h21(c+5.)),vec3(.62,.80,1.),step(.62,office*.45+h21(c+11.)*.5));
            float f=pow(1.-inward,3.);
            vec3 glass=vec3(.006,.009,.014)+fogC*(.35+.9*f)*(1.-uDay.x*.75)+lamp*.03+uFlash*vec3(.12,.14,.2);
            glass+=daylit(vN)*.012+mix(uHor,uZen,clamp(.5+rd.y*2.,0.,1.))*uDay.x*(.10+.55*f);
            /* 照在玻璃上的太阳 */
            vec3 rr=reflect(rd,vN);
            glass+=uSunC*pow(max(dot(rr,uSunD),0.),90.)*.9;
            glass+=mix(1.,.10,uDay.z)*lc*room*on*(.22+.62*h21(c+2.))*mix(1.,1.5,ground);
            float slab=1.-smoothstep(.16,.16+fw.y,p.y), pier=1.-smoothstep(.10,.10+fw.x,min(p.x,cs.x-p.x));
            wall*=1.+(slab*.55+pier*office*.4)*(1.-soft)-.45*(1.-office)*(1.-ground)*(1.-soft)*span(p.y,.17,.40,fw.y);
            wall=mix(wall,vec3(.30,.33,.39),uSky.z*(1.-soft)*(1.-office)*span(p.y,lo.y-.13,lo.y,fw.y)*span(p.x,lo.x-.1,hi.x+.1,fw.x));
            vec3 face=wall*(day+lamp);
            /* 门厅上方的雨棚灯带 */
            face+=mix(1.,.2,uDay.z)*lc*ground*step(.3,id)*span(p.y,3.68,3.78,fw.y)*span(p.x,.2,cs.x-.2,fw.x)*.9;
            col=mix(face,mix(glass,wall*.45*(day+lamp),frame),win);
            /* 高楼顶上一圈灯 */
            col+=mix(vec3(.22,.5,1.),vec3(1.,.52,.22),step(.8,vS.y))*span(size.y-vL.y,.35,.6,fw.y)*office*step(.55,vS.x)*step(20.,vD.w+vD.y)*1.3*uDay.y;
          }
          col=mix(col,haze(fogC,1.5)+vec3(.02,.012,.006)*uDay.y,1.-exp(-clearer(vZ)*.0034));
          col=mix(col,fogC,murk(vZ));
          gl_FragColor=vec4(col,1.);
        }
      `,
    }),
  )
  mesh.frustumCulled = false
  return { mesh, city, geo: g }
}

/** 路边一批同样的东西。at 是（哪一侧、离路肩多远、里程、大小）。 */
function strip(geo: THREE.BufferGeometry, at: number[], mat: THREE.ShaderMaterial) {
  const g = new THREE.InstancedBufferGeometry()
  g.index = geo.index
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.getAttribute(k))
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4))
  g.instanceCount = at.length / 4
  const m = new THREE.Mesh(g, mat)
  m.frustumCulled = false
  return m
}
const PLACE = `
  ${NOISE} attribute vec4 at;
  uniform float uS,uOdo,uSalt;
  float spot(){
    return 20.-mod(at.z-uS,SPAN);
  }
  vec3 stand(float z){
    return vec3(at.x*(${ROAD_HALF.toFixed(2)}+at.y+(at.x>0.?rampW(z):0.)),0.,z);
  }
  /* 这一圈里它的运气：大小、有没有，每圈每把都不同 */
  float luck(float z,float k){
    return h21(vec2(at.z*1.37+k,floor((uOdo-z)/SPAN)*2.3+uSalt+at.x));
  }
  bool gone(float z){
    return mtAt(z-3.)+mtAt(z+3.)+brAt(z)>.5||abs(z-uTun.x)<uTun.y+4.;
  }
`
/** 树冠和灌木：圆球的边缘按噪声咬掉，看过去是一簇簇叶子而不是球。 */
const leafy = (span: number) =>
  new THREE.ShaderMaterial({
    defines: { SPAN: span.toFixed(1) },
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      ${BEND} ${ZONE} ${RAMP} ${PLACE} attribute float leaf;
      uniform float time;
      varying vec3 vL,vN,vV,vI;
      varying float vD,vLeaf;
      void main(){
        float z=spot(), a=at.z*2.4+luck(z,3.)*6., c=cos(a), s=sin(a);
        mat3 spin=mat3(c,0.,-s,0.,1.,0.,s,0.,c);
        vec3 p=spin*position*at.w*mix(.72,1.08,luck(z,1.))*(1.-smoothstep(SPAN-60.,SPAN-22.,-z)); /* 远端从地里长出来，不突然冒 */
        p.x+=sin(time*1.6+at.z)*.018*p.y;
        vL=position+at.z;
        vLeaf=leaf;
        vN=spin*normal;
        vI=vec3(at.y,p.y,mod(uS-z+15.,30.)-15.);
        vec3 w=p+stand(z);
        vV=cameraPosition-w;
        vec4 m=viewMatrix*vec4(w,1.);
        vD=-m.z;
        gl_Position=projectionMatrix*bent(m);
        /* 灯杆脚下不长灌木；有的路段只剩草地 */
        bool pole=at.y<4.4&&abs(mod(uS-z+15.,30.)-15.)<1.3;
        if(gone(z)||pole||luck(z,2.)<.14||(at.y<4.4&&vn(vec2((uOdo-z)*.018,uSalt+at.x))<.32)) gl_Position=vec4(2.,2.,2.,1.);
      }
    `,
    fragmentShader: `
      uniform float uFlash;
      uniform vec3 fogC;
      varying vec3 vL,vN,vV,vI;
      varying float vD,vLeaf;
      ${NOISE} ${FACING} ${SKY} ${DAY} void main(){
        vec3 n=normalize(vN+1e-4);
        float k=vn(vL.xy*6.+vL.z*5.)*.45+vn(vL.zy*13.+vL.x*9.)*.55, rim=facing(vN,vV);
        if(vLeaf>.5&&k<.80-rim*1.05) discard;
        vec3 a=vLeaf>.5?mix(vec3(.010,.022,.012),vec3(.070,.105,.046),k*k*1.6)*(.55+.45*smoothstep(-.6,.7,n.y)):vec3(.040,.032,.026);
        a=mix(a,vec3(.30,.335,.40),uSky.z*smoothstep(.25,.75,n.y*.8+k*.9-.35)*vLeaf);
        float dx=vI.x-1.9, dy=vI.y-8., lamp=75./(dx*dx+vI.z*vI.z*.8+dy*dy+14.)*uDay.y;
        vec3 col=a*(daylit(n)*2.3+uSunC*.35*pow(1.-rim,2.)+vec3(.16,.20,.31)*(.6+.6*n.y)+vec3(1.,.60,.29)*lamp*(.55+.45*n.y)+uFlash*vec3(.8,.85,1.1));
        col=mix(col,haze(fogC,1.5),1.-exp(-clearer(vD)*.0034));
        gl_FragColor=vec4(mix(col,fogC,murk(vD)),1.);
      }
    `,
  })
function greens(r: Rng) {
  // 顶点共用：默认的球每个三角形各存一份，几百丛下来手机吃不消。
  const ball = (x: number, y: number, z: number, k: number, squash = 0.8) => {
      const g = new THREE.IcosahedronGeometry(k, 1).scale(1, squash, 1).translate(x, y, z)
      g.deleteAttribute('uv')
      g.deleteAttribute('normal')
      const q = mergeVertices(g)
      q.computeVertexNormals()
      return q
    },
    join = (leaves: THREE.BufferGeometry[], wood: THREE.BufferGeometry[]) => {
      const parts = [...leaves, ...wood].map((q, i) => {
        q.deleteAttribute('uv')
        q.setAttribute(
          'leaf',
          new THREE.Float32BufferAttribute(
            Array(q.getAttribute('position').count).fill(i < leaves.length ? 1 : 0),
            1,
          ),
        )
        return q
      })
      return mergeGeometries(parts)!
    }
  // 树冠用八团大小不一的叶子叠出来，轮廓才不像剪过的球。
  const crown = Array.from({ length: 8 }, (_, i) => {
      const a = i * 2.4,
        up = i / 7,
        out = (1.25 - up * 0.85) * (0.55 + r() * 0.5)
      return ball(Math.cos(a) * out, 3 + up * 3, Math.sin(a) * out, 1.12 + r() * 0.35, 0.8)
    }),
    bush = join([ball(0, 0.28, 0, 0.66), ball(0.3, 0.2, 0.55, 0.55), ball(-0.12, 0.18, -0.5, 0.5)], []),
    tree = join(crown, [
      new THREE.CylinderGeometry(0.08, 0.15, 3.2, 6).translate(0, 1.6, 0),
      new THREE.CylinderGeometry(0.04, 0.07, 1.7, 5).rotateZ(0.6).translate(-0.45, 3.4, 0),
      new THREE.CylinderGeometry(0.04, 0.07, 1.7, 5).rotateX(0.6).translate(0, 3.4, 0.45),
    ])
  // 树冠当成一个整体受光：法线大半从树心往外指，小团之间才不会各亮各的。
  const pos = tree.getAttribute('position'),
    nor = tree.getAttribute('normal') as THREE.BufferAttribute,
    leaf = tree.getAttribute('leaf'),
    v = new THREE.Vector3(),
    n = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++)
    if (leaf.getX(i) > 0.5) {
      v.fromBufferAttribute(pos, i)
        .sub(new THREE.Vector3(0, 4, 0))
        .normalize()
      n.fromBufferAttribute(nor, i).multiplyScalar(0.55).add(v).normalize()
      nor.setXYZ(i, n.x, n.y, n.z)
    }
  return [
    strip(bush, Array(400 * 4).fill(0), leafy(NEAR)),
    strip(tree, Array(260 * 4).fill(0), leafy(LOOP)),
  ] as const
}
/** 灌木和行道树种在哪。 */
function planGreens(r: Rng) {
  const bushes: number[] = [],
    trees: number[] = [],
    off = r() * 9
  for (const side of [-1, 1]) {
    for (let s = 0; s < NEAR; s += 1.5 + r() * 1.1)
      if (r() < 0.86) bushes.push(side, 2.95 + r() * 1.25, s, 0.75 + r() * 0.45) // 离护栏和隔音屏远一点，枝叶不穿过去
    for (let s = 4 + off; s < LOOP - 4; s += 11 + r() * 9)
      trees.push(side, 12 + r() * 0.9, s, 0.85 + r() * 0.4)
    for (let s = 14; s < LOOP - 4; s += 30) if (r() < 0.6) trees.push(side, 4.7, s, 0.56 + r() * 0.16)
  }
  return { bushes, trees }
}
const PANE = 3.75,
  BLOCK = 75,
  PANES = 300
/** 哪里立隔音屏：每 75 米掷一次，立着箭头牌的弯道外侧、匝道和收费站附近不立。 */
function planScreens(sim: Sim, at: Float32Array) {
  const from = Math.max(Math.floor(sim.s / PANE) - 4, Math.ceil((sim.dayStart + 270) / PANE)),
    to = Math.min(from + 134, Math.floor((sim.dayStart + sim.dayLength - 20) / PANE)),
    up = (side: number, i: number) => {
      if (i < from || i >= to) return false
      const s = i * PANE,
        block = Math.floor(s / BLOCK)
      if (makeRng(sim.seed * 7 + block * 131 + (side > 0 ? 57 : 0))() > 0.3) return false
      return !sim.turns.some((t) => t.k * side < 0 && s > t.s - 120 && s < t.s + t.len + 8)
    }
  let n = 0
  for (const side of [-1, 1])
    for (let i = from; i < to && n < PANES; i++)
      if (up(side, i))
        at.set([side, 2.02, (i * PANE) % 6300, up(side, i - 1) && up(side, i + 1) ? 1 : 0], n++ * 4)
  return n
}
/** 隔音屏：下半截吸音板，上半截透明板，一段有一段没有，贴着护栏外沿掠过去。 */
function screens() {
  const W = PANE
  const m = strip(
    new THREE.BoxGeometry(0.1, 3.4, W).translate(0, 1.7, 0),
    [...Array(PANES * 4)].fill(0),
    new THREE.ShaderMaterial({
      transparent: true,
      defines: { SPAN: LOOP.toFixed(1) },
      uniforms,
      vertexShader: `
        ${BEND} ${ZONE} ${RAMP} ${PLACE} varying vec3 vL,vV,vN;
        varying float vD,vS;
        void main(){
          float z=spot();
          vec3 w=position+stand(z);
          vL=vec3(position.z+${(W / 2).toFixed(3)},position.y,at.w);
          vS=uS-w.z;
          vN=normal;
          vV=cameraPosition-w;
          vec4 m=viewMatrix*vec4(w,1.);
          vD=-m.z;
          gl_Position=projectionMatrix*bent(m);
          if(gone(z)) gl_Position=vec4(2.,2.,2.,1.);
        }
      `,
      fragmentShader: `
        uniform float uFlash;
        uniform vec3 fogC;
        varying vec3 vL,vV,vN;
        varying float vD,vS;
        ${FACING} ${SKY} ${DAY} void main(){
          float fw=fwidth(vL.y)+.004, post=1.-smoothstep(.07,.07+fwidth(vL.x)+.004,min(vL.x,${W.toFixed(2)}-vL.x)), rail=1.-smoothstep(.05,.05+fw,min(abs(vL.y-1.5),3.4-vL.y)), solid=max(max(post,rail),max(step(vL.y,1.5),step(.5,abs(vN.y))));
          float dz=mod(vS+15.,30.)-15., lamp=1.5*exp(-dz*dz*.010)*(.5+.5*vL.y/3.4)*uDay.y, rib=.72+.28*smoothstep(-.5,.5,sin(vL.y*42.)*(1.-smoothstep(.03,.12,fw)));
          vec3 a=mix(vec3(.10,.115,.125)*rib,vec3(.13,.14,.15),max(post,rail));
          a=mix(a,vec3(.30,.335,.40),uSky.z*max(step(.5,vN.y),smoothstep(3.3,3.4,vL.y)));
          vec3 col=a*(daylit(vN)*1.5+vec3(.18,.22,.33)+vec3(1.,.60,.29)*lamp+uFlash);
          float f=pow(1.-facing(vN,vV),4.);
          vec3 pane=vec3(.030,.060,.066)+vec3(1.,.62,.31)*(.03+f*.5)*exp(-dz*dz*.03)*smoothstep(1.5,3.4,vL.y)*uDay.y+mix(uHor,uZen,.4)*uDay.x*(.12+.5*f);
          col=mix(pane,col,solid);
          col=mix(col,haze(fogC,1.4),1.-exp(-clearer(vD)*.0034));
          gl_FragColor=vec4(mix(col,fogC,murk(vD)),mix(.34+f*.3,1.,solid));
        }
      `,
    }),
  )
  m.renderOrder = 1
  return m
}
/** 把新排好的位置写进已有的实例里，不重建网格。 */
function refill(g: THREE.BufferGeometry, name: string, list: number[]) {
  const a = g.getAttribute(name) as THREE.InstancedBufferAttribute,
    n = Math.min(a.count, list.length / 4)
  ;(a.array as Float32Array).set(list.slice(0, n * 4))
  a.needsUpdate = true
  ;(g as THREE.InstancedBufferGeometry).instanceCount = n
}
export function City() {
  const w = useMemo(() => {
    const root = new THREE.Group(),
      b = buildings(),
      near = new THREE.Group()
    const panes = screens(),
      where = panes.geometry.getAttribute('at') as THREE.InstancedBufferAttribute
    const [bush, tree] = greens(makeRng(23))
    near.add(bush, tree, panes)
    root.add(b.mesh, near)
    return { root, near, city: b.city, houses: b.geo, bush, tree, panes, where, last: '', seed: NaN }
  }, [])
  useFrame(() => {
    const { x: edge, y: from, z: to } = U.zone.value
    const s = live.sim,
      key = `${s.seed}/${s.day}/${Math.floor(s.s / PANE)}/${s.turns.length}`
    w.city.value = s.s % CITY
    if (w.seed !== s.seed) {
      w.seed = s.seed
      const c = planCity(makeRng(s.seed * 13 + 77)),
        p = planGreens(makeRng(s.seed * 17 + 23))
      refill(w.houses, 'at', c.at)
      refill(w.houses, 'dim', c.dim)
      refill(w.bush.geometry, 'at', p.bushes)
      refill(w.tree.geometry, 'at', p.trees)
    }
    if (key !== w.last) {
      w.last = key
      ;(w.panes.geometry as THREE.InstancedBufferGeometry).instanceCount = planScreens(
        s,
        w.where.array as Float32Array,
      )
      w.where.needsUpdate = true
    }
    w.root.visible = from !== 1 || (to !== 1 && edge > -CITY)
    w.near.visible = from === 0 || (to === 0 && edge > -LOOP)
  })
  return <primitive object={w.root} />
}
