/** 有的内置浏览器不给剪贴板权限，退回老办法。弹窗开着时，输入框得放在弹窗里才选得中。 */
export async function copy(text: string, home: HTMLElement = document.body) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.style.position = 'fixed'
    box.style.opacity = '0'
    home.append(box)
    box.select()
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  }
}
