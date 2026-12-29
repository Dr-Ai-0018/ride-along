import { FEATS, GRADES, featIds, gradeOf } from '../game/feats'
import { useRecords } from '../records'
import './medals.css'

export const Medal = ({ grade }: { grade: number }) => (
  <i className={`medal g${grade}`}>{grade ? GRADES[grade - 1] : ''}</i>
)
const show = (n: number) => Math.floor(n).toLocaleString('en-US')

/** 成就墙：每项一行，看得到现在几级、下一级还差多少。 */
export function Medals() {
  const medals = useRecords((s) => s.medals),
    got = featIds.map((id) => gradeOf(id, medals[id])),
    count = got.filter(Boolean).length
  return (
    <article className="medals">
      <h3>
        成就　·　{count} / {featIds.length}
      </h3>
      <p>
        {GRADES.map((g, i) => `${g} ${got.filter((x) => x === i + 1).length}`)
          .reverse()
          .join('　')}
      </p>
      <p>幼儿园最高到铜，简单最高到银，普通起能拿金。累计的三项不限。</p>
      <ul>
        {featIds.map((id, i) => {
          const f = FEATS[id],
            grade = got[i]!,
            next = f.need[grade],
            from = grade ? f.need[grade - 1]! : 0
          return (
            <li key={id}>
              <Medal grade={grade} />
              <div>
                <b>{f.name}</b>
                <span>{next === undefined ? `${f.how(f.need[4])}，满级` : f.how(next)}</span>
              </div>
              <em className="n">
                {next === undefined ? show(medals[id]) : `${show(medals[id])} / ${show(next)}`}
              </em>
              {next !== undefined && (
                <s style={{ transform: `scaleX(${Math.max(0, (medals[id] - from) / (next - from))})` }} />
              )}
            </li>
          )
        })}
      </ul>
    </article>
  )
}
