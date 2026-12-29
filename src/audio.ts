import type { GameEvent } from './game/types'
import { SUNRISE, SUNSET } from './game/daylight'
import { clamp } from './game/rng'
import { sandNear } from './game/storm'
import { live, useGame } from './session'

/** 声音全部现场合成，不带音频文件。浏览器要求用户先操作一次才能出声。 */
class Sound {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private engine!: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode }
  private wind!: { f: BiquadFilterNode; g: GainNode }
  private noise!: AudioBuffer
  private skid!: { f: BiquadFilterNode; g: GainNode }
  private rain!: { f: BiquadFilterNode; g: GainNode }
  private tyre!: { f: BiquadFilterNode; g: GainNode }
  private sand!: { f: BiquadFilterNode; g: GainNode }
  private grit!: { f: BiquadFilterNode; g: GainNode }
  private hum!: GainNode
  private birds!: GainNode
  private chirpAt = 0
  private pulse = 0
  private thunder = 0
  private seam = 0
  private echo!: GainNode
  private beep = 0
  private beat = 0
  private step = 0
  private timer = 0
  start() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    // 有的浏览器或设备开不了声音，那就安静地玩，不能因此开不了局。
    let c: AudioContext
    try {
      c = new AudioContext()
    } catch {
      return
    }
    this.ctx = c
    this.thunder = live.thunder
    this.master = c.createGain()
    this.master.gain.value = 0
    const comp = c.createDynamicsCompressor()
    this.master.connect(comp).connect(c.destination)
    // 隧道回声：短延迟反馈，只在隧道里打开。
    const wet = c.createDelay(1),
      back = c.createGain(),
      dull = c.createBiquadFilter()
    wet.delayTime.value = 0.13
    back.gain.value = 0.48
    dull.type = 'lowpass'
    dull.frequency.value = 1700
    this.echo = c.createGain()
    this.echo.gain.value = 0
    this.master.connect(this.echo).connect(wet).connect(dull).connect(comp)
    dull.connect(back).connect(wet)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const loop = (type: BiquadFilterType, freq: number, gain: number) => {
      const s = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain()
      s.buffer = this.noise
      s.loop = true
      f.type = type
      f.frequency.value = freq
      g.gain.value = gain
      s.connect(f).connect(g).connect(this.master)
      s.start()
      return { f, g }
    }
    this.hum = loop('lowpass', 180, 0).g
    this.birds = c.createGain()
    this.birds.gain.value = 0
    this.birds.connect(this.master)
    this.rain = loop('highpass', 5200, 0.022)
    this.wind = loop('bandpass', 500, 0.03)
    this.tyre = loop('lowpass', 500, 0)
    this.skid = loop('bandpass', 2000, 0)
    this.skid.f.Q.value = 5
    this.sand = loop('bandpass', 260, 0)
    this.sand.f.Q.value = 0.6
    this.grit = loop('highpass', 3800, 0)
    const a = c.createOscillator(),
      b = c.createOscillator(),
      f = c.createBiquadFilter(),
      g = c.createGain()
    a.type = 'sawtooth'
    b.type = 'triangle'
    f.type = 'lowpass'
    g.gain.value = 0
    a.connect(f)
    b.connect(f)
    f.connect(g).connect(this.master)
    a.start()
    b.start()
    this.engine = { a, b, f, g }
    this.beat = c.currentTime + 0.1
    this.timer = window.setInterval(() => this.tick(), 40)
    live.listeners.add((e) => this.on(e))
  }
  get running() {
    return this.timer > 0
  }
  private tone(
    freq: number,
    len: number,
    vol: number,
    type: OscillatorType = 'sine',
    to = freq,
    at = 0,
    output = this.master,
  ) {
    const c = this.ctx!,
      t = Math.max(c.currentTime, at),
      o = c.createOscillator(),
      g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(output)
    o.start(t)
    o.stop(t + len + 0.02)
  }
  private hiss(freq: number, to: number, len: number, vol: number, pan = 0, at = 0) {
    const c = this.ctx!,
      t = Math.max(c.currentTime, at),
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain(),
      p = c.createStereoPanner()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.Q.value = 0.8
    f.frequency.setValueAtTime(freq, t)
    f.frequency.exponentialRampToValueAtTime(to, t + len)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    p.pan.value = pan
    s.connect(f).connect(g).connect(p).connect(this.master)
    s.start(t, Math.random())
    s.stop(t + len)
  }
  private tick() {
    const c = this.ctx!,
      { phase, paused, muted } = useGame.getState(),
      s = live.sim,
      t = c.currentTime,
      on = (phase === 'run' || phase === 'station') && !paused && live.flow > 0.2, // 世界停住时发动机和风声收掉，只留音乐
      set = (p: AudioParam, v: number, k = 0.08) => p.setTargetAtTime(v, t, k)
    set(this.master.gain, muted || document.hidden || paused ? 0 : 0.7)
    // 沙暴：越近风声越沉越响，细沙打在车身上沙沙响；被吞之后发动机都闷住。
    const near = on ? sandNear(s) * (s.inTunnel ? 0.4 : 1) : 0,
      gulp = on ? s.engulf : 0,
      howl = 0.75 + 0.25 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1)
    set(this.sand.f.frequency, 210 + 190 * near * howl + 160 * gulp, 0.2)
    set(this.sand.g.gain, (near ** 1.6 * 0.3 + gulp * 0.3) * howl, 0.15)
    set(this.grit.g.gain, near ** 2.2 * 0.035 + gulp * 0.06, 0.12)
    if (near > 0.55 && t > this.pulse) {
      this.pulse = t + 1.05 - (near - 0.55) * 0.75 - gulp * 0.2
      const vol = 0.14 + (near - 0.55) * 0.4
      this.tone(62, 0.13, vol, 'sine', 40)
      this.tone(54, 0.15, vol * 0.7, 'sine', 36, t + 0.17)
    }
    const electric = s.vehicle === 'electric'
    const wave = electric ? 'sine' : 'sawtooth'
    if (this.engine.a.type !== wave) this.engine.a.type = wave
    if (electric) {
      const speed = Math.abs(s.v)
      const pitch = Math.min(720, 95 + speed * 6.5) * (1 + 0.24 * s.power)
      const volume = 0.017 + 0.026 * Math.abs(s.power)
      set(this.engine.a.frequency, pitch)
      set(this.engine.b.frequency, pitch * 0.501)
      set(this.engine.f.frequency, (pitch + 110) * (1 - 0.5 * gulp))
      set(this.engine.g.gain, on ? volume * Math.min(1, speed / 8) : 0.005)
    } else {
      const rpm = 40 + s.rpm * 62 + Math.max(0, s.gear) * 4 + (s.boosting ? 34 : 0)
      set(this.engine.a.frequency, rpm)
      set(this.engine.b.frequency, rpm * 0.5)
      set(this.engine.f.frequency, (240 + Math.abs(s.v) * 7 + (s.boosting ? 900 : 0)) * (1 - 0.5 * gulp))
      set(this.engine.g.gain, on ? (s.boosting ? 0.13 : 0.075) : 0.012)
    }
    set(this.wind.f.frequency, 260 + Math.abs(s.v) * 20)
    const gust = Math.min(1.15, Math.abs(s.v) / 80)
    set(this.wind.g.gain, on ? 0.012 + gust ** 2.6 * 0.24 : 0.012)
    // 进隧道雨声断掉、回声起来；坐在车里外面的声音闷一层。
    const inside = on && useGame.getState().view === 'cabin'
    const light = clamp(Math.min(s.clock - SUNRISE, SUNSET + 0.5 - s.clock) * 2, 0, 1)
    set(this.hum.gain, on ? 0.055 * (1 - 0.85 * light) : 0, 0.5)
    // 单独收鸟声，进隧道时连已经排好的尾音一起淡出。
    const quiet =
      on && !muted && !document.hidden && !s.inTunnel && !s.sky.rain && !s.sky.flake && !near && !gulp
    set(this.birds.gain, quiet ? light * (inside ? 0.4 : 1) : 0, 0.03)
    if (quiet && light > 0.2 && t >= this.chirpAt) {
      this.chirpAt = t + 9 + Math.random() * 14
      const f = 1850 + Math.random() * 550
      this.tone(f, 0.12, 0.012, 'sine', f * 1.38, t, this.birds)
      this.tone(f * 1.25, 0.16, 0.008, 'sine', f * 0.9, t + 0.16, this.birds)
    }
    set(this.echo.gain, on && s.inTunnel ? 0.55 : 0, 0.15)
    set(this.rain.g.gain, s.inTunnel ? 0 : (inside ? 0.024 : 0.042) * s.sky.rain, 0.1)
    set(this.rain.f.frequency, inside ? 2600 : 5200)
    // 漂移和急刹的胎噪；倒车有滴滴声。
    set(
      this.skid.g.gain,
      on && s.v > 4 && (s.drift || s.handbrake) ? (s.drift ? 0.2 : 0.12) : on ? Math.abs(s.tail) * 0.16 : 0,
      0.04,
    )
    // 胎噪跟着路面变：干路低沉，湿路哗哗响，雪地闷而沙。
    const wet = s.inTunnel ? 0.1 : s.sky.wet * (1 - s.sky.snow),
      snow = s.inTunnel ? 0 : s.sky.snow,
      roll = Math.min(1, Math.abs(s.v) / 60)
    set(this.tyre.f.frequency, (420 + wet * 2600) * (1 - snow * 0.55), 0.2)
    set(this.tyre.g.gain, on ? roll * (0.05 + snow * 0.09 - wet * 0.012) * (inside ? 0.6 : 1) : 0, 0.1)
    // 雪和水里打滑不尖叫。
    set(this.skid.f.frequency, (1500 + s.v * 16) * (1 - snow * 0.6 - wet * 0.15))
    // 闪电之后隔一会儿才是雷声。
    if (live.thunder !== this.thunder) {
      this.thunder = live.thunder
      this.hiss(150, 45, 2.8, s.inTunnel ? 0.12 : 0.55, 0, t + 0.5)
    }
    const joint = s.themeHere === 'bridge' ? Math.floor((s.s - 15) / 30) : this.seam
    if (joint !== this.seam) {
      this.seam = joint
      if (on) this.tone(74, 0.09, 0.09, 'sine', 48)
    }
    if (on && s.v < -0.5 && t > this.beep) {
      this.beep = t + 0.7
      this.tone(980, 0.22, 0.05, 'square')
    }
    if (this.beat < t - 0.5) this.beat = t
    // 低音和琶音跟着连击一层层加上来。
    while (this.beat < t + 0.12) {
      const n = this.step++,
        bar = Math.floor(n / 16) % 4,
        root = [55, 43.65, 65.41, 49][bar]!,
        minor = [0, 3, 7, 10, 12, 15, 19, 22],
        hot = on ? s.combo : 0
      if (on || phase === 'station') {
        if (n % 4 === 0) this.tone(root, 0.24, 0.13, 'triangle', root, this.beat)
        if (hot >= 3 && n % 4 === 2) this.hiss(7000, 8000, 0.05, 0.05, 0, this.beat)
        if (hot >= 6 && n % 8 === 0) this.tone(120, 0.16, 0.22, 'sine', 42, this.beat)
        if (hot >= 10 || phase === 'station')
          this.tone(
            root * 4 * 2 ** (minor[(n * 5) % (hot > 18 ? 8 : 5)]! / 12),
            0.17,
            0.03,
            'square',
            undefined,
            this.beat,
          )
      }
      this.beat += 60 / 104 / 4
    }
  }
  private on(e: GameEvent) {
    if (!this.ctx) return
    const n = live.sim.combo
    if (e.type === 'near') {
      this.hiss(1800, 420, 0.28, 0.3, e.side * 0.8)
      this.tone(440 * 2 ** (Math.min(24, n) / 12), 0.12, 0.05, 'triangle')
    }
    const t = this.ctx.currentTime,
      bells = (base: number, steps: number[], gap: number, vol: number) =>
        steps.forEach((k, i) =>
          this.tone(base * 2 ** (k / 12), 0.22, vol, 'triangle', undefined, t + i * gap),
        )
    if (e.type === 'sunrise' && !useGame.getState().muted) {
      const chord = [261.63, 329.63, 392, 587.33]
      chord.forEach((f, i) => this.tone(f, 1.65, 0.09, 'sine', f, t + i * 0.095))
    }
    // 逢五一声轻铃，连得越长音越高
    if (e.type === 'mark') this.tone(520 * 2 ** (Math.min(e.combo, 100) / 60), 0.16, 0.05, 'sine')
    if (e.type === 'tier') {
      bells(330 * 2 ** (e.tier / 6), [0, 7, 12, 19], 0.05, 0.1)
      this.tone(60, 0.5, 0.3, 'sine', 34)
    }
    // 入账像硬币落进盘子，奖金越多落得越久。
    if (e.type === 'bank')
      bells(
        988,
        Array.from(
          { length: Math.min(14, 4 + Math.floor(Math.log2(1 + e.points / 100))) },
          (_, i) => [0, 5, 0, 7, 12][i % 5]!,
        ),
        0.05,
        0.05,
      )
    if (e.type === 'launch') this.tone(190, 0.28, 0.07, 'sine', 350 + e.charge * 160)
    if (e.type === 'shift') {
      this.hiss(700, 260, 0.09, 0.3)
      if (e.perfect) {
        this.hiss(2600, 900, 0.22, 0.3)
        bells(740, [0, 7], 0.05, 0.07)
      }
    }
    if (e.type === 'scrape') {
      this.hiss(2600, 1300, 0.7, 0.6, e.side * 0.7)
      this.hiss(420, 200, 0.5, 0.4, e.side * 0.7)
    }
    if (e.type === 'drift' && e.exit) {
      this.hiss(400, 2600, 0.5, 0.35)
      bells(659, [0, 7, 12], 0.05, 0.08)
    }
    if (e.type === 'grind')
      for (let i = 0; i < 6; i++) this.hiss(1500 + (i % 2) * 900, 700, 0.05, 0.5, 0, t + i * 0.045)
    if (e.type === 'rival') {
      if (e.stage === 'coming') {
        this.hiss(180, 1400, 1.6, 0.5, -0.4)
        this.tone(70, 1.5, 0.16, 'sawtooth', 190)
      }
      if (e.stage === 'race') bells(440, [0, 0, 12], 0.16, 0.1)
      if (e.stage === 'win' || e.stage === 'ko') bells(659, [0, 4, 7, 12, 16, 12, 16, 19], 0.07, 0.1)
      if (e.stage === 'lose') this.tone(330, 0.7, 0.12, 'triangle', 147)
    }
    // 他要动手：先轰一脚油门，再听见轮胎一响。
    if (e.type === 'windup') {
      this.tone(110, 0.45, 0.17, 'sawtooth', 340)
      this.hiss(1900, 2700, 0.35, 0.22, e.side * 0.8)
    }
    if (e.type === 'pincer' || e.type === 'box')
      for (const side of [-0.8, 0.8]) {
        this.tone(110, 0.6, 0.12, 'sawtooth', 380)
        this.hiss(1900, 2700, 0.45, 0.18, side)
      }
    if (e.type === 'sandwich') {
      this.hiss(3400, 900, 0.4, 0.65)
      this.tone(170, 0.28, 0.4, 'square', 40)
      bells(523, [0, 7, 12, 16], 0.05, 0.09)
    }
    if (e.type === 'clash') {
      this.hiss(3400, 900, 0.32, 0.65)
      this.tone(e.won > 0 ? 190 : 120, 0.22, 0.4, 'square', 44)
      if (e.won > 0) bells(523, [0, 7, 12], 0.05, 0.09)
    }
    if (e.type === 'tap') this.hiss(2400, 1100, 0.14, 0.3, e.side * 0.7)
    if (e.type === 'swallow') {
      this.hiss(700, 130, 2.4, 0.7)
      this.tone(80, 1.4, 0.3, 'sine', 30)
    }
    if (e.type === 'escape') {
      this.hiss(220, 3400, 0.8, 0.4)
      bells(523, [0, 7, 12, 19, 24], 0.06, 0.1)
    }
    if (e.type === 'honk') for (const f of [392, 494]) this.tone(f, 0.38, 0.045, 'square', f * 0.94, t + 0.12)
    if (e.type === 'quest') bells(587, [0, 4, 7, 12, 7, 12, 16], 0.07, 0.09)
    if (e.type === 'thread') {
      this.hiss(3200, 500, 0.3, 0.35, -0.9)
      this.hiss(3200, 500, 0.3, 0.35, 0.9, t + 0.07)
      bells(880, [0, 12], 0.07, 0.08)
    }
    if (e.type === 'goldAhead') bells(1319, [0, 4, 7, 4, 0], 0.13, 0.03)
    if (e.type === 'lost') this.tone(300, 0.5, 0.12, 'triangle', 90)
    if ((e.type === 'near' || e.type === 'smash') && e.gold)
      bells(1175, [0, 4, 7, 12, 16, 19, 24], 0.045, 0.08)
    if (e.type === 'smash') {
      this.hiss(900, 120, 0.4, 0.8)
      this.tone(130, 0.3, 0.4, 'square', 36)
    }
    // 对手撞飞别人，隔着一段路听见一声闷响。
    if (e.type === 'bash' && Math.abs(e.s - live.sim.s) < 60) this.hiss(420, 90, 0.3, 0.3)
    if (e.type === 'hit') {
      this.hiss(500, 80, 0.6, 1)
      this.tone(90, 0.5, 0.5, 'sawtooth', 28)
    }
    if (e.type === 'empty') {
      this.hiss(2600, 260, 0.55, 0.34)
      this.tone(210, 0.35, 0.09, 'triangle', 70)
    }
    if (e.type === 'boost') {
      this.hiss(300, 3200, 0.7, 0.45)
      this.tone(80, 0.6, 0.2, 'sawtooth', 320)
    }
    if (e.type === 'can' || e.type === 'repair')
      [0, 4, 7, 12].forEach((k, i) =>
        this.tone(523 * 2 ** (k / 12), 0.2, 0.08, 'triangle', undefined, this.ctx!.currentTime + i * 0.055),
      )
    if (e.type === 'delivery') this.hiss(400, 1600, 0.9, 0.12)
    if (e.type === 'dead') this.tone(220, 1.2, 0.25, 'sawtooth', 40)
    if (e.type === 'dayEnd')
      [0, 7, 12, 16].forEach((k, i) =>
        this.tone(392 * 2 ** (k / 12), 0.35, 0.07, 'triangle', undefined, this.ctx!.currentTime + i * 0.09),
      )
  }
}
export const sound = new Sound()
