import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { live } from '../session'
import { LAMP } from './Road'
import { U } from './shared'

/** 离玩家最近的一对路灯是真光源：高光随里程从车身上扫过。换到下一对时亮度正好为零，看不出接缝。 */
export function Lamps() {
  const g = useMemo(() => {
    const o = new THREE.Group()
    for (const k of [-1, 1]) {
      const l = new THREE.PointLight('#ffffff', 0, 34, 1.6)
      l.position.set(k * (LAMP.x - 1.9), LAMP.h - 1.2, 0)
      o.add(l)
    }
    return o
  }, [])
  useFrame(() => {
    const s = live.sim.s,
      near = ((s + LAMP.gap / 2) % LAMP.gap) - LAMP.gap / 2,
      k = 0.5 + 0.5 * Math.cos((near / (LAMP.gap / 2)) * Math.PI)
    for (const l of g.children as THREE.PointLight[]) {
      l.position.z = near
      l.intensity = 210 * k * Math.max(U.day.value.y, U.tunnel.value)
      l.color.set(U.tunnel.value > 0.5 ? '#ffe2b4' : U.cool.value > 0.5 ? '#b4d2ff' : '#ffa552')
    }
  })
  return <primitive object={g} />
}
