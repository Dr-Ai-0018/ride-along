import { CFG, ROAD_HALF } from './config'
import { clamp } from './rng'
import { beside } from './traffic'
import { SIZE, type Rival, type Vehicle } from './types'
import { settle } from './rival'
import { achieve, addCombo, thread, award, worth } from './scoring'
import { die } from './ending'
import type { Sim } from './sim'

// 贴脸、撞飞、挨撞，还有和对手对撞。

/** 和一辆车挨得多近：漂移时车横着，沿车身取三段分别量，车尾扫到也算。 */
function reach(sim: Sim, o: Vehicle) {
  const z = SIZE[o.kind],
    { halfW, halfL } = CFG.car,
    flat = Math.abs(o.x - sim.x) - z.w - halfW,
    ds = Math.abs(o.s - sim.s)
  if (Math.abs(sim.yaw) < 0.15) return { gap: flat, touch: ds < z.l + halfL, tail: false }
  let gap = Infinity
  for (const c of [-1.25, 0, 1.25]) {
    const x = sim.x + Math.sin(sim.yaw) * c,
      s = sim.s - Math.cos(sim.yaw) * c
    if (Math.abs(o.s - s) < z.l + 0.9) gap = Math.min(gap, Math.abs(o.x - x) - z.w - 0.9)
  }
  return gap === Infinity
    ? { gap: flat, touch: false, tail: false }
    : { gap, touch: true, tail: flat > -0.12 || ds > z.l + halfL - 0.3 }
}

export function collide(sim: Sim) {
  const C = CFG,
    burst = sim.level('burst'),
    night = sim.level('night'),
    // 全程约四成是夜路，平均每级多拿约三成。
    extra = sim.isNight ? 0.5 : 0.2,
    heavy = sim.level('heavy')
  const wide = sim.boosting ? (sim.combos.has('推土机') ? 1.1 : 0.2) : 0
  for (const o of sim.vehicles) {
    if (o.fly) continue
    const z = SIZE[o.kind],
      { gap, touch, tail } = reach(sim, o),
      ds = o.s - sim.s,
      touchL = z.l + C.car.halfL
    if (o.rival && touch && gap < 0) {
      clash(sim, o, o.rival)
      if (sim.dead) return
      continue
    }
    if (touch && tail && gap < 0 && !(sim.boosting && (o.kind !== 'truck' || sim.rules.free))) {
      sweep(sim, o, -gap)
      continue
    }
    if (!o.rival && touch && gap < wide - 0.12) {
      const can = sim.boosting && (o.kind !== 'truck' || heavy > 0 || sim.rules.free)
      if (can || (sim.invulnerable > 0 && o.kind !== 'truck')) {
        smash(sim, o, can && !sim.safe, burst, heavy)
        continue
      }
      if (sim.invulnerable <= 0) hit(sim, o)
      if (sim.dead) return
      if (o.kind === 'truck') press(sim, o, touchL, z.w + C.car.halfW - 0.1)
      continue
    }
    if (o.wasAhead && ds < 0) {
      o.wasAhead = false
      if (!o.passed && !sim.closed && gap >= -0.12 && gap < C.combo.graze + (sim.boosting ? 0.35 : 0)) {
        o.passed = true
        sim.near++
        addCombo(sim, 1)
        const close = gap < 0.45
        // 被你贴着脸超过去，有人会按喇叭。
        if (close && !o.rival && sim.v - o.v > 14 && sim.whim() < 0.4)
          sim.events.push({ type: 'honk', side: Math.sign(o.x - sim.x) || 1 })
        let act = (close ? 1.6 : 1) * (1 + night * extra)
        if (o.kind === 'truck' && sim.combos.has('夜班货车')) act *= 3
        if (o.gold) {
          act *= C.gold.near
          sim.nitro = Math.min(C.nitro.max, sim.nitro + C.gold.nitro)
        }
        const pts = C.score.near * worth(sim, act)
        award(sim, 'near', pts, true)
        const gain = C.nitro.near * (close ? 1.4 : 1) * (night >= 2 ? 1 + extra / 2 : 1)
        if (!sim.boosting) sim.nitro = Math.min(C.nitro.max, sim.nitro + gain)
        else if (sim.combos.has('涡轮呼吸')) sim.nitro = Math.min(C.nitro.max, sim.nitro + gain * 1.5)
        sim.events.push({
          type: 'near',
          points: Math.round(pts),
          side: Math.sign(o.x - sim.x),
          close,
          gold: !!o.gold,
        })
        if (close) achieve(sim, 'night', (sim.quest?.got ?? 0) + 1)
        thread(sim, Math.sign(o.x - sim.x) || 1)
      }
    }
  }
}

