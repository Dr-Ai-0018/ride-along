import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { ROAD_HALF } from '../game/config'
import { live } from '../session'
import { bend, toZ } from './shared'

const MAX = 40,
  GAP = 14
/** 弯道外侧一排反光箭头，急弯是红白、缓弯是黄黑；弯前 110 米先立一块大的。 */
export function Turns() {
  const g = useMemo(() => {
    const draw = (bg: string, ink: string) => {
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const x = c.getContext('2d')!
      x.fillStyle = bg
      x.fillRect(0, 0, 128, 128)
      x.strokeStyle = ink
      x.lineWidth = 26
      x.lineJoin = 'miter'
      x.beginPath()
      x.moveTo(42, 14)
      x.lineTo(90, 64)
      x.lineTo(42, 114)
      x.stroke()
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 4
      return t
    }
    const board = (t: THREE.Texture) => {
      const m = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1.5, 1.5),
        bend(
          new THREE.MeshBasicMaterial({
            map: t,
            side: THREE.DoubleSide,
            toneMapped: false,
            color: new THREE.Color(1.25, 1.25, 1.25),
          }),
        ),
        MAX,
      )
      m.frustumCulled = false
      return m
    }
    const boards = [board(draw('#e9edf2', '#d3122a')), board(draw('#14161a', '#ffb51c'))],
      posts = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.1, 1.9, 0.1).translate(0, 0.95, 0),
        bend(new THREE.MeshStandardMaterial({ color: '#59626f', metalness: 0.5, roughness: 0.5 })),
        MAX * 2,
      )
    posts.frustumCulled = false
    const root = new THREE.Group()
    root.add(...boards, posts)
    return { root, boards, posts, o: new THREE.Object3D() }
  }, [])
  useFrame(() => {
    const s = live.sim,
      n = [0, 0],
      { o } = g
    let p = 0
    const put = (kind: 0 | 1, at: number, dir: number, size: number) => {
      const z = toZ(at)
      if (z > 6 || z < -420 || n[kind]! >= MAX) return
      const tight = s.zone.half > 0 && Math.abs(at - s.zone.at) < s.zone.half + 4
      if (tight || s.themeAt(at) === 'bridge') size *= 0.72
      // 桥上护栏外就是拉索，隧道里就是墙，牌子都立小一点、靠里一点；匝道那侧跟着路面往外让。
      const slim = tight || s.themeAt(at) === 'bridge',
        x = -dir * (ROAD_HALF + (slim ? 1.2 : 2.35) + (dir < 0 ? s.rampWidth(at) : 0)),
        y = 1.15 + size * 0.75
      o.position.set(x, y, z)
      o.rotation.set(0, dir * 0.25, 0)
      o.scale.set(dir * size, size, 1)
      o.updateMatrix()
      g.boards[kind]!.setMatrixAt(n[kind]!++, o.matrix)
      o.position.y = 0
      o.scale.set(1, y / 1.9, 1)
      o.position.z -= 0.1
      o.updateMatrix()
      g.posts.setMatrixAt(p++, o.matrix)
    }
    for (const t of s.turns) {
      if (t.s - s.s > 460 || t.s + t.len < s.s - 10) continue
      const dir = Math.sign(t.k),
        sharp = Math.abs(t.k) > 0.0035
      put(sharp ? 0 : 1, t.s - 110, dir, 1.45)
      for (let d = 0; d < t.len; d += sharp ? GAP : GAP * 2) put(sharp ? 0 : 1, t.s + d, dir, 1)
    }
    g.boards.forEach((m, i) => {
      m.count = n[i]!
      m.instanceMatrix.needsUpdate = true
    })
    g.posts.count = p
    g.posts.instanceMatrix.needsUpdate = true
  })
  return <primitive object={g.root} />
}
