// @ts-expect-error 没装 node 的类型，不值得为这一处加依赖
import { readFileSync, readdirSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** 着色器写在字符串里，压缩器不会动它；发布前先去掉注释和缩进。 */
const bareShaders: Plugin = {
  name: 'bare-shaders',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/scene\/.*\.tsx?$/.test(id)) return
    return { code: code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n[ \t]+/g, '\n'), map: null }
  },
}
/** 用到的开源库要求带上各自的许可声明，附在文件末尾。 */
const notices = () => {
  const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies: Record<string, string>
  }
  return Object.keys(dependencies)
    .map((name) => {
      const dir = `node_modules/${name}`,
        file = readdirSync(dir).find((f: string) => /^licen[cs]e/i.test(f))
      if (!file) {
        // fiber 发布时漏带了许可证文件，它和 @react-three/postprocessing 同属 pmndrs，都是 MIT
        const { license } = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as { license?: string }
        if (license !== 'MIT') throw new Error(`${name} 没有许可证文件`)
        return `${name}\nMIT License, https://www.npmjs.com/package/${name}`
      }
      return `${name}\n${readFileSync(`${dir}/${file}`, 'utf8').replaceAll('--', '- -').trim()}`
    })
    .join('\n\n')
}
/** 整个游戏塞在一个文件里，脚本挪到最后，慢网也先看得到加载画面。 */
const splashFirst: Plugin = {
  name: 'splash-first',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type !== 'asset' || !f.fileName.endsWith('.html')) continue
        const html = String(f.source),
          a = html.indexOf('<script type="module"'),
          end = html.indexOf('</script>', a) + 9
        if (a < 0) this.error('没找到内联脚本')
        const rest = html.slice(0, a) + html.slice(end),
          at = rest.lastIndexOf('</body>')
        f.source = rest.slice(0, at) + html.slice(a, end) + `\n<!--\n${notices()}\n-->\n` + rest.slice(at)
      }
    },
  },
}

/** 本地开发时把自己当成用量站，好让 examples/station.html 递数据进来。 */
const localStation: Plugin = {
  name: 'local-station',
  apply: 'serve',
  transformIndexHtml: (html, { server }) =>
    html.replace(
      'name="road-station" content=""',
      `name="road-station" content="http://localhost:${server?.config.server.port ?? 5173}"`,
    ),
}

// 试玩版打成单个 HTML，传到图床就能直接打开。
export default defineConfig({
  plugins: [localStation, bareShaders, react(), viteSingleFile(), splashFirst],
  build: { assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 20_000 },
})
