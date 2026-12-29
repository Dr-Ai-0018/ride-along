import { describe, expect, it } from 'vitest'
import { personOf, weekRange, type QuotaRow } from '../src/bridge/newapi'
import { readWeek, toUsage } from '../src/bridge/week'
import { Sim } from '../src/game/sim'
import { assignHabits, dayTraffic, demoUsage, riders } from '../src/game/usage'

const now = new Date(2026, 11, 28, 15, 20),
  at = (d: number, h: number) => new Date(2026, 11, 28 + d, h).getTime() / 1000,
  row = (d: number, h: number, count: number, model_name = 'a', quota = count): QuotaRow => ({
    created_at: at(d, h),
    model_name,
    count,
    quota,
  }),
  blank = () => Array.from({ length: 7 }, () => Array<number>(24).fill(0)),
  person = (id: string, hours = blank()) => ({ id, name: id, hours, heavy: 0 })

describe('官方按小时的用量', () => {
  it('同一小时的几个模型加起来，等于官方的次数；今天和更早的不算', () => {
    const p = personOf(
      '1',
      'x',
      [row(-7, 0, 3), row(-1, 23, 4), row(-1, 23, 6, 'b'), row(0, 1, 99), row(-8, 1, 99)],
      now,
    )
    expect(p.hours[0]![0]).toBe(3)
    expect(p.hours[6]![23]).toBe(10)
    expect(p.hours.flat().reduce((a, b) => a + b)).toBe(13)
  })
  it('查询范围正好盖住七整天', () => {
    expect(weekRange(now)).toEqual({ start_timestamp: at(-7, 0), end_timestamp: at(0, 0) - 1 })
  })
  it('重模型只和自己的平均比，全站涨价结果不变', () => {
    const rows = [row(-1, 9, 90, 'small', 90), row(-1, 9, 10, 'big', 200)]
    expect(personOf('1', 'x', rows, now).heavy).toBeCloseTo(0.1)
    expect(
      personOf(
        '1',
        'x',
        rows.map((r) => ({ ...r, quota: r.quota * 7 })),
        now,
      ).heavy,
    ).toBeCloseTo(0.1)
    expect(personOf('1', 'x', [], now).heavy).toBe(0)
  })
})
describe('递进来的一周', () => {
  it('形状不对就整份不要', () => {
    expect(readWeek({ me: person('me'), friends: [person('a')] })).not.toBeNull()
    for (const bad of [
      null,
      {},
      { me: person('me') },
      { me: person('me'), friends: [person('me')] },
      { me: person('me', [[1]]), friends: [] },
      {
        me: person(
          'me',
          blank().map((d) => d.map(() => NaN)),
        ),
        friends: [],
      },
      {
        me: person(
          'me',
          blank().map((d) => d.map(() => -1)),
        ),
        friends: [],
      },
    ])
      expect(readWeek(bad)).toBeNull()
  })
  it('一个人也能开：空位有人补，补位的不混进真实用量', () => {
    const mine = blank()
    mine[2]![9] = 5
    const u = toUsage({ me: person('me', mine), friends: [] })
    expect(u.friends).toHaveLength(4)
    expect(riders(u).map((r) => r.id)).toEqual(['me'])
    expect(dayTraffic(u, 2).indexOf(1)).toBe(9)
    expect(Math.max(...dayTraffic(u, 3))).toBe(1) // 没用过的那天也有车
  })
  it('真朋友先挑习惯，刚上车没数据的拿剩下的', () => {
    const owl = blank().map((d) => d.map((_, h) => (h < 5 ? 8 : 0)))
    const u = toUsage({ me: person('me'), friends: [person('new'), person('owl', owl)] }),
      h = assignHabits(u.friends)
    expect(h.get('owl')).toBe('night')
    expect(new Set(h.values()).size).toBe(4)
    expect(u.friends[0]!.note).toBeTruthy()
  })
  it('用得多不会多给氮气', () => {
    const busy = toUsage({
        me: person('me'),
        friends: [
          person(
            'a',
            blank().map((d) => d.map(() => 9999)),
          ),
        ],
      }),
      a = new Sim(busy, 1),
      b = new Sim(demoUsage(), 1)
    for (let i = 0; i < 50; i++) a.liveRequest(busy.friends[0]!)
    expect(a.cansRemaining).toBe(b.cansRemaining)
  })
})
