import * as THREE from 'three'
import { makeRng } from '../game/rng'
import { BEND, U } from './shared'

const PUFFS = 22
/** 氮气喷火：从排气口接连喷出的火团叠成一条，根部发白、越往后越细越淡，自己会抖。挂在车身上。 */
export function makeFlame(nozzles: [x: number, y: number, z: number][]) {
  const r = makeRng(17),
    n = nozzles.length * PUFFS,
    p = new THREE.PlaneGeometry(1, 1),
    g = new THREE.InstancedBufferGeometry()
  g.index = p.index
  g.setAttribute('position', p.attributes.position!)
  g.setAttribute(
    'from',
    new THREE.InstancedBufferAttribute(
      new Float32Array(Array.from({ length: n }, (_, i) => nozzles[Math.floor(i / PUFFS)]!).flat()),
      3,
    ),
  )
  g.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      new Float32Array(n * 2).map((_, i) => (i % 2 ? r() : (((i / 2) % PUFFS) + r() * 0.8) / PUFFS)),
      2,
    ),
  )
  g.instanceCount = n
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uBend: U.bend, time: U.time, c: { value: new THREE.Color() }, k: { value: 0 } },
      vertexShader: `
        ${BEND} attribute vec3 from;
        attribute vec2 seed;
        uniform float time,k;
        varying vec2 q;
        varying float age;
        void main(){
          age=fract(seed.x+time*7.);
          float puff=floor(seed.x+time*7.), j=fract(sin(puff*12.99+seed.y*78.2)*43758.5), beat=.82+.18*sin(time*61.+from.x*9.);
          float len=(.95+.5*j)*k*beat, w=mix(.17,.05,age)*(.8+.4*j)*smoothstep(0.,.15,k);
          vec3 p=from+vec3((j-.5)*.07*age,(seed.y-.5)*.06*age+.05*age*age,age*len);
          vec4 m=modelViewMatrix*vec4(p,1.), e=modelViewMatrix*vec4(0.,0.,1.,0.);
          vec2 along=length(e.xy)>1e-4?normalize(e.xy):vec2(0.,1.);
          m.xyz+=e.xyz*position.y*.34*k;
          m.xy+=along*position.y*w+vec2(-along.y,along.x)*position.x*w;
          q=position.xy*2.;
          gl_Position=projectionMatrix*bent(m);
        }
      `,
      fragmentShader: `
        uniform vec3 c;
        uniform float k;
        varying vec2 q;
        varying float age;
        void main(){
          float d=max(0.,1.-dot(q,q)), hot=(1.-age)*(1.-age);
          vec3 col=mix(c*1.1,vec3(1.,.96,.90)*1.7,hot*d*.8);
          gl_FragColor=vec4(col*d*d*mix(.10,.62,hot)*smoothstep(1.,.8,age)*k,1.);
        }
      `,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  return mesh
}
