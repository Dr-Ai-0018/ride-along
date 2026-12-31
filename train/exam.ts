// @ts-expect-error 没装 node 的类型
import { fork } from 'node:child_process'
// @ts-expect-error 同上
import { readFileSync } from 'node:fs'
import { checkBrain, netBrain, type BrainFile } from '../src/game/brain'
import { DEFAULTS, GIVES, PARTS, Road, STATS, type Config } from './env'
import { node } from './node'

// 考场：写好的对手和练出来的脑子跑同样的路、同样的机器人，排成一张表。
// node dist-train/exam.mjs 脑子.json [每边几局] [几个进程] [JSON 设置]

type Sheet = {
  who: string
  games: number
  stats: number[]
  parts: number[]
  place: number[]
  time: number
}
type Job = { who: string; file: BrainFile | null; cfg: Config; from: number; to: number }

function sit({ who, file, cfg, from, to }: Job): Sheet {
  const out = new Float32Array(GIVES),
    sheet: Sheet = {
      who,
      games: 0,
      stats: STATS.map(() => 0),
      parts: PARTS.map(() => 0),
      place: [0, 0, 0],
      time: 0,
    }
  for (let i = from; i < to; i++) {
    const road = new Road({ ...cfg, player: 'bot' }, i, file ? netBrain(file) : null),
      r = road.whole(out)
    sheet.games++
    r.stats.forEach((v, k) => (sheet.stats[k]! += v))
    r.parts.forEach((v, k) => (sheet.parts[k]! += v))
    r.place.forEach((v, k) => (sheet.place[k]! += v))
    sheet.time += r.time
  }
  return sheet
}
async function main() {
  const [, me, path, games = '200', procs = '4', extra = '{}'] = node.argv
  if (!path) throw new Error('给一个脑子文件；写 - 就只量现在的对手')
  const file = path === '-' ? null : (JSON.parse(readFileSync(path, 'utf8')) as BrainFile),
    wrong = file && checkBrain(file)
  if (wrong) throw new Error(wrong)
  const cfg: Config = { ...DEFAULTS, seed: 9_000_000, react: [0.1, 0.2], armor: 6, ...JSON.parse(extra) },
    n = Math.max(1, +procs),
    whos = file ? (['现在的', '练出来的'] as const) : (['现在的'] as const),
    jobs = whos.flatMap((who) =>
      Array.from({ length: n }, (_, k): Job => ({
        who,
        file: who === '现在的' ? null : file,
        cfg,
        from: Math.floor((+games * k) / n),
        to: Math.floor((+games * (k + 1)) / n),
      })),
    ),
    sheets: Sheet[] = []
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (let j = jobs.shift(); j; j = jobs.shift())
        sheets.push(
          await new Promise<Sheet>((ok, no) => {
            const c = fork(me)
            c.on('message', ok)
            c.on('exit', (code: number) => code && no(new Error(`考场进程退出 ${code}`)))
            c.send(j)
          }),
        )
    }),
  )
  const rows: [string, (s: Sheet) => string][] = [
    ['局数', (s) => String(s.games)],
    ['玩家平均开了几公里', (s) => (s.stats[0]! / s.games).toFixed(2)],
    ['玩家平均开完几段', (s) => (s.stats[1]! / s.games).toFixed(2)],
    ['玩家通关率', (s) => pct(s.stats[2]! / s.games)],
    ['对手贴在 25 米内的时间', (s) => pct(part(s, 'near') / s.time)],
    ['对手落后 40 米以上的时间', (s) => pct(part(s, 'far') / s.time)],
    ['对手在玩家前面的时间', (s) => pct(s.place[0]! / s.time)],
    ['对手和玩家并排的时间', (s) => pct(s.place[1]! / s.time)],
    ['对手在玩家后面的时间', (s) => pct(s.place[2]! / s.time)],
    ['没撞翻的，冲线时对手赢', (s) => pct(part(s, 'win') / (part(s, 'win') + part(s, 'lose')))],
    ['每公里出招', (s) => (s.stats[8]! / s.stats[0]!).toFixed(2)],
    ['每公里撞掉玩家几格', (s) => (s.stats[4]! / s.stats[0]!).toFixed(2)],
    ['每公里玩家自己撞几次', (s) => (s.stats[5]! / s.stats[0]!).toFixed(2)],
    ['对撞，玩家赢的比例', (s) => pct(s.stats[9]! / Math.max(1, s.stats[9]! + s.stats[10]!))],
    ['每公里被玩家撞翻', (s) => (s.stats[7]! / s.stats[0]!).toFixed(2)],
  ]
  const by = whos.map((who) =>
    sheets
      .filter((s) => s.who === who)
      .reduce((a, b) => ({
        who,
        games: a.games + b.games,
        stats: a.stats.map((v, i) => v + b.stats[i]!),
        parts: a.parts.map((v, i) => v + b.parts[i]!),
        place: a.place.map((v, i) => v + b.place[i]!),
        time: a.time + b.time,
      })),
  )
  console.log(`| ${cfg.level} | ${whos.join(' | ')} |\n|---|${whos.map(() => '---|').join('')}`)
  for (const [name, f] of rows) console.log(`| ${name} | ${by.map(f).join(' | ')} |`)
}
const part = (s: Sheet, name: string) => s.parts[PARTS.indexOf(name)]!
const pct = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '-')

if (node.send)
  node.on('message', ((j: Job) => {
    node.send!(sit(j))
    node.disconnect()
  }) as never)
else await main()
