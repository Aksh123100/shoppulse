import { useId } from 'react'
import { motion } from 'motion/react'
import { STAGES } from '../lib/stages'
import { formatRupeesFull } from '../lib/utils'
import { POUR } from '../lib/motion'

const GLASS = 'M6 4 H74 L66 98 Q65.500 104 59 104 H21 Q14.500 104 14 98 Z'
const TOP = 16, BOTTOM = 104, MIN = 9

// The headline split into its three amounts: each layer's height is its share.
export default function StakeGlass({ opportunities, intro }) {
  const id = useId()
  const total = opportunities.reduce((sum, o) => sum + o.revenue_at_stake, 0) || 1
  const spare = BOTTOM - TOP - MIN * opportunities.length
  let y = BOTTOM
  const layers = opportunities.map(o => {
    const height = MIN + spare * (o.revenue_at_stake / total)
    y -= height
    return { o, y, height, color: STAGES[o.segment_criteria.lifecycle_stage].color }
  })
  return (
    <div className="flex items-end gap-4">
      <svg viewBox="0 0 80 108" className="h-[108px] w-20 flex-shrink-0" aria-hidden="true">
        <defs><clipPath id={id}><path d={GLASS} /></clipPath></defs>
        <g clipPath={`url(#${id})`}>
          <rect width="80" height="108" fill="#2e1c11" />
          <motion.g initial={intro ? { y: 96 } : false} animate={{ y: 0 }} transition={{ ...POUR, delay: 0.3 }}>
            {layers.map(l => <rect key={l.o.id} x="0" y={l.y} width="80" height={l.height + 0.5} fill={l.color} />)}
          </motion.g>
        </g>
        <path d={GLASS} fill="none" stroke="#c9a98e" strokeWidth="1.5" />
      </svg>
      <ul className="space-y-1 pb-0.5">
        {[...layers].reverse().map(l => (
          <li key={l.o.id} className="leading-tight text-[15px]">
            <span className="font-semibold tabular-nums" style={{ color: l.color }}>{formatRupeesFull(l.o.revenue_at_stake)}</span>
            <span className="block text-sm text-latte">
              {Math.round(l.o.rate * 100)}% of what {l.o.customer_count} {GROUPS[l.o.segment_criteria.lifecycle_stage]} spent
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
const GROUPS = { loyal: 'regulars', at_risk: 'at-risk customers', churned: 'lost customers', new: 'new customers', growing: 'growing customers' }
