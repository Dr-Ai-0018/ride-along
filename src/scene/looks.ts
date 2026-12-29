import type { Theme } from '../game/themes'

// 场景的画面设定。各场景独有的景物（山、楼、桥塔）在各自的组件里，按编号判断立不立。

interface Look {
  /** 着色器里用的编号，不能重复。 */
  id: number
  fog: string
  /** 路面起伏的幅度。 */
  wave: number
  /** 冷色灯光，否则是暖色。 */
  cool: boolean
  /** 远处看得见城市天际线。 */
  skyline: boolean
}
export const LOOKS: Record<Theme, Look> = {
  city: { id: 0, fog: '#0d111b', wave: 0.00005, cool: false, skyline: true },
  mountain: { id: 1, fog: '#0b1220', wave: 0.00009, cool: false, skyline: false },
  bridge: { id: 2, fog: '#0a1322', wave: 0.00005, cool: true, skyline: true },
}
