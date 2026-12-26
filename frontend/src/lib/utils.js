export const formatRupees = (amount) => {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}K`
  return `₹${Math.round(amount)}`
}

// Exact amount with Indian digit grouping, e.g. ₹1,41,940
export const formatRupeesFull = (amount) => `₹${Math.round(amount).toLocaleString('en-IN')}`

export const formatPercent = (rate) => `${Math.round(rate * 100)}%`

// The API sends UTC timestamps without a timezone suffix, which browsers would read as local time.
export const parseApiDate = (dateStr) =>
  new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(dateStr) ? dateStr : `${dateStr}Z`)

export const timeAgo = (dateStr) => {
  const minutes = Math.floor((Date.now() - parseApiDate(dateStr).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? `${hours} hr ago` : `${Math.floor(hours / 24)}d ago`
}

export const daysSince = (dateStr) => {
  if (!dateStr) return null
  const diff = Date.now() - parseApiDate(dateStr).getTime()
  return Math.floor(diff / (1000 * 60 * 60 * 24))
}

export const stageLabel = (stage) => {
  const text = stage.replace('_', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const lifecycleBadge = (stage) => ({
  loyal: 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
  growing: 'bg-blue-900/50 text-blue-300 border-blue-800',
  new: 'bg-purple-900/50 text-purple-300 border-purple-800',
  at_risk: 'bg-orange-900/50 text-orange-300 border-orange-800',
  churned: 'bg-red-900/50 text-red-300 border-red-800',
}[stage] || 'bg-gray-800 text-gray-300 border-gray-700')
