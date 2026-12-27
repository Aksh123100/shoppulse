import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useReducedMotion } from 'motion/react'
import { STAGES } from '../lib/stages'
import { daysSince } from '../lib/utils'
import BeanField from './BeanField'
import { create2DRenderer } from './render2d'

const RUPEES = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const STATUS_TEXT = {
  pending: 'Message waiting', sent: 'Message sent', delivered: 'Delivered', failed: 'Could not be delivered',
  opened: 'Opened the message', clicked: 'Tapped the link', purchased: 'Placed an order',
}

function hasWebGL() {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(context)
  } catch {
    return false
  }
}

/**
 * The live customer map. Draws with three.js on larger screens and a flat canvas on
 * phones, when `flat` is set, or whenever WebGL is unavailable.
 *
 * insetTop: pixels at the top of the frame that the heading covers
 * phone:    { width, height } of the element placed in the middle of the ring
 */
export default function CustomerMap({
  customers, selectedIds, highlightIds, activity, working, flat, intro, insetTop = 0, phone, children, onRenderer,
}) {
  const host = useRef(null)
  const engine = useRef(null)
  const reduced = useReducedMotion()
  const [labels, setLabels] = useState([])
  const [hover, setHover] = useState(null)
  const [center, setCenter] = useState(null)
  const latest = useRef({})
  latest.current = { insetTop, phone, activity, flat }

  useLayoutEffect(() => {
    const el = host.current
    const field = new BeanField(customers, { reduced, intro })
    let renderer, canvas, frameId = 0, last = 0, visible = true, disposed = false, dpr = 1
    let slow = 0

    const measure = () => {
      const { width, height } = el.getBoundingClientRect()
      if (!width || !height) return
      const { insetTop: top, phone: p, flat: isFlat } = latest.current
      const margin = isFlat ? 10 : 28
      const free = height - top
      const ry = p.height / 2 + 34, rx = Math.max(p.width / 2 + 62, ry * 0.94)
      const ringY = top + free / 2
      field.resize({
        width, height,
        map: { x: margin, y: top + 8, width: width - margin * 2, height: free - 16 },
        ring: { x: width / 2, y: ringY, rx, ry, maxGrow: Math.max(20, Math.min(free / 2 - ry, width / 2 - rx) - 12) },
      })
      dpr = Math.min(window.devicePixelRatio || 1, slow > 1 ? 1 : 2)
      renderer?.resize(width, height, dpr)
      setLabels(field.layout.clusters.map(c => ({ stage: c.stage, count: c.members.length, x: c.x, y: c.y + c.r })))
      setCenter({ x: width / 2, y: ringY })
      invalidate()
    }

    const tick = (now) => {
      frameId = 0
      if (!visible || disposed || !renderer || !field.frame) return
      const elapsed = last ? (now - last) / 1000 : 0.016
      last = now
      if (!reduced) {
        field.step(Math.min(elapsed, 0.1))
        // On slow graphics hardware, trade sharpness for smoothness once
        if (elapsed > 0.05 && slow < 2 && dpr > 1 && ++slow > 1) measure()
      }
      renderer.draw()
      if (!reduced) frameId = requestAnimationFrame(tick)
    }
    const invalidate = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(tick) }

    const mount = (create) => {
      canvas?.remove()
      canvas = document.createElement('canvas')
      canvas.className = 'absolute inset-0 w-full h-full'
      canvas.setAttribute('aria-hidden', 'true')
      el.prepend(canvas)
      renderer = create(canvas, field)
      onRenderer?.(renderer.kind)
      measure()
    }
    const use2D = () => { renderer?.dispose(); mount(create2DRenderer) }

    if (flat || !hasWebGL()) use2D()
    else {
      measure()
      import('./render3d').then(({ create3DRenderer }) => {
        if (disposed) return
        try {
          mount(create3DRenderer)
          canvas.addEventListener('webglcontextlost', () => { if (!disposed) use2D() }, { once: true })
        } catch {
          use2D()
        }
      }, () => { if (!disposed) use2D() })
    }

    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(el)
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      last = 0
      if (visible) invalidate()
    })
    visibility.observe(el)

    engine.current = { field, invalidate, measure }
    return () => {
      disposed = true
      cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      visibility.disconnect()
      renderer?.dispose()
      canvas?.remove()
      engine.current = null
    }
    // The field outlives data changes; those are applied by the effects below.
  }, [flat, reduced])

  const update = (change) => {
    if (!engine.current) return
    change(engine.current.field)
    engine.current.invalidate()
  }
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    update(f => f.setCustomers(customers))
    engine.current?.measure()
  }, [customers])
  useEffect(() => engine.current?.measure(), [insetTop, phone.width, phone.height])
  useEffect(() => update(f => { f.working = working }), [working, flat, reduced])
  // Activity already known when a campaign is opened should not replay its pulses
  const shownFor = useRef(null)
  useEffect(() => {
    update(f => f.select(selectedIds))
    setHover(null)
  }, [selectedIds, flat, reduced])
  useEffect(() => {
    update(f => f.setActivity(activity, { animate: shownFor.current === selectedIds }))
    shownFor.current = selectedIds
  }, [activity, selectedIds, flat, reduced])
  useEffect(() => update(f => f.setHighlight(highlightIds)), [highlightIds, flat, reduced])

  const onPointer = (event) => {
    const field = engine.current?.field
    if (!field?.frame) return
    const box = host.current.getBoundingClientRect()
    const i = field.pick(event.clientX - box.left, event.clientY - box.top)
    if (i < 0) return setHover(null)
    const { x, y } = field.project(i)
    setHover({ customer: field.customers[i], x, y, width: box.width })
  }

  const summary = useMemo(() => (
    `Map of ${customers.length} customers. ${labels.map(l => `${STAGES[l.stage].label}: ${l.count}`).join(', ')}.`
  ), [customers.length, labels])

  return (
    <div
      ref={host}
      className="absolute inset-0 overflow-hidden"
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null) }}
    >
      <p className="sr-only">{summary}</p>
      <ul className={`transition-opacity duration-300 ${selectedIds ? 'opacity-0 invisible' : ''}`}>
        {labels.map(l => (
          <li key={l.stage} className="absolute -translate-x-1/2 text-center" style={{ left: l.x, top: l.y + 4 }}>
            <Link to={`/customers?stage=${l.stage}`} className="block px-2 rounded-md whitespace-nowrap leading-none hover:underline underline-offset-4">
              <span className="font-display text-2xl md:text-[28px]" style={{ color: STAGES[l.stage].color }}>{l.count}</span>
              <span className="ml-1.5 text-sm md:text-base text-cream">{STAGES[l.stage].label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {selectedIds && center && (
        <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: center.x, top: center.y }}>{children}</div>
      )}
      {hover && <Tooltip {...hover} state={activity.get(hover.customer.id)} />}
    </div>
  )
}

function Tooltip({ customer: c, x, y, width, state }) {
  const days = daysSince(c.last_purchase_date)
  const flip = x > width - 230
  return (
    <div
      className="absolute z-20 w-52 pointer-events-none rounded-lg bg-cream text-roast-900 px-3.5 py-2.5 text-sm shadow-xl shadow-black/50"
      style={{ left: flip ? x - 222 : x + 14, top: Math.max(8, y - 34) }}
    >
      <p className="font-semibold leading-tight">{c.name}</p>
      <p className="text-roast-600">{STAGES[c.stage].label}, {RUPEES.format(c.spend)} spent</p>
      <p className="text-roast-600">{c.orders} orders{days !== null && `, last ${days} days ago`}</p>
      {state && <p className="font-semibold mt-1">{state.won ? state.wonText : STATUS_TEXT[state.status]}</p>}
    </div>
  )
}
