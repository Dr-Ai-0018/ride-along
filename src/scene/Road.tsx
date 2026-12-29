import { useFrame, useLoader } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import colorUrl from '../assets/asphalt-color.jpg?url'
import normalUrl from '../assets/asphalt-normal.jpg?url'
import { CFG, ROAD_HALF } from '../game/config'
import { SIZE } from '../game/types'
import { live } from '../session'
import { rig } from './Player'
import { DAY, DAYLIGHT, RAMP, BEND, NOISE, SKY, U, ZONE, toZ } from './shared'

const LIGHTS = 20
export const LAMP = { gap: 30, x: ROAD_HALF + 2.2, h: 8 }
const FRAG = `
  #define POLE ${(LAMP.x + 1.6).toFixed(2)}
  uniform sampler2D map,nmap;
  uniform float uS,time,uRush,uFlash,uBoost,uX,uBrake;
  uniform vec4 uL[${LIGHTS}];
  uniform vec3 uC[${LIGHTS}],fogC,uFlame;
  varying vec3 vP;
  ${NOISE} ${RAMP} ${ZONE} ${SKY} ${DAY}
  void main(){
    float x=vP.x, z=vP.z, s=uS-z, H=${ROAD_HALF.toFixed(2)};
    vec3 toEye=cameraPosition-vP;
    float dist=length(toEye), B=brAt(z), T=tunAt(z);
    vec3 V=toEye/dist;
    float rw=x>0.?rampW(z):0., fwX=fwidth(x);
    if(mtAt(z)+T>.5&&abs(x)-rw>H+2.1) discard;
    float e=abs(x)-rw-H, paved=1.-smoothstep(1.35,1.5,e), wet=uSky.y, open=1.-T;
    /* 城里护栏外：绿化带、路缘石、辅路、人行道 */
    float town=(1.-B)*open*(1.-mtAt(z))*(1.-paved), side=town*step(5.4,e)*step(e,11.4), walk=town*step(11.6,e), kerb=town*max(step(5.2,e)*step(e,5.4),step(11.4,e)*step(e,11.6));
    float hard=max(paved,side);
    vec2 w=vec2(x,s), uv=w/4.5;
    vec3 a=mix(texture2D(map,uv).rgb,texture2D(map,uv*.37+.3).rgb,.4);
    if(uRush>.05){
      vec3 g=vec3(0.);
      for(int i=1;i<5;i++) g+=texture2D(map,uv+vec2(0.,float(i)*uRush*.16)).rgb;
      a=mix(a,g*.25,uRush*.8);
    }
    vec3 nm=texture2D(nmap,uv).xyz*2.-1.;
    float lane=mod(x+H,${CFG.laneW});
    float rq=(abs(lane-${(CFG.laneW / 2).toFixed(2)})-.85)/.35, rut=exp(-rq*rq);
    float puddle=smoothstep(.44,.58,fbm(w*vec2(.17,.06)+4.)+rut*.09+(wet-.55)*.16)*hard*(1.-T*.9)*smoothstep(.05,.4,wet);
    float ice=uSky.z*open;
    float sn=ice*mix(1.,smoothstep(.34,.80,fbm(w*vec2(.6,.14))*.6+(1.-rut)*.42+smoothstep(H-1.,H,abs(x))*.4+side*.3),hard)*(1.-B*(1.-paved));
    puddle*=1.-sn;
    vec2 bump=nm.xy*mix(.10,.012,puddle);
    bump=mix(bump,nm.xy*.22,sn);
    /* 雨点砸在水面上的圈 */
    if(uSky.x>.02&&dist<26.){
      vec2 g=w*2.2, c=floor(g);
      float ph=time*1.7+h21(c)*7., t=fract(ph), hh=h21(c+floor(ph)*3.1);
      vec2 o=fract(g)-.5-(hh-.5)*.4;
      float r=length(o), q=r-t*.42;
      bump+=o/max(r,.02)*sin(q*42.)*exp(-abs(q)*22.)*(1.-t)*step(hh,uSky.x)*.12*max(puddle,.2)*hard*open*(1.-dist/26.);
    }
    float water=(1.-paved)*B;
    if(water>.5){
      bump=(vec2(vn(w*.5+time*.7),vn(w*.6-time*.6+9.))-.5)*.16;
    }
    a*=mix(mix(vec3(.96,.98,1.02),vec3(.60,.66,.76),smoothstep(0.,.5,wet)),vec3(.32,.36,.44),max(puddle,rut*.4*wet));
    a=mix(mix(vec3(.012,.015,.018)*(.6+fbm(w*.6)),vec3(.004,.007,.012),B),a,hard);
    if(town>.5){
      vec2 tile=abs(fract(w*vec2(1.6,.8))-.5);
      float gap=1.-smoothstep(.46,.49,max(tile.x,tile.y))*exp(-dist*.02);
      a=mix(a,vec3(.075,.078,.084)*(.75+.5*vn(w*1.3))*mix(.55,1.,gap),walk);
      a=mix(a,vec3(.17,.17,.165),kerb);
      a=mix(a,vec3(.013,.026,.016)*(.5+1.2*fbm(w*vec2(2.6,1.7))),step(1.5,e)*step(e,5.2));
      float dash=(1.-smoothstep(.06,.09+fwX,abs(e-8.4)))*step(fract(s/9.),.4);
      a=mix(a,vec3(.5,.53,.56),dash*side*.7);
    }
    /* 桥面伸缩缝，车轮压过去会跳一下 */
    a*=1.-.85*B*paved*(1.-smoothstep(.05,.11,abs(mod(s,30.)-15.)))*(1.-smoothstep(40.,110.,dist));
    float wear=.5+.5*smoothstep(.28,.55,vn(w*vec2(5.,2.))*.6+a.g*1.6), aa=fwX+.012, edge=abs(abs(x)-H+.12), mark=1.-smoothstep(.09,.09+aa,edge);
    float dl=abs(mod(x+H+${(CFG.laneW / 2).toFixed(2)},${CFG.laneW})-${(CFG.laneW / 2).toFixed(2)});
    mark*=mix(1.,step(fract(s/6.),.5),step(1.2,rw));
    mark=max(mark,1.-smoothstep(.09,.09+aa,abs(x-H-rw+.12)+(rw>.05?0.:9.)));
    mark=max(mark,(1.-smoothstep(.075,.075+aa,dl))*step(abs(x),H-1.)*step(fract(s/14.),.42)*min(1.,.16/aa+.25));
    a=mix(a,vec3(.72,.76,.82)*mix(1.,.72,uDay.z)*wear,mark*paved*mix(1.,.6,puddle));
    a=mix(a,vec3(.25,.28,.335)*(.78+.4*vn(w*vec2(3.1,2.3))),sn*(1.-mark*paved*.45));
    vec3 lampC=mix(vec3(1.,.58,.26),vec3(.62,.80,1.),B), L=(vec3(.035,.045,.075)+uFlash*vec3(.5,.55,.8))*(1.-T)+T*vec3(1.,.88,.68)*(.34+.16*cos((fract(s/10.)-.36)*6.283));
    lampC*=uDay.y;
    if(uDay.x>.001&&T<.5){
      /* 白天：太阳和天光；灯杆的影子顺着太阳反方向拉长 */
      float shade=1., up=max(uSunD.y,.05);
      vec2 sd=uSunD.xz/max(length(uSunD.xz),1e-3);
      if(dist<150.){
        /* 太阳正对着路时灯影叠成一条，淡出去 */
        float slant=smoothstep(.03,.14,abs(sd.x)), sx=sd.x<0.?min(sd.x,-.03):max(sd.x,.03), reach=8./up*sqrt(max(1.-up*up,0.));
        for(int i=0;i<2;i++){
          float side_=i==0?-1.:1., X=side_*POLE, t=(X-x)/sx;
          if(i==1) t=(X+rampW(z+t*sd.y)-x)/sx;
          if(t>0.&&t<reach&&tunAt(z+t*sd.y)<.5){
            float off=abs(mod(s-t*sd.y+15.,30.)-15.)*abs(sd.x), soft=.07+t*.012;
            shade*=1.-.62*slant*(1.-smoothstep(soft*.6,soft*1.6+fwX,off))*(1.-t/reach);
          }
        }
      }
      a*=mix(1.,3.4,uDay.z*(1.-hard)*(1.-B));
      L+=open*(uSunC*(max(uSunD.y,0.)+.05)*shade*.52+uAmb*.62*mix(.75,1.,shade));
    }
    float dz=mod(s+15.,30.)-15.;
    for(int i=0;i<2;i++){
      float dx=x-(i==0?-1.:1.)*${LAMP.x.toFixed(1)};
      L+=(1.-T)*lampC*820./pow(dx*dx+dz*dz*1.2+62.,1.62);
    }
    float dx=x-uX, d=-z-2.;
    float b=0.;
    for(int i=0;i<2;i++){
      float o=dx-(i==0?-.65:.65)*(1.+max(d,0.)*.02);
      o/=.6+max(d,0.)*.10;
      b+=exp(-o*o);
    }
    L+=vec3(.85,.92,1.)*b*2.6*max(uDay.y,max(T,.12))*smoothstep(-.2,3.,d)*exp(-max(d,0.)*.035);
    /* 车尾：尾灯在身后铺一小片红，刹车更亮；喷火只照亮排气口后面一截 */
    float back=max(z-2.05,0.), tail=smoothstep(-.1,.9,back);
    if(back>0.&&back<14.){
      float l=abs(dx)-.6;
      L+=vec3(1.,.055,.03)*(1.3+2.1*uBrake)*exp(-l*l/(.25+back*.55))*exp(-back*mix(.62,.42,uBrake))*tail;
      L+=uFlame*uBoost*(4.2+.9*sin(time*61.))*exp(-dx*dx/(.45+back*.7))*exp(-back*.75)*tail;
    }
    if(town>.5){ /* 临街门厅透出来的光 */
      float sc=floor(s/8.), lit=step(.42,h21(vec2(sc,x>0.?3.:7.)))*(.6+.4*smoothstep(0.,1.5,abs(abs(fract(s/8.)-.5)*8.-4.)));
      L+=mix(vec3(1.,.66,.34),vec3(.75,.88,1.),step(.7,h21(vec2(sc,1.7))))*lit*1.5*mix(1.,.12,uDay.z)*exp(-max(17.-e,0.)*.30)*step(e,17.5);
    }
    vec3 col=a*L*(.8+.5*nm.x)*2.1;
    /* 湿路面倒影：把视线镜面反射，直接算它离每盏灯多近，省掉一整遍场景渲染。 */
    vec3 N=normalize(vec3(bump.x,1.,bump.y)), R=reflect(-V,N);
    float ro=mix(1.,.28,max(puddle,water)), F=(.10+.9*pow(1.-clamp(V.y,0.,1.),4.))*mix(1.,mix(.16,1.,smoothstep(0.,.5,wet)),1.-max(water,T))*(1.-sn*.93);
    vec3 ref=mix(fogC*1.3,lampC*.10,exp(-abs(R.y)*9.))*.9;
    if(uDay.x>.001&&T<.5){
      /* 朝着太阳开，路面和海面会反出一道亮光 */
      float sp=max(dot(R,uSunD),0.), wide=max(puddle,water);
      ref=mix(ref,mix(uHor,uZen,1.-exp(-max(R.y,0.)*3.4))*.9,uDay.x*open);
      ref+=open*uSunC*(mix(.22,.10,wide)*pow(sp,mix(26.,60.,wide))+mix(.25,2.6,wide)*pow(sp,mix(120.,700.,wide)));
    }
    if(R.y>.004){
      float t=7.4/R.y, hz=z+R.z*t, q=abs(x+R.x*t)-4.3;
      ref=mix(ref,vec3(.05,.045,.035)+vec3(1.,.84,.58)*2.4*exp(-q*q/(.35+t*.05*ro))*(.45+.55*step(fract((uS-hz)/10.),.72)),max(T,tunAt(hz)));
    }
    float open_=1.;
    if(z>2.&&R.z<-.01){ /* 车身挡在前面，远处的灯照不到它身后这一块 */
      vec2 q=(vP+R*((2.-z)/R.z)).xy;
      open_=1.-smoothstep(1.12,.82,abs(q.x-uX))*smoothstep(1.35,.95,q.y)*.92;
      ref*=open_;
    }
    if(R.z<-.01){
      if(uDay.y>.01) for(int k=0;k<5;k++){
        float lz=uS-(floor((uS-z)/30.)+1.+float(k))*30.;
        float t=(lz-z)/R.z;
        if(t>0.) if(tunAt(lz)<.5) for(int i=0;i<2;i++){
          vec2 q=(vP+R*t).xy-vec2((i==0?-1.:1.)*${(LAMP.x - 1.9).toFixed(1)},${LAMP.h.toFixed(1)});
          ref+=open_*lampC*2.5*exp(-q.x*q.x/(.12+t*.014*ro)-q.y*q.y/(3.+t*t*.05*(.45+ro)))/(1.+t*.02); /* 竖着拉长，横着收窄 */
        }
      }
      for(int i=0;i<${LIGHTS};i++){
        vec4 l=uL[i];
        if(l.w<=0.) continue;
        float t=(l.z-z)/R.z;
        if(t<=0.||t>150.) continue;
        vec2 q=(vP+R*t).xy-l.xy;
        ref+=(l.z>1.5?1.:open_)*uC[i]*l.w*exp(-q.x*q.x/(.07+t*.013*ro)-q.y*q.y/(.55+t*.16+t*t*.012*ro))/(1.+t*.03)*.5;
      }
    }
    col+=ref*F*mix(.42,1.,max(puddle,water))*mix(.12,1.,max(hard,B));
    vec3 airC=(fogC+uFlash*.12)*(1.-.8*T*uDay.x);
    col=mix(col,airC,1.-exp(-pow(clearer(dist)*.0052,2.)));
    col=mix(col,airC,murk(dist));
    gl_FragColor=vec4(col,1.);
  }
`

