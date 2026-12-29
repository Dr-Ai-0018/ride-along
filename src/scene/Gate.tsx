import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { CFG, ROAD_HALF, laneX } from '../game/config'
import { clockAt } from '../game/daylight'
import { forecast, weatherName } from '../game/weather'
import { live } from '../session'
import { bend, glow, toZ } from './shared'

/** 每段路尽头的 ETC 门架：不停车，从头顶掠过去。 */
export function Gate() {
  const g = useMemo(() => {
    const root = new THREE.Group(),
      steel = bend(new THREE.MeshStandardMaterial({ color: '#5b6675', metalness: 0.6, roughness: 0.45 })),
      W = ROAD_HALF + 1.95,
      add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0) => {
        const o = new THREE.Mesh(geo, m)
        o.position.set(x, y, z)
        o.frustumCulled = false
        root.add(o)
        return o
      }
    for (const k of [-1, 1])
      for (const z of [-1.4, 1.4]) add(new THREE.BoxGeometry(0.4, 7.4, 0.4), steel, k * W, 3.7, z)
    for (const y of [6.2, 7.3])
      for (const z of [-1.4, 1.4]) add(new THREE.BoxGeometry(W * 2, 0.22, 0.22), steel, 0, y, z)
    for (let x = -W; x < W; x += 1.4) {
      const o = add(new THREE.BoxGeometry(0.1, 1.75, 0.1), steel, x + 0.7, 6.75, 1.4)
      o.rotation.z = Math.round(x / 1.4) % 2 ? 0.9 : -0.9
    }
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 128
    const x = c.getContext('2d')!,
      t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    add(
      new THREE.PlaneGeometry(12, 1.5),
      bend(new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: new THREE.Color(1.7, 1.7, 1.7) })),
      0,
      8.3,
      1.45,
    )
    add(new THREE.BoxGeometry(12.3, 1.7, 0.2), steel, 0, 8.3, 1.3)
    for (let i = 0; i < CFG.lanes; i++) {
      add(new THREE.BoxGeometry(1.3, 0.16, 0.1), glow('#35ff9a', 3.2), laneX(i), 6, 1.55)
      add(new THREE.BoxGeometry(0.5, 0.3, 0.5), steel, laneX(i), 5.95, 1.2)
    }
    const draw = (day: number) => {
      x.fillStyle = '#05080c'
      x.fillRect(0, 0, 1024, 128)
      x.textAlign = 'center'
      x.font = '600 74px "PingFang SC","Noto Sans CJK SC",sans-serif'
      x.fillStyle = '#ffb54a'
      x.fillText(
        day + 1 < CFG.day.count
          ? `第 ${day + 1} 段到站　前方 ${weatherName(forecast(live.sim, day + 1)[0], clockAt(day + 1))}`
          : '终点　跑完了',
        512,
        90,
      )
      t.needsUpdate = true
    }
    return { root, draw, at: -1e9, day: -1 }
  }, [])
  useFrame(() => {
    const s = live.sim
    if (s.s > g.at + 30 || g.at > s.dayStart + s.dayLength + 400) {
      g.at = s.dayStart + s.dayLength + 34
      g.draw((g.day = s.day))
    }
    const z = toZ(g.at)
    g.root.visible = z > -760
    g.root.position.z = z
  })
  return <primitive object={g.root} />
}
