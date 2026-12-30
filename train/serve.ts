import { ACTS, SEES } from '../src/game/brain'
import { DEFAULTS, GAINS, GIVES, PARTS, ROAD, Road, SLOTS, STATS, TAKES, type Config } from './env'
import { node } from './node'

// 一个进程开 n 条路。标准输入每步收 n × TAKES 个 int8，标准输出每步交 n × GIVES 个 float32（小端）。
// 第一行是说明，之后全是二进制。

const { n = 16, ...rest } = JSON.parse(node.argv[2] ?? '{}') as Partial<Config> & { n?: number },
  unknown = Object.keys(rest).filter((k) => !(k in DEFAULTS))
if (unknown.length) throw new Error(`没有这些设置：${unknown.join('、')}`)
const cfg = { ...DEFAULTS, ...rest },
  roads = Array.from({ length: n }, (_, i) => new Road(cfg, i)),
  takes = new Uint8Array(n * TAKES),
  orders = new Int8Array(takes.buffer)

node.stdout.write(
  JSON.stringify({
    n,
    slots: SLOTS,
    takes: TAKES,
    gives: GIVES,
    acts: ACTS,
    sees: SEES,
    parts: PARTS,
    road: ROAD,
    gains: GAINS,
    stats: STATS,
    cfg,
  }) + '\n',
)
const send = (f: (r: Road, out: Float32Array, at: number, i: number) => void) => {
  const out = new Float32Array(n * GIVES) // 上一份可能还没发完，每次用新的
  roads.forEach((r, i) => f(r, out, i * GIVES, i))
  node.stdout.write(new Uint8Array(out.buffer))
}
send((r, out, at) => r.first(out, at))
let have = 0
node.stdin.on('data', (b) => {
  for (let i = 0; i < b.length;) {
    const k = Math.min(b.length - i, takes.length - have)
    takes.set(b.subarray(i, i + k), have)
    have += k
    i += k
    if (have < takes.length) return
    have = 0
    send((r, out, at, j) => r.step(orders.subarray(j * TAKES, (j + 1) * TAKES), out, at))
  }
})
node.stdin.on('end', () => node.exit(0))
