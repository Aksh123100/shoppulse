// The live map's simulation. It knows nothing about WebGL or canvas: renderers read its arrays.
//
// What each movement means:
//   drift speed       how recently the customer ordered (lost customers barely move)
//   leaving the map   this customer was selected by the agent's query
//   ring turning      the agent is working; it stops when the draft is ready
//   a pulse           this customer's message left, as reported by the backend
//   gold              this customer replied or ordered
import { GOLD, STAGES } from '../lib/stages'
import { clusterLayout, homePositions, ringSlots } from './layout'

const PULSE_SECONDS = 0.9
const FAILED_COLOR = '#5b4a40'

const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
const GOLD_RGB = rgb(GOLD)
const FAILED_RGB = rgb(FAILED_COLOR)
const STAGE_RGB = Object.fromEntries(Object.entries(STAGES).map(([k, v]) => [k, rgb(v.color)]))

// Fixed pseudo-random per customer, so the map looks the same on every visit
const noise = (i, salt) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return v - Math.floor(v)
}

export default class BeanField {
  constructor(customers, { reduced = false, intro = false } = {}) {
    this.reduced = reduced
    this.time = 0
    this.ringAngle = 0
    this.working = false
    this.selected = null   // Map: customer index -> slot in the ring
    this.highlight = null  // Set of customer indexes
    this.activity = new Map()
    this.pulses = []
    this.intro = intro && !reduced
    this.setCustomers(customers)
  }

  setCustomers(customers) {
    const previous = this.customers ? { index: this.index, pos: this.pos, size: this.size, color: this.color, glow: this.glow } : null
    const n = customers.length
    const maxSpend = Math.max(1, ...customers.map(c => c.spend))
    this.customers = customers
    this.index = new Map(customers.map((c, i) => [c.id, i]))
    this.count = n
    this.pos = new Float32Array(n * 3)
    this.rot = new Float32Array(n * 3)
    this.size = new Float32Array(n)
    this.color = new Float32Array(n * 3)
    this.glow = new Float32Array(n)
    this.weight = Float32Array.from(customers, c => 0.42 + 0.58 * Math.sqrt(c.spend / maxSpend))
    this.liveliness = Float32Array.from(customers, c => {
      if (!c.last_purchase_date) return 0.04
      const days = (Date.now() - new Date(`${c.last_purchase_date}Z`).getTime()) / 864e5
      return Math.max(0.04, 1 - days / 90)
    })
    this.fresh = !previous
    if (previous) {
      // Keep beans where they are, so a customer whose stage changed travels to the new cluster
      customers.forEach((c, i) => {
        const old = previous.index.get(c.id)
        if (old === undefined) return
        for (let a = 0; a < 3; a++) {
          this.pos[i * 3 + a] = previous.pos[old * 3 + a]
          this.color[i * 3 + a] = previous.color[old * 3 + a]
        }
        this.size[i] = previous.size[old]
        this.glow[i] = previous.glow[old]
      })
    }
    if (this.frame) this.resize(this.frame)
    if (this.selectedIds) this.select(this.selectedIds)
  }

  // frame: { width, height, map: rect for the clusters, ring: { x, y, rx, ry, maxGrow } }
  resize(frame) {
    this.frame = frame
    this.layout = clusterLayout(this.customers, frame.map)
    this.home = homePositions(this.count, this.layout)
    this.unit = Math.min(15, this.layout.spacing * 0.68)
    if (this.selectedIds) this.select(this.selectedIds)
    if (this.fresh) {
      this.fresh = false
      if (this.intro) this.gather()
      else this.settle()
    } else if (this.reduced) this.settle()
  }

  // Intro: everyone starts in one unsorted pile, then sorts into stages.
  gather() {
    const { map } = this.frame
    for (let i = 0; i < this.count; i++) {
      const angle = noise(i, 1) * Math.PI * 2, r = Math.sqrt(noise(i, 2)) * map.height * 0.2
      this.pos[i * 3] = map.x + map.width / 2 + Math.cos(angle) * r
      this.pos[i * 3 + 1] = map.y + map.height / 2 + Math.sin(angle) * r
      this.pos[i * 3 + 2] = noise(i, 3) * 120
      this.size[i] = 0
      this.color.set([0.28, 0.17, 0.1], i * 3)
    }
    this.introUntil = 1.6
  }

