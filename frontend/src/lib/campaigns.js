import { STAGES } from './stages'
import { formatRupeesFull } from './utils'

export const TYPES = { lapsed: 'Win back', primed: 'Loyal offer', retry: 'Lost customers', custom: 'Custom' }
export const STATUS = { draft: 'Draft', scheduled: 'Scheduled', live: 'Sending', completed: 'Sent' }

// Segment criteria as a person would say them
export function describeSegment(criteria = {}) {
  const parts = []
  if (criteria.min_orders) parts.push(`${criteria.min_orders} or more orders`)
  if (criteria.min_spend) parts.push(`spent ${formatRupeesFull(criteria.min_spend)} or more`)
  if (criteria.days_since_purchase) parts.push(`no order for ${criteria.days_since_purchase} days`)
  if (criteria.min_health_score) parts.push(`health score of ${criteria.min_health_score} or more`)
  const who = criteria.lifecycle_stage ? `${STAGES[criteria.lifecycle_stage]?.label} customers` : 'All customers'
  return parts.length ? `${who}: ${parts.join(', ')}` : who
}

export const segmentColor = (criteria) => STAGES[criteria?.lifecycle_stage]?.color || '#cdb099'
export const formatDay = (date) => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
