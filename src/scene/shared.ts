import * as THREE from 'three'
import { CFG } from '../game/config'
import { THEMES } from '../game/themes'
import { live } from '../session'
import { LOOKS } from './looks'

/** 所有材质共用的弯道：玩法里的弯道表在镜头空间里积分成横向偏移。前三项是（起点、长度、曲率），最后一项 x 是起伏。 */
export const U = {
  bend: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 1, 0, 0)) },
  zone: { value: new THREE.Vector3(1e5, 0, 0) },
  tun: { value: new THREE.Vector2(1e5, -1) },
  tunnel: { value: 0 },
  /** 速度感 0–1，150 km/h 以下几乎为零，冲刺再往上加。 */ rush: { value: 0 },
  /** 车损：左、右、总。 */ hurt: { value: new THREE.Vector3() },
  /** 天际线浓淡，进山就没有。 */ far: { value: 1 },
  heading: { value: 0 },
  time: { value: 0 },
  /** 里程，每 6300 归零，给要整除的重复用。 */ s: { value: 0 },
  /** 不归零的里程；和 salt 一起决定这一把的楼、树、山长什么样。 */ odo: { value: 0 },
  salt: { value: 0 },
  /** 冷色灯光的比重，大桥上是 1。 */ cool: { value: 0 },
  flash: { value: 0 },
  /** 闪电劈在哪：方位、长相；长相小于 0 是没有。 */ bolt: { value: new THREE.Vector2(0, -1) },
  fog: { value: new THREE.Color('#0a101c') },
  /** 沙暴：x 是离车尾多近，y 是被吞了多深，都是 0–1。 */ sand: { value: new THREE.Vector2() },
  ramp: { value: 1e4 },
  /** 天气：雨量、路面湿、积雪、雾浓，都是 0–1。 */ sky: { value: new THREE.Vector4(0.35, 0.55, 0, 0) },
  /** 天晴的程度，星星和月亮看它。 */ clear: { value: 0 },
  /** 天光：x 天亮了多少，y 路灯开着多少，z 白天多亮，都是 0–1。 */ day: {
    value: new THREE.Vector3(0, 1, 0),
  },
  /** 太阳朝哪：D 是相对车头的，L 是相对天空的。 */ sunD: { value: new THREE.Vector3(0, -1, 0) },
  sunL: { value: new THREE.Vector3(0, -1, 0) },
  /** 直射光、天光、天顶、地平线的颜色。 */ sunC: { value: new THREE.Vector3() },
  amb: { value: new THREE.Vector3() },
  zen: { value: new THREE.Vector3() },
  hor: { value: new THREE.Vector3() },
}
/** 用 DAY 的着色器都要带上这一组。 */
export const DAYLIGHT = {
  uDay: U.day,
  uSunD: U.sunD,
  uSunC: U.sunC,
  uAmb: U.amb,
  uZen: U.zen,
  uHor: U.hor,
}
/** daylit：朝 n 的面白天接到多少光，夜里是零。haze：远处的薄雾色，夜里要提亮一点。 */
export const DAY = `
  uniform vec3 uDay,uSunD,uSunC,uAmb,uZen,uHor;
  vec3 daylit(vec3 n){
    return uSunC*max(dot(n,uSunD),0.)+uAmb*(.68+.32*n.y);
  }
  vec3 haze(vec3 fog,float k){
    return fog*mix(k,1.,uDay.x);
  }
  float clearer(float d){
    return d*mix(1.,.6,uDay.x);
  }
`
/** 匝道在世界 z 处的加宽量，uRamp 是收窄起点；路面、护栏、路灯共用，和玩法里的 rampWidth 一致。 */
export const RAMP = `
  uniform float uRamp;
  float rampW(float z){
    return ${CFG.ramp.width.toFixed(2)}*smoothstep(uRamp-${CFG.ramp.taper.toFixed(1)},uRamp,z);
  }
`
/** 场景按位置换：uZone 是（交界处的 z、这边的主题、那边的主题），主题 0 城市、1 盘山、2 大桥；uTun 是隧道（中心 z、半长）。每个物体、每个像素各看各的位置，所以路过时是慢慢开进去的。 */
export const ZONE = `
  uniform vec3 uZone;
  uniform vec2 uTun;
  float themeAt(float z){
    return z>uZone.x?uZone.y:uZone.z;
  }
  float mtAt(float z){
    return step(abs(themeAt(z)-${LOOKS.mountain.id}.),.5);
  }
  float brAt(float z){
    return step(abs(themeAt(z)-${LOOKS.bridge.id}.),.5);
  }
  float tunAt(float z){
    return step(abs(z-uTun.x),uTun.y);
  }
`
const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** 雾色、天际线这些整屏的东西按路程过渡：露天的提前三百米开始换，有隧道的在洞里换完。 */
export function passage() {
  const { s, zone } = live.sim,
    { at, half } = zone
  return {
    mix: half > 0 ? ramp(-half * 0.8, half * 0.8, s - at) : ramp(-320, 120, s - at),
    roof: half > 0 ? ramp(-16, 30, half - Math.abs(s - at)) : 0,
  }
}
/** 山体盖住整条隧道，所以交界画在隧道靠平地的那一头。 */
export function syncZone() {
  const s = live.sim,
    { at, from, to, half } = s.zone,
    edge = at - (THEMES[to].tunnel ? half : THEMES[from].tunnel ? -half : 0)
  U.zone.value.set(Math.min(1e5, s.s - edge), LOOKS[from].id, LOOKS[to].id)
  U.tun.value.set(Math.min(1e5, s.s - at), half > 0 && s.s - at < 1e4 ? half : -1)
}
/** 片元里安全的朝向系数：插值会让法线变零、点积越过 1，直接 pow 在真显卡上会出 NaN。 */
export const FACING =
  'float facing(vec3 a,vec3 b){ return clamp(abs(dot(a,b))/max(length(a)*length(b),1e-5),0.,1.); } '
