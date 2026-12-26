import { useId } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { formatRupees } from '../lib/utils'
import { POUR, QUICK } from '../lib/motion'

// Bottom of the glass first. The largest opportunity is the espresso at the bottom.
export const LAYERS = [
  { fill: '#8a4a1c', text: '#FEF9F3' },
  { fill: '#c98a3a', text: '#1a0f08' },
  { fill: '#e6bf7c', text: '#1a0f08' },
  { fill: '#f6e6cb', text: '#1a0f08' },
]
export const layerFor = (index) => LAYERS[Math.min(index, LAYERS.length - 1)]

const TOP = 96       // y where a full glass is filled to
const BOTTOM = 330
const MIN_LAYER = 20 // keeps a tiny opportunity visible
const GLASS = 'M52 66 H248 L228 318 Q227 332 212 332 H88 Q73 332 72 318 Z'

function layout(opportunities) {
  const total = opportunities.reduce((sum, o) => sum + (o.revenue_at_stake || 0), 0)
  const space = BOTTOM - TOP
  if (!total) return []
  const spare = space - MIN_LAYER * opportunities.length
  let y = BOTTOM
  return opportunities.map((opp, index) => {
    const height = MIN_LAYER + spare * ((opp.revenue_at_stake || 0) / total)
    y -= height
    return { opp, index, y, height }
  })
}

const layerPath = (y) =>
  `M40 ${y} C80 ${y - 5} 110 ${y + 5} 150 ${y} S220 ${y - 5} 260 ${y} V340 H40 Z`

export default function RevenueCup({ opportunities, activeId, onHover }) {
  const id = useId()
  const reduced = useReducedMotion()
  const layers = layout(opportunities)
  const summary = opportunities
    .map(o => `${o.title}: ${formatRupees(o.revenue_at_stake || 0)}`)
    .join('. ')

  return (
    <div className="relative">
      <div className="warm-glow absolute -inset-10" aria-hidden="true" />
      <svg viewBox="0 0 300 344" className="relative w-full h-auto overflow-visible" role="img" aria-label={`Revenue at stake by opportunity. ${summary}`}>
        <defs>
          <clipPath id={`${id}-glass`}><path d={GLASS} /></clipPath>
          <clipPath id={`${id}-level`}>
            <motion.rect
              x="0" width="300" height="300"
              initial={reduced ? false : { y: BOTTOM + 10 }}
              animate={{ y: TOP - 10 }}
              transition={{ ...POUR, delay: 0.15 }}
            />
          </clipPath>
          <filter id={`${id}-soft`} x="-50%" y="-20%" width="200%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        <g stroke="#f7e8d0" strokeWidth="7" strokeLinecap="round" fill="none" filter={`url(#${id}-soft)`} aria-hidden="true">
          <path className="steam" d="M118 62 C104 46 132 38 118 18" />
          <path className="steam" style={{ animationDelay: '-2s' }} d="M150 58 C136 40 166 32 150 10" />
          <path className="steam" style={{ animationDelay: '-4s' }} d="M182 62 C168 46 196 38 182 18" />
        </g>

        <path d={GLASS} fill="#2e1c11" />

        {!reduced && layers.length > 0 && (
          <motion.rect
            x="147" y="0" width="6" height="326" rx="3" fill="#8a4a1c"
            initial={{ scaleY: 0, opacity: 1 }}
            animate={{ scaleY: [0, 1, 1], opacity: [1, 1, 0] }}
            transition={{ duration: 1.1, times: [0, 0.2, 1], ease: 'easeIn' }}
            style={{ originY: 0 }}
          />
        )}

        <g clipPath={`url(#${id}-glass)`}>
          <g clipPath={`url(#${id}-level)`}>
            {/* Top layer first, so each lower layer covers the one above it */}
            {[...layers].reverse().map(({ opp, index, y, height }) => (
              <motion.g
                key={opp.id}
                initial={false}
                animate={{ opacity: activeId && activeId !== opp.id ? 0.35 : 1 }}
                transition={QUICK}
                onPointerEnter={() => onHover?.(opp.id)}
                onPointerLeave={() => onHover?.(null)}
              >
                <motion.path
                  initial={false}
                  animate={{ d: layerPath(y) }}
                  transition={POUR}
                  fill={layerFor(index).fill}
                />
                <motion.text
                  initial={false}
                  animate={{ y: y + height / 2 + 5 }}
                  transition={POUR}
                  x="150" textAnchor="middle"
                  fill={layerFor(index).text}
                  className="font-sans font-semibold"
                  fontSize={height < 30 ? 12 : 16}
                >
                  {formatRupees(opp.revenue_at_stake || 0)}
                </motion.text>
              </motion.g>
            ))}
          </g>
        </g>

        <path d={GLASS} fill="none" stroke="#c9a98e" strokeOpacity="0.55" strokeWidth="2" />
        <path d="M66 82 L82 306" stroke="#FEF9F3" strokeOpacity="0.22" strokeWidth="5" strokeLinecap="round" />
      </svg>
    </div>
  )
}
