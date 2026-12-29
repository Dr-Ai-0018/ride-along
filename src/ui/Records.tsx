import { useLayoutEffect, useRef, useState } from 'react'
import {
  board,
  dayKey,
  METRICS,
  RULE,
  ruleOf,
  metrics,
  totals,
  type Metric,
  type Filters,
} from '../game/stats'
import { DIFFICULTY, difficulties, type Difficulty } from '../game/difficulty'
import { useGame } from '../session'
import { useRecords } from '../records'
import { Medals } from './Medals'
import './records.css'

const vehicleName = { fuel: '油车', electric: '电车' }
const ending = { exit: '下高速', clear: '通关', storm: '沙暴', crash: '撞毁' }
const vehicles = ['fuel', 'electric'] as const
const fmt = (n: number | null) => (n === null ? '—' : n.toLocaleString('zh-CN', { maximumFractionDigits: 2 }))

function Lifetime() {
  const { runs, legacy } = useRecords()
  const t = totals(runs, legacy)
  return (
    <aside>
      <h3>总计</h3>
      <strong>{fmt(t.km)} 公里</strong>
      <p>
        {t.runs} 把 · 含无明细 {legacy.runs} 把<br />
        计时 {Math.floor(t.seconds / 60)} 分 {Math.floor(t.seconds % 60)} 秒 · 旧版未计时
      </p>
      <div>
        平均开过 <b>{fmt(t.avgStretches)} 段</b>
      </div>
      <div>
        日出率 <b>{t.sunriseRate === null ? '—' : Math.round(t.sunriseRate * 100) + '%'}</b>
      </div>
      <p>比率、均值和结局取全册 {t.samples} 把明细</p>
      {vehicles.map((v) => (
        <div key={v}>
          {vehicleName[v]} · {t[v].samples} 把{' '}
          <b>
            {t[v].samples
              ? `均分 ${fmt(Math.round(t[v].avgScore ?? 0))} · ${fmt(t[v].avgStretches)} 段`
              : '暂无成绩'}
          </b>
        </div>
      ))}
      <div>结局</div>
      <p>
        {(Object.keys(ending) as (keyof typeof ending)[])
          .map((k) => ending[k] + ' ' + t.reasons[k])
          .join('　')}
      </p>
    </aside>
  )
}

function Files() {
  const { saved, exportJSON, importJSON, clear } = useRecords()
  const input = useRef<HTMLInputElement>(null)
  const [message, tell] = useState('')
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([exportJSON()], { type: 'application/json' }))
    link.download = '里程册-' + dayKey(new Date()) + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  async function upload(file: File) {
    try {
      const count = importJSON(await file.text())
      tell('新增明细 ' + count + ' 把，重复、无效或超出保留范围的记录已跳过。')
    } catch {
      tell('无法导入，请检查里程册 JSON 文件。')
    }
  }
  return (
    <footer>
      <button onClick={download}>导出 JSON</button>
      <button onClick={() => input.current?.click()}>导入 JSON</button>
      <input
        type="file"
        hidden
        ref={input}
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }}
      />
      <button
        onClick={() => {
          if (window.confirm('清空本机所有成绩、成就、最高分和旧生涯合计？此操作无法撤销。')) {
            clear()
            tell('里程册已清空。')
          }
        }}
      >
        清空记录
      </button>
      <p>按 ID 合并明细。仅空册恢复备份中的旧合计和历史最高分。</p>
      <p role="status">
        {message}
        {!saved && ' 本机写入失败，刷新前请导出备份。'}
      </p>
    </footer>
  )
}