  select(ids) {
    this.selectedIds = ids
    if (!ids) {
      this.selected = null
      this.pulses = []
    } else if (this.frame) {
      const members = ids.map(id => this.index.get(id)).filter(i => i !== undefined)
      const { slots, gap } = ringSlots(members.length, this.frame.ring)
      this.ringUnit = Math.min(12, gap * 0.52)
      this.selected = new Map(members.map((i, n) => [i, { ...slots[n], order: n / members.length }]))
      this.selectedAt = this.time
    }
    if (this.reduced && this.frame) this.settle()
  }

  setHighlight(ids) {
    this.highlight = ids ? new Set(ids.map(id => this.index.get(id))) : null
    if (this.reduced && this.frame) this.settle()
  }

  // activity: Map of customer id -> { status, won }. Newly sent messages get a pulse.
  setActivity(activity, { animate = true } = {}) {
    let queued = 0
    activity.forEach((next, id) => {
      const before = this.activity.get(id)
      const left = next.status !== 'pending'
      const hadLeft = before && before.status !== 'pending'
      if (animate && !this.reduced && left && !hadLeft && this.selected?.has(this.index.get(id))) {
        this.pulses.push({ id, t: -0.012 * queued++ })
      }
    })
    this.activity = activity
    if (this.reduced && this.frame) this.settle()
  }

  get dispatching() {
    return this.selected && [...this.selected.keys()].some(i => this.activity.has(this.customers[i].id))
  }

  target(i, out) {
    const c = this.customers[i]
    const state = this.activity.get(c.id)
    const slot = this.selected?.get(i)
    const base = STAGE_RGB[c.stage] || STAGE_RGB.new
    let color = base, light = 1, glow = 0.5, size = this.weight[i] * this.unit

    if (slot) {
      const angle = slot.angle + this.ringAngle
      out.x = this.frame.ring.x + Math.cos(angle) * slot.a
      out.y = this.frame.ring.y + Math.sin(angle) * slot.b
      out.z = 40
      size = (0.62 + this.weight[i] * 0.38) * this.ringUnit
      if (this.dispatching && (!state || state.status === 'pending' || this.inFlight?.has(c.id))) {
        light = 0.4; glow = 0.1
      }
    } else {
      const drift = this.reduced ? 0 : this.liveliness[i] * this.unit * 0.42
      const phase = noise(i, 4) * 6.28
      const speed = 0.25 + this.liveliness[i] * 0.55
      out.x = this.home[i * 3] + Math.sin(this.time * speed + phase) * drift
      out.y = this.home[i * 3 + 1] + Math.cos(this.time * speed * 0.8 + phase * 1.7) * drift
      out.z = this.home[i * 3 + 2]
      if (this.selected) {
        light = 0.13; glow = 0; out.z -= 260
      } else if (this.highlight && !this.highlight.has(i)) {
        light = 0.3; glow = 0.05
      }
    }

    if (state?.won) {
      color = GOLD_RGB; glow = 1.5; size *= 1.35
      light = this.selected && !slot ? 0.35 : 1
    } else if (slot && state?.status === 'failed' && !this.inFlight?.has(c.id)) {
      color = FAILED_RGB; light = 1; glow = 0; size *= 0.7
    }
    out.color = color; out.light = light; out.glow = glow; out.size = size
  }

