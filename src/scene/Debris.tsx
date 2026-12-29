import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameEvent } from '../game/types'
import { live, useGame } from '../session'
import { bend, calm, toZ } from './shared'

const MAX = 260
/** 碎片活在路上：s 是里程，v.z 是沿路往前的速度，所以车开过去它就留在后面。 */
interface Bit {
  s: number
  p: THREE.Vector3
  v: THREE.Vector3
  r: number
  w: number
  life: number
  size: number
  kind: 0 | 1 | 2
}
/** 碎片、火花和金币。只在事件发生时生成，落地弹一下就消失。 */
export function Debris() {
  const d = useMemo(() => {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.InstancedMesh(g, m, MAX)
      x.frustumCulled = false
      x.count = 0
      return x
    }
    const meshes = [
      inst(
        new THREE.BoxGeometry(1, 0.25, 0.7),
        bend(new THREE.MeshStandardMaterial({ color: '#3a4250', metalness: 0.7, roughness: 0.35 })),
      ),
      inst(
        new THREE.BoxGeometry(0.014, 0.014, 1),
        bend(
          new THREE.MeshBasicMaterial({
            color: new THREE.Color('#ff9a45').multiplyScalar(4),
            toneMapped: false,
          }),
        ),
      ),
      inst(
        new THREE.CylinderGeometry(0.6, 0.6, 0.12, 14),
        bend(
          new THREE.MeshStandardMaterial({
            color: '#ffc02e',
            emissive: '#ff9d0a',
            emissiveIntensity: 1.5,
            metalness: 0.9,
            roughness: 0.25,
          }),
        ),
      ),
    ]
    const root = new THREE.Group()
    root.add(...meshes)
    return {
      root,
      meshes,
      bits: [] as Bit[],
      spark: (_x: number, _z: number, _side: number, _v: number) => {},
      o: new THREE.Object3D(),
    }
  }, [])
  useEffect(() => {
    const R = (a: number, b: number) => a + Math.random() * (b - a)
    const burst = (n: number, kind: Bit['kind'], x: number, z: number, side: number, from = live.sim.v) => {
      const s = live.sim.s - z
      for (let i = 0; i < n && d.bits.length < MAX; i++)
        d.bits.push({
          kind,
          s: s + R(-0.7, 0.7),
          p: new THREE.Vector3(x + R(-0.4, 0.4), kind === 1 ? R(0.15, 0.8) : R(0.4, 1.2), 0),
          v:
            kind === 1
              ? new THREE.Vector3(side * R(1, 9), R(0.5, 5.5), from * R(0.55, 1.05))
              : new THREE.Vector3(side * R(-2, 7), R(3, 9), from * R(0.7, 1.15) + (kind === 2 ? 6 : 0)),
          r: R(0, 6),
          w: R(-14, 14),
          life: kind === 1 ? R(0.25, 0.75) : R(0.8, 1.4),
          size: kind === 1 ? R(0.6, 1.3) : kind === 2 ? R(0.28, 0.42) : R(0.12, 0.4),
        })
    }
    d.spark = (x, z, side, v) => burst(3, 1, x, z, side, v)
    const on = (e: GameEvent) => {
      const s = live.sim,
        k = calm ? 0.35 : 1
      if (e.type === 'smash') {
        const side = Math.sign(e.x - s.x) || 1,
          z = toZ(e.s) + 1
        burst(16 * k, 0, (e.x + s.x) / 2, z, side)
        burst(26 * k, 1, (e.x + s.x) / 2, z, side)
        if (e.gold) burst(46 * k, 2, e.x, z, side)
      }
      // 对手撞飞的车，远远看得见碎片。
      if (e.type === 'bash' && Math.abs(e.s - s.s) < 90) {
        burst(8 * k, 0, e.x, toZ(e.s), e.side)
        burst(14 * k, 1, e.x, toZ(e.s), e.side)
      }
      if (e.type === 'near') {
        if (e.close) burst(7 * k, 1, s.x + e.side * 0.95, 0.4, -e.side * 0.4)
        if (e.gold) burst(22 * k, 2, s.x + e.side * 2, -1, -e.side)
      }
      if (e.type === 'scrape') burst(30 * k, 1, s.x + e.side * 1, 0.5, -e.side * 0.5)
      if (e.type === 'hit') {
        // 被人从后面顶的，碎的是车尾。
        const side = -Math.sign(s.vx) || 1,
          rear = s.vehicles.some((o) => !o.fly && o.s < s.s - 3 && o.s > s.s - 6.5 && Math.abs(o.x - s.x) < 2)
        burst(18 * k, 0, s.x + (rear ? 0 : side * 0.9), rear ? 2.3 : -1.9, side)
        burst(34 * k, 1, s.x + (rear ? 0 : side * 0.95), rear ? 2.2 : -1.7, side)
      }
      // 两车钣金互相刮：火花从接触的那条缝里往两边喷。
      if (e.type === 'clash') {
        const z = toZ(e.s),
          side = Math.sign(e.x - s.x) || 1
        burst(34 * k, 1, e.x, z, -side)
        burst(34 * k, 1, e.x, z, side)
        if (e.won) burst(10 * k, 0, e.x, z, e.won * side)
      }
      if (e.type === 'sandwich')
        for (const side of [-1, 1]) {
          burst(40 * k, 1, e.x, toZ(e.s), side)
          burst(12 * k, 0, e.x, toZ(e.s), side)
        }
      if (e.type === 'tap') burst(12 * k, 1, s.x + e.side * 1.3, 1.6, -e.side * 0.6)
    }
    live.listeners.add(on)
    return () => {
      live.listeners.delete(on)
    }
  }, [d])
  useFrame((_, raw) => {
    if (live.sim.scraping && live.shake > 0 && Math.random() < 0.6)
      d.spark(live.sim.x + live.sim.scraping, 0.5, -live.sim.scraping * 0.5, live.sim.v)
    const { view, paused } = useGame.getState(),
      inside = view === 'cabin',
      now = live.sim,
      dt = paused ? 0 : Math.min(raw, 0.05) * (live.slow > 0 ? live.slowTo : 1) * live.flow,
      n = [0, 0, 0],
      { o } = d
    // 只剩一格的对手，车底刮着地跑。
    if (dt)
      for (const o of now.vehicles)
        if (o.rival && !o.fly && o.rival.hp === 1 && o.rival.hpMax > 1 && Math.random() < 0.3)
          d.spark(o.x, toZ(o.s) + 2, Math.random() - 0.5, o.v * 0.8)
    d.bits = d.bits.filter((b) => (b.life -= dt) > 0)
    for (const b of d.bits) {
      b.v.y -= 22 * dt
      b.v.z *= Math.exp(-dt * (b.kind === 1 ? 2.2 : 0.9))
      b.p.x += b.v.x * dt
      b.p.y += b.v.y * dt
      b.s += b.v.z * dt
      b.p.z = toZ(b.s)
      if (b.p.y < 0.05) {
        b.p.y = 0.05
        b.v.z *= 0.72
        b.v.y *= -0.35
        b.w *= 0.6
      }
      b.r += b.w * dt
      o.position.copy(b.p)
      const rel = now.v - b.v.z // 相对镜头往后退的速度
      if (b.kind === 1) o.lookAt(b.p.x + b.v.x, b.p.y + b.v.y, b.p.z + rel)
      else o.rotation.set(b.r, b.r * 0.7, b.r * 0.4) // 坐在车里时，贴着脸的碎片会糊满玻璃，离近了就缩掉。
      const near = inside
        ? THREE.MathUtils.smoothstep(Math.hypot(b.p.x - live.sim.x, b.p.y - 1, b.p.z + 0.47), 2, 6) * 0.7
        : 1
      o.scale.setScalar(b.size * near * Math.min(1, b.life * 5))
      // 火花是曝光时间里走过的一小段，越快越长。
      if (b.kind === 1) o.scale.z *= Math.min(0.9, 0.05 + Math.hypot(b.v.x, b.v.y, rel) * 0.016)
      o.updateMatrix()
      d.meshes[b.kind]!.setMatrixAt(n[b.kind]!++, o.matrix)
    }
    d.meshes.forEach((m, i) => {
      m.count = n[i]!
      m.instanceMatrix.needsUpdate = true
    })
  })
  return <primitive object={d.root} />
}
