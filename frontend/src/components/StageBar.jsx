import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { stageLabel } from '../lib/utils'
import { POUR } from '../lib/motion'

const STAGES = [
  { id: 'new', color: 'bg-purple-400' },
  { id: 'growing', color: 'bg-blue-400' },
  { id: 'loyal', color: 'bg-emerald-400' },
  { id: 'at_risk', color: 'bg-orange-400' },
  { id: 'churned', color: 'bg-red-400' },
]

// How the customer base splits by lifecycle stage. Each stage opens the filtered customer list.
export default function StageBar({ stats }) {
  const counts = stats.stage_breakdown || {}
  const total = stats.total_customers || 0
  if (!total) return null

  return (
    <section aria-labelledby="stage-heading">
      <h2 id="stage-heading" className="text-sm text-latte mb-3">
        Where your {total.toLocaleString('en-IN')} customers are now
      </h2>
      <motion.div
        aria-hidden="true"
        className="flex gap-0.5 h-2.5 rounded-full overflow-hidden"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ ...POUR, delay: 0.2 }}
        style={{ originX: 0 }}
      >
        {STAGES.filter(s => counts[s.id] > 0).map(s => (
          <div key={s.id} className={s.color} style={{ flexGrow: counts[s.id], flexBasis: 0 }} />
        ))}
      </motion.div>
      <ul className="flex flex-wrap gap-x-2 gap-y-1 mt-2 -ml-2">
        {STAGES.map(s => (
          <li key={s.id}>
            <Link
              to={`/customers?stage=${s.id}`}
              className="flex items-center gap-2 px-2 py-2 rounded-lg text-sm text-latte hover:text-cream hover:bg-roast-800 transition-colors"
            >
              <span className={`w-2 h-2 rounded-full ${s.color}`} />
              {stageLabel(s.id)}
              <span className="text-cream font-medium tabular-nums">{counts[s.id] || 0}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