export function Road() {
  const [map, nmap] = useLoader(THREE.TextureLoader, [colorUrl, normalUrl]) as [THREE.Texture, THREE.Texture]
  const mat = useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace
    for (const t of [map, nmap]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 8
      t.needsUpdate = true
    }
    return new THREE.ShaderMaterial({
      uniforms: {
        map: { value: map },
        nmap: { value: nmap },
        uBend: U.bend,
        uS: U.s,
        uRush: U.rush,
        time: U.time,
        uZone: U.zone,
        uTun: U.tun,
        uFlash: U.flash,
        fogC: U.fog,
        uSky: U.sky,
        ...DAYLIGHT,
        uRamp: U.ramp,
        uBoost: { value: 0 },
        uBrake: { value: 0 },
        uX: { value: 0 },
        uFlame: { value: new THREE.Color() },
        uL: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4()) },
        uC: { value: Array.from({ length: LIGHTS }, () => new THREE.Color()) },
      },
      vertexShader: `
        ${BEND} varying vec3 vP;
        void main(){
          vec4 w=modelMatrix*vec4(position,1.);
          vP=w.xyz;
          gl_Position=projectionMatrix*bent(viewMatrix*w);
        }
      `,
      fragmentShader: FRAG,
    })
  }, [map, nmap])
  const geo = useMemo(
    () => new THREE.PlaneGeometry(420, 560, 60, 110).rotateX(-Math.PI / 2).translate(0, 0, -250),
    [],
  )
  useFrame(() => {
    const s = live.sim,
      u = mat.uniforms,
      L = u.uL!.value as THREE.Vector4[],
      C = u.uC!.value as THREE.Color[]
    let n = 0
    u.uX!.value = s.x
    u.uBoost!.value +=
      (Math.max(s.boosting ? 1 : 0, s.vehicle === 'electric' ? rig.fire : 0) - u.uBoost!.value) * 0.15
    ;(u.uFlame!.value as THREE.Color).set(live.flame)
    // 自己的尾灯和喷火也倒映在湿路上，跟着车尾甩。
    u.uBrake!.value = rig.brake
    for (const k of [-1, 1]) {
      const sin = Math.sin(rig.yaw),
        cos = Math.cos(rig.yaw)
      L[n]!.set(s.x + sin * 2.15 + cos * k * 0.6, 0.76, cos * 2.15 - sin * k * 0.6, 1.5 + rig.brake * 3.2)
      C[n++]!.setRGB(1, 0.05, 0.025)
    }
    if (rig.fire > 0.05) {
      L[n]!.set(s.x + Math.sin(rig.yaw) * 2.3, 0.46, 2.3, 4 * rig.fire)
      C[n++]!.set(live.flame)
    }
    for (const c of s.cans)
      if (n < 6) {
        L[n]!.set(c.x, 1.2, toZ(c.s), 5)
        C[n++]!.set(c.from.color)
      }
    for (const o of [...s.vehicles].sort((a, b) => a.s - b.s)) {
      if (o.s < s.s - 2 || n > LIGHTS - 2) continue
      const z = toZ(o.s) + SIZE[o.kind].l
      for (const k of [-1, 1]) {
        L[n]!.set(o.x + k * (SIZE[o.kind].w - 0.25), 0.8, z, 2.6)
        if (o.rival) C[n++]!.set(o.rival.color)
        else if (o.gold) {
          L[n]!.setW(5)
          C[n++]!.setRGB(1, 0.62, 0.1)
        } else C[n++]!.setRGB(1, 0.06, 0.03)
      }
    }
    for (; n < LIGHTS; n++) L[n]!.w = 0
  })
  return <mesh geometry={geo} material={mat} frustumCulled={false} />
}
