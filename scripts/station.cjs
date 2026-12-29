// 接入检查：一个假的 New API 站和独立网址的游戏，两个来源，真的点按钮打开。先 pnpm build && pnpm build:station。
const { chromium } = require('/app/node_modules/playwright'),
  http = require('http'),
  fs = require('fs')
const SITE = 'http://localhost:7001',
  GAME = 'http://localhost:7002',
  game = fs
    .readFileSync('/w/dist/index.html', 'utf8')
    .replace('name="road-station" content=""', `name="road-station" content="${SITE}"`),
  asked = []
// 官方接口的样子：昨天 21 点 12 次，三天前凌晨 2 点 5 次
const at = (d, h) => {
  const t = new Date()
  return new Date(t.getFullYear(), t.getMonth(), t.getDate() + d, h).getTime() / 1000
}
const rows = [
  { created_at: at(-1, 21), model_name: 'a', count: 12, quota: 12, token_used: 1 },
  { created_at: at(-3, 2), model_name: 'a', count: 5, quota: 5, token_used: 1 },
]
http
  .createServer((q, r) => {
    if (q.url.startsWith('/api/data/self')) {
      asked.push([q.url, q.headers.authorization])
      return r.end(JSON.stringify({ success: true, data: rows }))
    }
    if (q.url === '/station.js') {
      r.setHeader('content-type', 'text/javascript')
      return r.end(fs.readFileSync('/w/dist-station/station.js'))
    }
    r.setHeader('content-type', 'text/html')
    r.end(`<button>去开车</button><script type="module">
      import { openRoad, myWeek, personOf } from '/station.js'
      const get = async (p) => (await (await fetch(p, { headers: { Authorization: 'Bearer SECRET-TOKEN' } })).json()).data
      document.querySelector('button').onclick = () => {
        const week = myWeek({ id: 1, name: '我' }, get).then((w) => ({ ...w,
          friends: [personOf('30', '三号朋友', ${JSON.stringify(rows)})] }))
        window.road = openRoad('${GAME}/#lab', week)
      }
    </script>`)
  })
  .listen(7001)
http
  .createServer((q, r) => {
    r.setHeader('content-type', 'text/html')
    r.end(game)
  })
  .listen(7002)
;(async () => {
  const b = await chromium.launch({
    executablePath: chromium.executablePath(),
    args: [
      '--no-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  })
  const c = await b.newContext({ viewport: { width: 420, height: 260 }, deviceScaleFactor: 0.5 }),
    bad = [],
    ok = (n, v) => {
      console.log(v ? '通过' : '失败', n)
      if (!v) bad.push(n)
    }
  c.setDefaultTimeout(30000)
  const site = await c.newPage()
  await site.goto(SITE)
  const [p] = await Promise.all([c.waitForEvent('page'), site.getByRole('button').click()])
  p.on('pageerror', (e) => bad.push(e.message))
  await p.getByText('路况来自你这周的用量').waitFor({ state: 'attached' })
  ok('点按钮打开独立网址，用上真实用量', p.url() === `${GAME}/#lab`)
  ok(
    '只问了官方接口一次，范围七天',
    asked.length === 1 && /start_timestamp=\d+&end_timestamp=\d+/.test(asked[0][0]),
  )
  const kept = await p.evaluate(() => localStorage.getItem('nc:week'))
  ok(
    '次数和官方一致',
    JSON.parse(kept)
      .week.me.hours.flat()
      .reduce((x, y) => x + y) === 17,
  )
  ok(
    '令牌、额度、模型名都没进游戏',
    !/SECRET|quota|model|token/.test(kept) &&
      !/SECRET/.test(await p.evaluate(() => JSON.stringify(localStorage))),
  )
  // 不认识的来源递东西，不理
  await p.evaluate(() =>
    postMessage(
      { road: 1, type: 'week', week: { me: { id: 'x', name: 'x', hours: [], heavy: 0 }, friends: [] } },
      '*',
    ),
  )
  await p.waitForFunction(() => nc.useGame.getState().ready, null, { timeout: 60000 })
  await p.evaluate(() => nc.startRun('free'))
  const names = await p.evaluate(() => nc.useGame.getState().offers.map((o) => o.passenger.member.id))
  ok(
    '选人名单换成了同车的人和补位的',
    names.length === 3 && names.every((n) => n === '30' || n.startsWith('guest:')),
  )
  await p.evaluate(() => nc.choose(nc.useGame.getState().offers[0]))
  await site.evaluate(() => road.request(30))
  await p.waitForFunction(
    () =>
      nc.useGame.getState().popups.some((x) => /三号朋友 刚发了请求/.test(x.text)) ||
      nc.live.sim.live.length > 0,
  )
  ok('站点说他发了请求，路上就来送氮气', true)
  // 直接打开网址，不经过站点
  await p.close()
  const q = await c.newPage()
  q.on('pageerror', (e) => bad.push(e.message))
  await q.goto(`${GAME}/#lab`)
  await q.getByText('路况来自你这周的用量').waitFor({ state: 'attached' })
  ok('当天直接打开网址也记得', true)
  await q.waitForFunction(() => nc.useGame.getState().ready, null, { timeout: 60000 })
  await q.evaluate(() => nc.startRun('daily'))
  ok('今日之路不受真实用量影响', await q.evaluate(() => !nc.live.sim.usage.real))
  await b.close()
  console.log('问题', bad.length, bad.slice(0, 4))
  process.exit(bad.length ? 1 : 0)
})().catch((e) => {
  console.log('卡住', e.message.slice(0, 400))
  process.exit(1)
})
