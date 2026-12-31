import { CFG, tierOf } from './game/config'
import { WEATHER } from './game/weather'
import { LEVELS, QUALITY, frameStats, usePerf } from './perf'
import { digest, taped } from './tape'
import { GEARBOX, REST, endOf, live, useGame } from './session'

export const VERSION = '第三十七版'
/** 报错里可能带本机路径和网址，发群里之前去掉。 */
export const scrubError = (s: string) =>
  s
    .replace(/\b(?:https?|file|blob|data):\S+/gi, '某文件')
    .replace(/[A-Za-z]:\\[^"'<>|\n]*/g, '某文件')
    .replace(/\/(?:Users|home|root)\/\S+/g, '某文件')
    .replace(/\s+/g, ' ')
    .slice(0, 120)
const errors: string[] = []
const note = (s: string) => {
  const t = scrubError(s)
  if (t && !errors.includes(t) && errors.length < 3) errors.push(t)
}
export function watchErrors() {
  addEventListener('error', (e) => note(e.message ?? ''))
  addEventListener('unhandledrejection', (e) => note(String(e.reason?.message ?? e.reason)))
  document.addEventListener('webglcontextlost', () => note('显卡画面断开过'), true)
}

export function deviceOf(ua: string, touch = false) {
  const has = (r: RegExp) => r.exec(ua)?.[1],
    os = /iPhone|iPod/.test(ua)
      ? `iPhone${has(/OS (\d+)_/) ? ` iOS ${has(/OS (\d+)_/)}` : ''}`
      : /iPad/.test(ua) || (touch && /Macintosh/.test(ua))
        ? 'iPad'
        : /Android/.test(ua)
          ? `安卓 ${has(/Android (\d+)/) ?? ''}`.trim()
          : /Windows/.test(ua)
            ? 'Windows'
            : /Macintosh/.test(ua)
              ? 'Mac'
              : /Linux/.test(ua)
                ? 'Linux'
                : '没认出来的系统'
  const app = (
    [
      ['微信', /MicroMessenger\/(\d+)/],
      ['QQ', /\bQQ\/(\d+)/],
      ['QQ 浏览器', /MQQBrowser\/(\d+)/],
      ['夸克', /Quark\/(\d+)/],
      ['UC', /UCBrowser\/(\d+)/],
      ['小米浏览器', /MiuiBrowser\/(\d+)/],
      ['三星浏览器', /SamsungBrowser\/(\d+)/],
      ['Edge', /Edg(?:A|iOS)?\/(\d+)/],
      ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
      ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
      ['Safari', /Version\/(\d+).*Safari/],
    ] as const
  ).find(([, r]) => r.test(ua))
  return `${os}，${app ? `${app[0]} ${has(app[1])}` : '没认出来的浏览器'}`
}

let card: string | null = null
/** 显卡名字开局前问一次，之后不再碰画面。 */
export function rememberCard(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const x = gl.getExtension('WEBGL_debug_renderer_info')
  card = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 90)
}

export function report(words: string) {
  const g = useGame.getState(),
    p = usePerf.getState(),
    s = live.sim,
    f = frameStats(),
    r = g.phase === 'over' ? g.result : null,
    combo = r?.combo ?? g.hud.combo,
    tier = CFG.tiers[tierOf(combo) - 1]?.title,
    car =
      `${s.rules.name}，${s.tyre ? '轮胎试车版，' : ''}${s.brain && !s.brain.own ? `对手换了脑子（${s.brain.name}），` : ''}` +
      (s.vehicle === 'electric'
        ? '电车'
        : `油车 ${GEARBOX.find((x) => x.id === g.gearbox)?.name ?? ''}`.trim())
  return [
    `《捎我一程》反馈 ${VERSION}`,
    words.trim() || '（没写）',
    `设备：${deviceOf(navigator.userAgent, navigator.maxTouchPoints > 1)}`,
    `屏幕：${innerWidth}×${innerHeight}，${devicePixelRatio.toFixed(2).replace(/\.?0+$/, '')} 倍${REST ? '，触屏' : ''}`,
    `显卡：${card ?? '没读到'}`,
    `画质：${QUALITY.find((q) => q.id === p.quality)!.name.replace('画质', '')}，第 ${p.level + 1} 档，共 ${LEVELS.length} 档`,
    f ? `帧率：平均 ${f.fps}，最卡的时候 ${f.low}，开了 ${f.seconds} 秒` : '帧率：还没开够，没有数',
    r
      ? `这把：${car}，${Math.round(r.kept).toLocaleString('en-US')} 分，最高 ${combo} 连${tier ? `（${tier}）` : ''}，${endOf(r)}`
      : g.phase === 'run' || g.phase === 'station'
        ? `现在：${car}，第 ${g.day + 1} 段，${WEATHER[g.sky].name}，${combo} 连，时速 ${Math.round(s.v * 3.6)}`
        : `现在：在首页，${car}`,
    `报错：${errors.length ? errors.join('；') : '没有'}`,
    ...(taped() ? ['对手：', ...digest()] : []),
  ].join('\n')
}
