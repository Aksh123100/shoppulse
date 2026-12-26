// Works out where every customer sits. All units are CSS pixels, so the canvas,
// the HTML labels and the phone share one coordinate system.
import { STAGE_ORDER } from '../lib/stages'

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const LABEL_HEIGHT = 50

// Left to right follows a customer's life with the brand: new, growing, loyal, at risk, lost.
const WIDE = { new: [0.06, 0.3], growing: [0.17, 0.74], loyal: [0.41, 0.42], at_risk: [0.7, 0.58], churned: [0.92, 0.28] }
const TALL = { new: [0.5, 0.86], growing: [0.17, 0.8], loyal: [0.28, 0.27], at_risk: [0.73, 0.3], churned: [0.82, 0.8] }

export function clusterLayout(customers, rect) {
  const groups = Object.fromEntries(STAGE_ORDER.map(s => [s, []]))
  customers.forEach((c, i) => groups[c.stage]?.push(i))
  const present = STAGE_ORDER.filter(s => groups[s].length)

  const anchors = rect.width / rect.height > 1.15 ? WIDE : TALL
  const weight = present.reduce((sum, s) => sum + groups[s].length, 0) || 1
  // Area per customer is equal in every cluster, so a cluster's size is its head count.
  const k = Math.sqrt((rect.width * (rect.height - LABEL_HEIGHT) * 0.42) / (Math.PI * weight))

  const clusters = present.map(stage => ({
    stage,
    members: groups[stage],
    r: Math.max(k * Math.sqrt(groups[stage].length), 18),
    x: rect.x + anchors[stage][0] * rect.width,
    y: rect.y + anchors[stage][1] * rect.height,
  }))

  // Push overlapping clusters apart and keep them, with their labels, inside the frame.
  for (let pass = 0; pass < 120; pass++) {
    for (let a = 0; a < clusters.length; a++) {
      for (let b = a + 1; b < clusters.length; b++) {
        const A = clusters[a], B = clusters[b]
        const dx = B.x - A.x, dy = B.y - A.y
        const dist = Math.hypot(dx, dy) || 1
        const overlap = A.r + B.r + LABEL_HEIGHT * 0.85 - dist
        if (overlap > 0) {
          const px = (dx / dist) * overlap * 0.25, py = (dy / dist) * overlap * 0.25
          A.x -= px; A.y -= py; B.x += px; B.y += py
        }
      }
    }
    clusters.forEach(c => {
      c.x = clamp(c.x, rect.x + Math.max(c.r, 34), rect.x + rect.width - Math.max(c.r, 34))
      c.y = clamp(c.y, rect.y + c.r, rect.y + rect.height - c.r - LABEL_HEIGHT)
    })
  }
  return { clusters, spacing: k * Math.sqrt(Math.PI) }
}

// Customers arrive sorted by spend, so the biggest spenders sit at the centre of each cluster.
export function homePositions(count, layout) {
  const home = new Float32Array(count * 3)
  layout.clusters.forEach(({ members, x, y, r }) => {
    members.forEach((customer, order) => {
      const t = Math.sqrt((order + 0.5) / members.length)
      const angle = order * GOLDEN_ANGLE
      home[customer * 3] = x + Math.cos(angle) * t * r
      home[customer * 3 + 1] = y + Math.sin(angle) * t * r
      // Domed towards the viewer, so each cluster reads as a mound of beans
      home[customer * 3 + 2] = Math.sqrt(1 - t * t * 0.98) * r * 0.7 - r * 0.2
    })
  })
  return home
}

// Concentric rows of beans around the phone.
export function ringSlots(count, ring) {
  let gap = 25
  for (; gap > 7; gap -= 1) {
    const slots = fillRows(count, ring, gap)
    if (slots) return { slots, gap }
  }
  return { slots: fillRows(count, { ...ring, maxGrow: Infinity }, gap), gap }
}

function fillRows(count, { rx, ry, maxGrow }, gap) {
  const slots = []
  for (let row = 0; slots.length < count; row++) {
    const grow = row * gap
    if (grow > maxGrow) return null
    const a = rx + grow, b = ry + grow
    const perimeter = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
    const capacity = Math.floor(perimeter / gap)
    const n = Math.min(capacity, count - slots.length)
    for (let i = 0; i < n; i++) {
      slots.push({ angle: ((i + (row % 2) / 2) / n) * Math.PI * 2 - Math.PI / 2, a, b })
    }
  }
  return slots
}

const clamp = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))
