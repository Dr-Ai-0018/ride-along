import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { CFG } from '../game/config'
import { makeRng } from '../game/rng'
import { DAY, DAYLIGHT, BEND, NOISE, U, ZONE } from './shared'

/** 进出盘山路的隧道：一整座山从中间掏空，洞口、内壁、山脊是同一个网格，跟着弯道一起弯。 */
const W = 9.1,
  WALL = 4.6,
  RISE = 3.4
export function Tunnel() {
  const mesh = useMemo(() => {
    const r = makeRng(8),
      hill = new THREE.Shape(),
      hole = new THREE.Path()
    hill.moveTo(-88, -6)
    hill.lineTo(88, -6)
    for (let i = 0; i <= 22; i++) {
      const x = 88 - i * 8,
        k = Math.cos((x / 88) * 1.45)
      hill.lineTo(x, 9 + 34 * k ** 0.8 + (r() - 0.5) * 7)
    }
    hole.moveTo(-W, -1)
    hole.lineTo(-W, WALL)
    hole.absellipse(0, WALL, W, RISE, Math.PI, 0, true, 0)
    hole.lineTo(W, -1)
    hill.holes.push(hole)
    const half = CFG.scene.half,
      geo = new THREE.ExtrudeGeometry(hill, {
        depth: half * 2,
        steps: 26,
        bevelEnabled: false,
        curveSegments: 20,
      }).translate(0, 0, -half)
    const m = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uBend: U.bend,
          uS: U.s,
          uZone: U.zone,
          uTun: U.tun,
          fogC: U.fog,
          uFlash: U.flash,
          ...DAYLIGHT,
        },
        vertexShader: `
          ${BEND} varying vec3 vP,vN;
          varying float vZ,vD;
          void main(){
            vP=position;
            vN=normal;
            vec4 w=modelMatrix*vec4(position,1.);
            vZ=w.z;
            vec4 m=viewMatrix*w;
            vD=length(m.xyz);
            gl_Position=projectionMatrix*bent(m);
          }
        `,
        fragmentShader: `
          uniform float uS,uFlash;
          uniform vec3 fogC;
          varying vec3 vP,vN;
          varying float vZ,vD;
          ${NOISE} ${ZONE} ${DAY}
          void main(){
            float s=uS-vZ, ax=abs(vP.x), y=vP.y, arch=y>${WALL}?length(vec2(ax/${W},(y-${WALL})/${RISE})):ax/${W};
            vec3 col;
            /* 白天洞里的远处仍是暗的，亮的只有洞口外 */
            float fog=.0046, inner=0.;
            if(abs(vN.z)<.5&&arch<1.03){
              float on=step(fract(s/10.),.72), high=step(4.8,y), strip=high*(1.-smoothstep(.16,.26,abs(ax-4.3)));
              vec2 q=high>.5?vec2(ax*.5,s*.25):vec2(y/.6,s/1.2), f=abs(fract(q)-.5), w=fwidth(q);
              float line=max(smoothstep(.47-w.x,.49,f.x),smoothstep(.47-w.y,.49,f.y))*clamp(1.-max(w.x,w.y)*1.6,0.,1.);
              float wash=.55+.45*cos((fract(s/10.)-.36)*6.283);
              vec3 a=mix(vec3(.30,.31,.31),vec3(.085,.09,.10),smoothstep(3.1,3.2,y));
              a*=(1.-line*.45)*(.7+.45*fbm(vec2(s*.12,y*.7)))*mix(.45,1.,smoothstep(.0,1.3,y));
              a=mix(a,vec3(.75,.36,.06),step(3.12,y)*step(y,3.42));
              col=a*vec3(1.,.90,.74)*(.55+wash*.75)*(1.+.35*smoothstep(1.,5.,y));
              col+=vec3(1.,.86,.62)*strip*on*4.2;
              vec2 g=vec2(mod(s,90.)-45.,y-2.35);
              col=mix(col,vec3(.05,1.5,.55),step(abs(g.x),.7)*step(abs(g.y),.24)*step(0.,vP.x));
              fog=.0026;
              inner=uDay.x;
            }
            else {
              float front=step(.5,abs(vN.z));
              vec2 q=front>.5?vP.xy*vec2(.16,.22):vec2(vP.x*.16,s*.12);
              float n=fbm(q),c=vn(q*vec2(5.,2.2)+n*4.);
              vec3 rock=mix(vec3(.030,.034,.042),vec3(.105,.105,.112),n*.7+c*.4);
              col=rock*(vec3(.22,.29,.45)*(.55+.6*c)+uFlash*vec3(.8,.85,1.)+daylit(vN/max(length(vN),1e-4))*1.9);
              float lit=exp(-max(arch-1.,0.)*1.5);
              col+=rock*vec3(1.,.68,.34)*lit*1.5;
              if(front>.5){
                float ring=1.-smoothstep(1.24,1.25,arch);
                vec3 conc=vec3(.20,.20,.205)*(.65+.5*fbm(vP.xy*.9))*(vec3(.2,.24,.34)+daylit(vN/max(length(vN),1e-4))+vec3(1.,.74,.42)*lit*1.1);
                col=mix(col,conc,ring*step(-.5,y));
                col+=vec3(1.,.62,.24)*(1.-smoothstep(1.02,1.035,arch))*2.6;
              }
            }
            col=mix(col,haze(fogC,1.6)*(1.-.8*inner)+vec3(.010,.014,.024)*uDay.y,1.-exp(-clearer(vD)*fog));
            gl_FragColor=vec4(col,1.);
          }
        `,
      }),
    )
    m.frustumCulled = false
    return m
  }, [])
  useFrame(() => {
    const [z, half] = [U.tun.value.x, U.tun.value.y]
    mesh.visible = half > 0 && z > -620 && z < half + 30
    mesh.position.z = z
  })
  return <primitive object={mesh} />
}