export function Records({ onClose, medals = false }: { onClose: () => void; medals?: boolean }) {
  const [wall, setWall] = useState(medals)
  const dialog = useRef<HTMLDialogElement>(null)
  const runs = useRecords((s) => s.runs)
  const [key, select] = useState<Metric>('score')
  const [daily, setDaily] = useState(false)
  const [vehicle, setVehicle] = useState<Filters['vehicle']>()
  const [picked, setLevel] = useState<Difficulty>(useGame.getState().level)
  const level = daily ? 'normal' : picked // 今日之路固定普通
  const today = dayKey(new Date())
  const [old, setOld] = useState(false)
  const rule = key === 'score' ? (old ? 1 : RULE) : undefined
  const rows = board(runs, key, { level, rule, vehicle, ...(daily ? { road: 'daily', dayKey: today } : {}) })
  const m = METRICS[key]
  useLayoutEffect(() => {
    const node = dialog.current!
    const opener = document.activeElement
    node.showModal()
    node.querySelector<HTMLElement>('.tabs [aria-pressed=true]')?.focus()
    return () => {
      node.close()
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])
  return (
    <dialog
      className="records"
      ref={dialog}
      aria-labelledby="records-title"
      onCancel={onClose}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h2 id="records-title">里程册</h2>
        <div className="tabs" role="group" aria-label="看什么">
          <button aria-pressed={!wall} onClick={() => setWall(false)}>
            排行
          </button>
          <button aria-pressed={wall} onClick={() => setWall(true)}>
            成就
          </button>
        </div>
        <button onClick={onClose}>返回　×</button>
      </header>
      {wall ? (
        <Medals />
      ) : (
        <>
          <nav aria-label="本机排行榜">
            <div role="group" aria-label="路线">
              <button aria-pressed={!daily} onClick={() => setDaily(false)}>
                全部路线
              </button>
              <button aria-pressed={daily} onClick={() => setDaily(true)}>
                今日之路 · {today.slice(5)}
              </button>
            </div>
            <div role="group" aria-label="难度">
              {difficulties.map((d) => (
                <button
                  key={d}
                  aria-pressed={d === level}
                  disabled={daily && d !== 'normal'}
                  onClick={() => setLevel(d)}
                >
                  {DIFFICULTY[d].name}
                </button>
              ))}
            </div>
            <div role="group" aria-label="车辆">
              <button aria-pressed={!vehicle} onClick={() => setVehicle(undefined)}>
                全部车型
              </button>
              {vehicles.map((v) => (
                <button key={v} aria-pressed={v === vehicle} onClick={() => setVehicle(v)}>
                  {vehicleName[v]}
                </button>
              ))}
            </div>
            <div role="group" aria-label="成绩指标">
              {metrics.map((k) => (
                <button key={k} aria-pressed={key === k} onClick={() => select(k)}>
                  {METRICS[k].name}
                </button>
              ))}
            </div>
            {key === 'score' && runs.some((r) => ruleOf(r) === 1) && (
              <div role="group" aria-label="计分版本">
                <button aria-pressed={!old} onClick={() => setOld(false)}>
                  现在的计分
                </button>
                <button aria-pressed={old} onClick={() => setOld(true)}>
                  旧版计分
                </button>
              </div>
            )}
          </nav>
          <section>
            <article>
              <h3>
                本机前十　·　{DIFFICULTY[level].name}　·　{m.name}
              </h3>
              <table>
                <thead>
                  <tr>
                    <th>名次</th>
                    <th>出发日</th>
                    <th>车型</th>
                    <th>结局</th>
                    <th>{m.unit}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ run, rank, value }) => (
                    <tr key={run.id}>
                      <td className="n">{rank}</td>
                      <td>
                        <time>{run.dayKey}</time> {run.road === 'daily' ? '今日之路' : '自由'}
                      </td>
                      <td>{vehicleName[run.vehicle]}</td>
                      <td>{ending[run.reason]}</td>
                      <td className="n">{m.format(value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && <p>这里还没有成绩。</p>}
              <p>{m.how}</p>
              <p>按原值排名，同值并列、先到在前，下一名跳号（1、1、3）。</p>
            </article>
            <Lifetime />
          </section>
          <details>
            <summary>里程册怎么算</summary>
            <p>
              只记结算的把数。中途回首页或关闭页面不进榜。用模拟时间计时，慢动作按放慢后的时间算，暂停和选人不计时。今日之路按出发时的本地日期归档。
            </p>
            <p>最多保留 300 把，先保各指标总榜前十、每档难度前五，再留最近成绩。分榜从这 300 把里筛选。</p>
            <dl>
              {metrics.map((k) => (
                <div key={k}>
                  <dt>{METRICS[k].name}</dt>
                  <dd>{METRICS[k].how}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
      <Files />
    </dialog>
  )
}
