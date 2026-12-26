import { useState, useEffect, useCallback } from 'react'
import { getCustomers, getCustomerStats } from '../lib/api'
import { useSearchParams } from 'react-router-dom'
import { formatRupees, lifecycleBadge, daysSince } from '../lib/utils'
import { MessageCircle, Search, Smartphone, Users } from 'lucide-react'
import ErrorState from '../components/ErrorState'

const STAGES = ['all', 'loyal', 'growing', 'new', 'at_risk', 'churned']

const STAGE_COLORS = {
  loyal: 'text-emerald-400',
  growing: 'text-blue-400',
  new: 'text-purple-400',
  at_risk: 'text-orange-400',
  churned: 'text-red-400',
}

export default function Customers() {
  const [customers, setCustomers] = useState([])
  const [stats, setStats] = useState(null)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [error, setError] = useState(false)
  // Kept in the URL so other pages can link straight to a filtered list
  const [params, setParams] = useSearchParams()
  const stage = STAGES.includes(params.get('stage')) ? params.get('stage') : 'all'
  const setStage = (s) => setParams(s === 'all' ? {} : { stage: s }, { replace: true })
  const [page, setPage] = useState(1)

  // Load stats once
  useEffect(() => {
    getCustomerStats().then(r => setStats(r.data)).catch(console.error)
  }, [])

  const fetchCustomers = useCallback(() => {
    setLoading(true)
    setError(false)
    const params = { page, page_size: 50 }
    if (search) params.search = search
    if (stage !== 'all') params.lifecycle_stage = stage
    getCustomers(params).then(r => {
      setCustomers(r.data.customers || [])
      setTotal(r.data.total || 0)
    }).catch(e => {
      console.error(e)
      setError(true)
    }).finally(() => setLoading(false))
  }, [search, stage, page])

  useEffect(() => {
    const t = setTimeout(fetchCustomers, 300)
    return () => clearTimeout(t)
  }, [fetchCustomers])

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 scrollbar-thin">
      <div className="mb-6">
        <h1 className="section-title mb-1">Customer Explorer</h1>
        <p className="text-latte text-sm">
          Browse and filter your full customer base. {total.toLocaleString()} {stage === 'all' && !search ? 'in total' : 'match'}.
        </p>
      </div>

      {/* Lifecycle breakdown cards */}
      {stats?.stage_breakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
          {Object.entries(stats.stage_breakdown).map(([s, count]) => (
            <button
              key={s}
              onClick={() => { setStage(s === stage ? 'all' : s); setPage(1) }}
              className={`card text-left transition-all hover:border-roast-500 ${stage === s ? 'border-gilt/40 bg-gilt/5' : ''}`}
            >
              <p className={`text-xl font-display font-bold ${STAGE_COLORS[s] || 'text-cream'}`}>
                {count?.toLocaleString()}
              </p>
              <p className="stat-label capitalize mt-0.5">{s.replace('_', ' ')}</p>
            </button>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-latte" />
          <input
            type="text"
            aria-label="Search customers"
            placeholder="Search by name, phone, email..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
            className="input w-full pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {STAGES.map(s => (
            <button
              key={s}
              onClick={() => { setStage(s); setPage(1) }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                stage === s
                  ? 'bg-gilt text-roast-900'
                  : 'bg-roast-800 text-latte hover:bg-roast-700'
              }`}
            >
              {s === 'all' ? 'All' : s.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {error && <ErrorState message="Could not load customers. Check that the backend is running." onRetry={fetchCustomers} />}
      {!error && <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full min-w-[760px]">
          <thead>
            <tr className="border-b border-roast-700">
              <th className="text-left px-5 py-3 stat-label">Customer</th>
              <th className="text-left px-5 py-3 stat-label">Stage</th>
              <th className="text-left px-5 py-3 stat-label">Channel</th>
              <th className="text-right px-5 py-3 stat-label">Spend</th>
              <th className="text-right px-5 py-3 stat-label">Orders</th>
              <th className="text-right px-5 py-3 stat-label">Last Purchase</th>
              <th className="text-right px-5 py-3 stat-label">Health</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array(10).fill(0).map((_, i) => (
                <tr key={i} className="border-b border-roast-700/50">
                  {Array(7).fill(0).map((_, j) => (
                    <td key={j} className="px-5 py-3">
                      <div className="h-4 bg-roast-700 rounded animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-12 text-latte">
                  <Users size={24} className="mx-auto mb-2 text-mocha" />
                  No customers found.
                </td>
              </tr>
            ) : customers.map(c => (
              <tr
                key={c.id}
                className="border-b border-roast-700/50 hover:bg-roast-700/30 transition-colors"
              >
                <td className="px-5 py-3">
                  <p className="text-sm font-medium text-cream">{c.name}</p>
                  <p className="text-xs text-latte">{c.phone}</p>
                </td>
                <td className="px-5 py-3">
                  <span className={`badge border ${lifecycleBadge(c.lifecycle_stage)}`}>
                    {c.lifecycle_stage.replace('_', ' ')}
                  </span>
                </td>
                <td className="px-5 py-3 text-sm text-latte">
                  <span className="flex items-center gap-2">
                    {c.channel_preference === 'whatsapp' ? <MessageCircle size={14} /> : <Smartphone size={14} />}
                    {c.channel_preference === 'whatsapp' ? 'WhatsApp' : 'SMS'}
                  </span>
                </td>
                <td className="px-5 py-3 text-right text-sm font-medium text-gilt">
                  {formatRupees(c.total_spend)}
                </td>
                <td className="px-5 py-3 text-right text-sm text-latte">
                  {c.order_count}
                </td>
                <td className="px-5 py-3 text-right text-sm text-latte">
                  {c.last_purchase_date
                    ? `${daysSince(c.last_purchase_date)}d ago`
                    : '—'}
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-16 h-1.5 rounded-full bg-roast-700 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gilt"
                        style={{ width: `${Math.min(100, c.health_score || 0)}%` }}
                      />
                    </div>
                    <span className="text-xs text-latte w-6 text-right">
                      {Math.round(c.health_score || 0)}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>

        {/* Pagination */}
        {total > 50 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-roast-700">
            <p className="text-xs text-latte">
              Showing {Math.min((page - 1) * 50 + 1, total)}–{Math.min(page * 50, total)} of {total.toLocaleString()}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="btn-ghost text-xs disabled:opacity-30"
              >
                Previous
              </button>
              <button
                onClick={() => setPage(p => p + 1)}
                disabled={page * 50 >= total}
                className="btn-ghost text-xs disabled:opacity-30"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>}
    </div>
  )
}