/** 甩尾扫到旁边的车：不算撞车，把小车顶开；顶不动就把自己的车身碰正。 */
function sweep(sim: Sim, o: Vehicle, deep: number) {
  const dir = Math.sign(o.x - sim.x) || 1,
    to = o.x + dir * Math.min(deep, 0.2)
  if (o.kind !== 'truck' && Math.abs(to) < ROAD_HALF - 1.1 && !beside(sim, o, to)) o.x = to
  else {
    sim.yaw *= 0.7
    sim.x -= dir * Math.min(deep, 0.08)
  }
  if (sim.time > sim.tapAt) {
    sim.tapAt = sim.time + 0.5
    sim.events.push({ type: 'tap', side: dir })
  }
}

/** 撞飞；by 是谁撞的，默认是你。 */
export function launch(sim: Sim, o: Vehicle, by: { x: number; v: number } = sim) {
  const side = Math.sign(o.x - by.x) || 1,
    slow = o.kind === 'truck' && !sim.rules.free // 无限氮气里货车撞得多，往前飞远，别糊在镜头上
  o.fly = {
    vx: side * (5 + sim.rng() * 6),
    vy: slow ? 6 : 9 + sim.rng() * 4,
    y: 0,
    spin: side * (3 + sim.rng() * 4),
    rot: 0,
    t: 0,
  }
  o.v = by.v * (slow ? 0.75 : 1.05)
}
function smash(sim: Sim, o: Vehicle, scored: boolean, burst: number, heavy: number) {
  launch(sim, o)
  if (!scored || sim.closed) return
  if (!sim.closed) sim.smashed++
  achieve(sim, 'burst', ++sim.boostSmash)
  if (o.kind === 'truck') achieve(sim, 'heavy', (sim.quest?.got ?? 0) + 1)
  addCombo(sim, 1)
  const pts =
    CFG.score.smash *
    worth(
      sim,
      (burst ? burst + 1 : 1) *
        (o.kind === 'truck' ? (heavy >= 2 ? 4 : 2) : 1) *
        (o.gold ? CFG.gold.smash : 1),
    )
  award(sim, 'smash', pts, true)
  if (burst >= 2) sim.nitro = Math.min(CFG.nitro.max, sim.nitro + (burst === 3 ? 9 : 5))
  sim.events.push({ type: 'smash', points: Math.round(pts), x: o.x, s: o.s, kind: o.kind, gold: !!o.gold })
}

/**
 * 和对手撞上：比冲劲，车速加上横着撞过去的劲，谁大谁赢；输的掉一格，差得多掉两格。
 * 你和他一条规则，所以他别过来时迎上去、或者喷着氮气撞他，都能反过来伤他。
 */
function clash(sim: Sim, o: Vehicle, r: Rival) {
  const C = CFG.rival,
    ds = o.s - sim.s,
    dir = Math.sign(o.x - sim.x) || 1,
    long = SIZE.car.l + CFG.car.halfL,
    side = Math.abs(ds) < long - 0.9
  if (r.cool <= 0) {
    r.cool = 0.9
    const his =
        o.v +
        Math.max(0, r.move?.wind ? 0 : r.move?.kind === 'side' ? C.lunge : 0) * C.side -
        (r.drift ? C.slide.weak : 0),
      mine = sim.v + Math.max(0, sim.vx * dir) * C.side,
      diff = mine - his,
      braked = r.move?.kind === 'block' && r.move.wind <= 0 && ds > 0 && !side && !sim.boosting,
      won = braked && !sim.rules.tame ? -1 : diff > C.even ? 1 : diff < -C.even && !sim.rules.tame ? -1 : 0
    if (r.move) sim.lullAt = sim.time + sim.rules.lull
    r.move = null
    r.itch = 2.2 + sim.luck() * 1.5
    let points = 0
    if (won > 0) {
      r.hp -= diff > C.heavy ? 2 : 1
      r.stun = 0.9
      r.boosting = false
      addCombo(sim, 1)
      points = C.points2 * worth(sim)
      award(sim, 'clash', points, true)
      sim.nitro = Math.min(CFG.nitro.max, sim.nitro + 8)
    }
    sim.events.push({
      type: 'clash',
      won,
      points: Math.round(points),
      x: (o.x + sim.x) / 2,
      s: (o.s + sim.s) / 2,
      left: Math.max(0, r.hp),
      braked,
    })
    if (r.hp <= 0) {
      launch(sim, o)
      if (!sim.closed) sim.smashed++
      settle(sim, r, 'ko')
      return
    }
    // 两边都弹开，输的弹得远；给一口缓冲，免得弹到别的车上又挨一下。
    r.push = dir * (won > 0 ? 11 : 5)
    sim.vx = -dir * (won < 0 ? 8 : 3)
    if (won < 0 && sim.invulnerable <= 0) {
      const v = sim.v
      hit(sim, o, true)
      sim.v = ds < 0 && !side ? v + 3 : v * 0.78 // 从后面被怼是往前窜，从旁边被别是掉速
      if (sim.dead) return
    }
    sim.invulnerable = Math.max(sim.invulnerable, 0.7)
    if (!side && ds > 0) o.v = Math.max(o.v, sim.v + 5)
    if (!side && ds < 0) o.v = Math.min(o.v, sim.v - 4)
  }
  // 分开，谁也不穿谁；他那边有车就挪你。
  if (side) {
    const need = SIZE.car.w + CFG.car.halfW - Math.abs(o.x - sim.x),
      to = o.x + dir * Math.max(0, need),
      lim = ROAD_HALF - 1.1
    if (Math.abs(to) < lim && !beside(sim, o, to)) o.x = to
    else sim.x = clamp(sim.x - dir * Math.max(0, need), -lim, Math.max(lim, sim.x))
  } else if (ds > 0) {
    sim.s = Math.min(sim.s, Math.max(sim.s - 0.6, o.s - long))
    sim.v = Math.min(sim.v, o.v + 1)
  } else o.s = Math.min(o.s, sim.s - long)
}

