import { create } from 'zustand'

/** 一个动作一个键，互不兼职。方向另外固定认方向键。 */
export const ACTIONS = [
  { id: 'left', name: '向左', key: 'KeyA', also: 'ArrowLeft' },
  { id: 'right', name: '向右', key: 'KeyD', also: 'ArrowRight' },
  { id: 'up', name: '油门', key: 'KeyW', also: 'ArrowUp' },
  { id: 'down', name: '刹车、倒车', key: 'KeyS', also: 'ArrowDown' },
  { id: 'drift', name: '漂移（按住）', key: 'KeyF' },
  { id: 'boost', name: '氮气冲刺（按住）', key: 'Space' },
  { id: 'gearUp', name: '升挡', key: 'KeyE' },
  { id: 'gearDown', name: '降挡', key: 'KeyQ' },
  { id: 'clutch', name: '离合（按住，手动挡）', key: 'ShiftLeft' },
  { id: 'handbrake', name: '手刹停车', key: 'KeyX' },
  { id: 'view', name: '切换视角', key: 'KeyV' },
] as const
export type Action = (typeof ACTIONS)[number]['id']
export type Keys = Record<Action, string>
const DEFAULT = Object.fromEntries(ACTIONS.map((a) => [a.id, a.key])) as Keys
/** 左右 Shift 当同一个键。 */
export const norm = (code: string) => (code === 'ShiftRight' ? 'ShiftLeft' : code)
const allowed = (code: string) =>
  /^(Key[A-Z]|Space|ShiftLeft|Semicolon|Quote|Comma|Period|Slash|BracketLeft|BracketRight|Numpad\d|CapsLock|Tab)$/.test(
    code,
  ) && !['KeyM', 'KeyP'].includes(code)
const read = (): Keys => {
  try {
    const k = { ...DEFAULT, ...JSON.parse(localStorage.getItem('nc:keys') ?? '{}') } as Keys,
      v = ACTIONS.map((a) => k[a.id])
    return v.every(allowed) && new Set(v).size === v.length ? k : DEFAULT
  } catch {
    return DEFAULT
  }
}
const save = (keys: Keys) => {
  try {
    localStorage.setItem('nc:keys', JSON.stringify(keys))
  } catch {
    /* 存不了就只在这次有效 */
  }
}
/** 字母键也能开车，默认关。以前改过方向键位的人接着用。 */
const letters = (keys: Keys) => {
  try {
    const kept = localStorage.getItem('nc:wasd')
    if (kept !== null) return kept === '1'
  } catch {
    /* 读不了就按默认 */
  }
  return ACTIONS.some((a) => 'also' in a && keys[a.id] !== a.key)
}
const first = read()
export const setWasd = (wasd: boolean) => {
  try {
    localStorage.setItem('nc:wasd', wasd ? '1' : '0')
  } catch {
    /* 存不了就只在这次有效 */
  }
  useKeys.setState({ wasd, listening: null })
}
export const useKeys = create<{ keys: Keys; listening: Action | null; wasd: boolean }>(() => ({
  keys: first,
  wasd: letters(first),
  listening: null,
}))
/** 换键：新键要是已经有主，就和它对调，永远不会一键两用。 */
export function rebind(id: Action, raw: string) {
  const code = norm(raw),
    { keys } = useKeys.getState()
  if (!allowed(code)) return false
  const owner = ACTIONS.find((a) => keys[a.id] === code)?.id,
    next = { ...keys, [id]: code }
  if (owner && owner !== id) next[owner] = keys[id]
  save(next)
  useKeys.setState({ keys: next, listening: null })
  return true
}
export const resetKeys = () => {
  save(DEFAULT)
  setWasd(false)
  useKeys.setState({ keys: DEFAULT, listening: null })
}
const NAMES: Record<string, string> = {
  Space: '空格',
  ShiftLeft: 'Shift',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  BracketLeft: '[',
  BracketRight: ']',
  CapsLock: 'Caps',
  Tab: 'Tab',
}
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^Key/, '').replace(/^Numpad/, '小键盘')