/** 天气雾：murk 是 d 米外被雾吃掉多少。所有东西最后都过一遍，远处才会一起隐进雾里。 */
export const SKY = `
  uniform vec4 uSky;
  float murk(float d){
    return 1.-exp(-pow(max(d,0.)*.0155*uSky.w,1.6));
  }
`
/** 看得见的尽头：远处的楼和山从地平线慢慢长出来，不会整片冒出来。a 开始矮，b 到零。 */
export const RISE = `
  float rise(float z,float a,float b){
    return 1.-smoothstep(a,b,-z);
  }
`
/** 给自带材质加上天气：雾里变淡（灯能透出来一些），cap 的朝上面会落雪。 */
function weathered(m: THREE.Material, sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.uniforms.uSky = U.sky
  sh.uniforms.uFogC = U.fog
  sh.uniforms.uDay = U.day
  sh.vertexShader = 'varying float vMurk;\n' + sh.vertexShader
  sh.fragmentShader =
    `varying float vMurk; uniform vec3 uFogC,uDay; ${SKY}\n` +
    sh.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>' +
          (m.userData.cap
            ? '\nfloat snowy=uSky.z*smoothstep(.5,.85,dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.46,.53),snowy*.9); metalnessFactor*=1.-snowy; roughnessFactor=mix(roughnessFactor,.9,snowy);'
            : ''),
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,uFogC,max(murk(vMurk)*${m.userData.shine ? '.8' : '1.'},max(uDay.x*(1.-exp(-vMurk*.0012)),smoothstep(480.,760.,vMurk))));`,
      )
}
const kind = (m: THREE.Material) => (m.userData.cap ? 'cap' : '') + (m.userData.shine ? 'shine' : '')
/** 下雪时朝上的面会落白。 */
export function capped<T extends THREE.Material>(m: T): T {
  m.userData.cap = true
  return m
}
export const BEND =
  'uniform vec4 uBend[4]; vec4 bent(vec4 m){ float d=max(-m.z,0.); for(int i=0;i<3;i++){ vec4 c=uBend[i]; float t=clamp(d-c.x,0.,c.y); m.x+=c.z*t*(d-c.x-t*.5); } m.y+=uBend[3].x*d*d; return m; }'
export function bend<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBend = U.bend
    sh.vertexShader =
      BEND +
      '\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvMurk=-mvPosition.z; mvPosition=bent(mvPosition); gl_Position=projectionMatrix*mvPosition;',
      )
    weathered(m, sh)
  }
  m.customProgramCacheKey = () => 'bend' + kind(m)
  return m
}
/** 右侧路边的东西：遇到匝道就往外让。place 决定立在哪：open 隧道外，warm 隧道外的陆地，cool 大桥上。 */
const PLACE = {
  all: '1.',
  open: '1.-tunAt(oz)',
  warm: '(1.-tunAt(oz))*(1.-brAt(oz))',
  cool: '(1.-tunAt(oz))*brAt(oz)',
}
export function roadside<T extends THREE.Material>(m: T, place: keyof typeof PLACE = 'all'): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBend = U.bend
    sh.uniforms.uRamp = U.ramp
    sh.uniforms.uZone = U.zone
    sh.uniforms.uTun = U.tun
    sh.vertexShader =
      BEND +
      '\n' +
      ZONE +
      RAMP +
      '\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvec4 wp=modelMatrix*instanceMatrix*vec4(transformed,1.); mvPosition.xyz+=mat3(viewMatrix)*vec3(wp.x>0.?rampW(wp.z):0.,0.,0.); vMurk=-mvPosition.z; mvPosition=bent(mvPosition); gl_Position=projectionMatrix*mvPosition; float oz=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).z; if(' +
          PLACE[place] +
          '<.5) gl_Position=vec4(2.,2.,2.,1.);',
      )
    weathered(m, sh)
  }
  m.customProgramCacheKey = () => 'roadside' + place + kind(m)
  return m
}
export const glow = (c: string, k: number) => {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false })
  m.userData.shine = true
  return bend(m)
}
export const toZ = (s: number) => -(s - live.sim.s)
export const NOISE = `
  float h21(vec2 p){
    p=fract(p*vec2(123.34,456.21));
    p+=dot(p,p+45.32);
    return fract(p.x*p.y);
  }
  float vn(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);
  }
  float fbm(vec2 p){
    float a=.5,s=0.;
    for(int i=0;i<3;i++){
      s+=a*vn(p);
      p=p*2.03+17.;
      a*=.5;
    }
    return s;
  }
`
/** 前方 d 米处，路面横向偏了多少；和 bent() 同一条公式。 */
export const veer = (d: number) => {
  let x = 0
  for (let i = 0; i < 3; i++) {
    const c = U.bend.value[i]!,
      t = Math.min(Math.max(d - c.x, 0), c.y)
    x += c.z * t * (d - c.x - t * 0.5)
  }
  return x
}
export const calm =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
