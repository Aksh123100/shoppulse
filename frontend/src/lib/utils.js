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