  step(dt) {
    this.time += dt
    if (this.working) this.ringAngle += dt * 0.12
    this.inFlight = new Set(this.pulses.filter(p => p.t < PULSE_SECONDS).map(p => p.id))
    this.pulses.forEach(p => { p.t += dt })
    this.pulses = this.pulses.filter(p => p.t < PULSE_SECONDS + 0.35)

    const holding = this.introUntil && this.time < 0.5
    const out = this.scratch || (this.scratch = {})
    for (let i = 0; i < this.count; i++) {
      this.target(i, out)
      const slot = this.selected?.get(i)
      // Beans leave the map one after another rather than as a block
      const waiting = slot && this.time - this.selectedAt < slot.order * 0.5
      const introWait = this.introUntil && this.time < 0.5 + noise(i, 6) * 0.5
      const ex = 1 - Math.exp(-dt * 3.4), ey = 1 - Math.exp(-dt * 4.6), fade = 1 - Math.exp(-dt * 6)
      if (!waiting && !introWait) {
        // x and y ease at different rates, which bends the path into an arc
        this.pos[i * 3] += (out.x - this.pos[i * 3]) * ex
        this.pos[i * 3 + 1] += (out.y - this.pos[i * 3 + 1]) * ey
        this.pos[i * 3 + 2] += (out.z - this.pos[i * 3 + 2]) * ex
      }
      this.size[i] += (out.size - this.size[i]) * fade
      if (!holding) {
        for (let a = 0; a < 3; a++) this.color[i * 3 + a] += (out.color[a] * out.light - this.color[i * 3 + a]) * fade
        this.glow[i] += (out.glow - this.glow[i]) * fade
      }
      this.spin(i)
    }
    this.pulses.forEach(p => {
      // The bean flares as its pulse lands, then eases back
      if (p.t >= PULSE_SECONDS) this.glow[this.index.get(p.id)] = 1.6 * (1 - (p.t - PULSE_SECONDS) / 0.35) + 0.4
    })
  }

  spin(i) {
    const t = this.reduced ? 0 : this.time * (0.1 + this.liveliness[i] * 0.4)
    this.rot[i * 3] = (noise(i, 7) - 0.5) * 1.1 + Math.sin(t + noise(i, 8) * 6) * 0.25
    this.rot[i * 3 + 1] = (noise(i, 9) - 0.5) * 1.1 + Math.cos(t + noise(i, 10) * 6) * 0.25
    this.rot[i * 3 + 2] = noise(i, 11) * Math.PI * 2
  }

  // Jump straight to the final state (reduced motion, and returning visits)
  settle() {
    const out = {}
    this.inFlight = null
    for (let i = 0; i < this.count; i++) {
      this.target(i, out)
      this.pos.set([out.x, out.y, out.z], i * 3)
      this.size[i] = out.size
      this.color.set(out.color.map(v => v * out.light), i * 3)
      this.glow[i] = out.glow
      this.spin(i)
    }
  }

  // Positions of pulses currently in the air: x, y, z, strength
  livePulses() {
    const { ring } = this.frame
    return this.pulses.filter(p => p.t > 0 && p.t < PULSE_SECONDS).map(p => {
      const i = this.index.get(p.id)
      const t = p.t / PULSE_SECONDS
      const e = t * t * (3 - 2 * t)
      return [
        ring.x + (this.pos[i * 3] - ring.x) * e,
        ring.y + (this.pos[i * 3 + 1] - ring.y) * e,
        this.pos[i * 3 + 2] * e + Math.sin(e * Math.PI) * 60,
        Math.sin(t * Math.PI) * 0.6 + 0.4,
      ]
    })
  }

  // The camera sits this far from the z = 0 plane; both renderers project with it.
  get cameraDistance() { return this.frame.height * 1.6 }

  project(i) {
    const d = this.cameraDistance
    const s = d / (d - this.pos[i * 3 + 2])
    const cx = this.frame.width / 2, cy = this.frame.height / 2
    return { x: cx + (this.pos[i * 3] - cx) * s, y: cy + (this.pos[i * 3 + 1] - cy) * s, scale: s }
  }

  pick(x, y) {
    let best = -1, bestDistance = Infinity
    for (let i = 0; i < this.count; i++) {
      if (this.selected && !this.selected.has(i)) continue
      const p = this.project(i)
      const distance = Math.hypot(p.x - x, p.y - y)
      if (distance < Math.max(this.size[i] * p.scale + 4, 11) && distance < bestDistance) {
        best = i; bestDistance = distance
      }
    }
    return best
  }
}