/** 货车是实的：撞过之后也只能贴着它，不能从中间穿过去。 */
function press(sim: Sim, o: Vehicle, long: number, wide: number) {
  const ds = o.s - sim.s
  if (Math.abs(ds) > long - 1.6) {
    if (ds > 0) {
      sim.v = Math.min(sim.v, o.v)
      sim.s = Math.max(sim.s - 0.6, o.s - long)
    } else {
      o.v = Math.min(o.v, Math.max(0, sim.v))
      o.s = Math.max(o.s - 0.6, sim.s - long)
    }
    return
  }
  const side = Math.sign(sim.x - o.x) || 1,
    lim = ROAD_HALF - CFG.car.halfW - 0.15,
    x = o.x + side * wide
  sim.x = clamp(x, sim.x - 0.25, sim.x + 0.25)
  sim.vx = side * Math.max(1, sim.vx * side)
  if (Math.abs(x) > lim) sim.v = Math.min(sim.v, Math.max(0, o.v - 8)) // 被夹在护栏边，只能让它先过
  sim.x = clamp(sim.x, -lim, Math.max(lim, sim.x > lim ? lim + sim.rampWidth(sim.s) : lim))
}

function hit(sim: Sim, o: Vehicle, soft = false) {
  const { boosting } = sim,
    truck = o.kind === 'truck',
    why = soft
      ? 'rival'
      : truck
        ? 'truck'
        : sim.time - sim.spentAt < 1.5
          ? 'spent'
          : sim.time - sim.cutAt < 1.5
            ? 'cut'
            : 'plain',
    kept = sim.rules.free || (truck && boosting && sim.rules.keep)
  if (!sim.rules.free) sim.armor--
  sim.invulnerable = CFG.car.invulnerable
  sim.hurtUntil = sim.time + CFG.car.invulnerable
  sim.boosting = false
  const rear = o.s < sim.s && sim.v < o.v + 1
  sim.v = sim.v < 0 ? 2 : Math.min(sim.v, CFG.car.hitSpeed)
  sim.vx = -Math.sign(o.x - sim.x || 1) * 7
  if (soft) sim.boosting = false
  else if (rear) o.v = Math.max(0, o.v - 14)
  else if (o.kind !== 'truck') o.v += 14 // 顶出去一截；前面有车时跟车那段会拦住它
  if (kept) {
    // 简单档：喷着氮气撞货车，连击和奖金都留着
  } else if (sim.saves > 0 && sim.combo > 0) {
    sim.saves--
    sim.events.push({ type: 'saved' })
  } else {
    if (sim.potValue >= 1) sim.events.push({ type: 'lost', points: Math.round(sim.potValue) })
    sim.combo = 0
    sim.pot = 0
  }
  sim.events.push({ type: 'hit', armor: sim.armor, why, boosting, kept: kept && sim.combo > 0 })
  if (sim.armor <= 0) die(sim, 'crash')
}
