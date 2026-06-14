import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { getOpportunities, getCustomerStats } from '../lib/api'
import { formatRupees } from '../lib/utils'
import { TrendingUp, RefreshCw, Sparkles, AlertTriangle, Zap } from 'lucide-react'

function getGreeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning.'
  if (h < 17) return 'Good afternoon.'
  return 'Good evening.'
}

export default function OpportunityFeed() {
  const [opportunities, setOpportunities] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const navigate = useNavigate()

  const loadOpportunities = async () => {
    setLoading(true)
    setError(null)
    try {
      const [oppRes, statsRes] = await Promise.all([
        getOpportunities(),
        getCustomerStats(),
      ])
      // Guard against malformed AI responses (known Groq edge case)
      const raw = oppRes.data
      const opps = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.opportunities)
          ? raw.opportunities
          : []
      setOpportunities(opps)
      setStats(statsRes.data)
    } catch (err) {
      console.error(err)
      setError('Could not load opportunities. Is the backend running?')
    }
    setLoading(false)
  }

  useEffect(() => { loadOpportunities() }, [])

  const getActedIds = () => {
    try { return JSON.parse(sessionStorage.getItem('shoppulse_acted_opportunities') || '[]') }
    catch { return [] }
  }

  const markActed = (id) => {
    const current = getActedIds()
    if (!current.includes(id)) {
      sessionStorage.setItem('shoppulse_acted_opportunities', JSON.stringify([...current, id]))
    }
  }

  const visibleOpportunities = opportunities.filter(o => !getActedIds().includes(o.id))
  const totalAtStake = visibleOpportunities.reduce((s, o) => s + (o.revenue_at_stake || 0), 0)

  return (
    <div className="flex-1 overflow-y-auto p-8 scrollbar-thin">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="font-display text-2xl font-semibold text-cream leading-tight">
            {getGreeting()} <span className="text-gilt">Here's what matters today.</span>
          </h1>
          <p className="text-roast-300 mt-1 text-sm">
            AI has scanned your 500 customers and found{' '}
            <span className="text-cream font-medium">{visibleOpportunities.length} revenue opportunities.</span>
          </p>
        </div>
        <button
          onClick={loadOpportunities}
          disabled={loading}
          className="btn-ghost flex items-center gap-2 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Stats bar */}
      {stats && (
        <div className="grid grid-cols-4 gap-4 mb-8">
          <div className="card">
            <p className="stat-label mb-1">Total Customers</p>
            <p className="stat-value">{stats.total_customers?.toLocaleString()}</p>
          </div>
          <div className="card">
            <p className="stat-label mb-1">Revenue At Stake</p>
            <p className="stat-value rupee">{formatRupees(totalAtStake)}</p>
          </div>
          <div className="card">
            <p className="stat-label mb-1">At Risk</p>
            <p className="stat-value text-orange-400">
              {(stats.stage_breakdown?.at_risk || 0).toLocaleString()}
            </p>
          </div>
          <div className="card">
            <p className="stat-label mb-1">Loyal</p>
            <p className="stat-value text-emerald-400">
              {(stats.stage_breakdown?.loyal || 0).toLocaleString()}
            </p>
          </div>
        </div>
      )}

      {/* Opportunity Cards */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-2 h-2 rounded-full bg-gilt live-dot" />
          <p className="text-xs text-roast-400 uppercase tracking-wider font-medium">
            Live Opportunities — AI Ranked by Revenue
          </p>
        </div>

        {error && (
          <div className="card border-red-800 bg-red-950/20 flex items-center gap-3">
            <AlertTriangle size={16} className="text-red-400" />
            <p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="card animate-pulse h-40 bg-roast-700" />
            ))}
          </div>
        ) : visibleOpportunities.length === 0 && !error ? (
          <div className="card text-center py-16">
            <TrendingUp size={32} className="mx-auto text-roast-500 mb-3" />
            <p className="text-roast-300">No opportunities right now. Check back after seeding data.</p>
            <p className="text-roast-500 text-xs mt-2">
              The Watching Agent scans every 60s — try refreshing in a moment.
            </p>
          </div>
        ) : (
          visibleOpportunities.map((opp, i) => (
            <OpportunityCard
              key={opp.id || i}
              opp={opp}
              rank={i + 1}
              onAct={() => {
                markActed(opp.id)
                navigate('/campaigns/new', { state: { opportunity: opp } })
              }}
            />
          ))
        )}
      </div>
    </div>
  )
}

function OpportunityCard({ opp, rank, onAct }) {
  const urgencyStyles = {
    critical: 'border-red-700 bg-red-950/20',
    high: 'border-orange-700 bg-orange-950/20',
    medium: 'border-yellow-800 bg-yellow-950/10',
  }

  const urgencyBadge = {
    critical: 'badge-critical',
    high: 'badge-high',
    medium: 'badge-medium',
  }

  return (
    <div
      className={`rounded-xl border p-6 transition-all hover:border-gilt/50 cursor-default ${
        urgencyStyles[opp.urgency] || 'border-roast-700 bg-roast-800'
      }`}
    >
      <div className="flex items-start justify-between gap-6">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-3">
            <span className="text-xs font-mono text-roast-500">#{rank}</span>
            <span className={`badge ${urgencyBadge[opp.urgency] || 'badge-medium'}`}>
              {opp.urgency || 'medium'}
            </span>
            {opp.opportunity_type && (
              <span className="text-xs text-roast-500 capitalize">{opp.opportunity_type}</span>
            )}
          </div>
          <h3 className="font-display font-semibold text-cream text-lg mb-1">{opp.title}</h3>
          <p className="text-sm text-roast-300 mb-4">{opp.subtitle}</p>
          <div className="flex items-center gap-6 text-sm">
            <span className="rupee text-xl">{formatRupees(opp.revenue_at_stake || 0)}</span>
            <span className="text-roast-400 flex items-center gap-1.5">
              <span className="w-1 h-1 rounded-full bg-roast-600" />
              {opp.customer_count || 0} customers
            </span>
            {opp.avg_days_lapsed && (
              <span className="text-roast-400 flex items-center gap-1.5">
                <span className="w-1 h-1 rounded-full bg-roast-600" />
                avg {opp.avg_days_lapsed} days lapsed
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-3 flex-shrink-0">
          <button
            onClick={onAct}
            className="btn-primary flex items-center gap-2"
          >
            <Sparkles size={13} />
            Act on this
          </button>
          {opp.recommended_channel && (
            <p className="text-xs text-roast-500">
              via <span className="text-roast-300 capitalize">{opp.recommended_channel}</span>
            </p>
          )}
        </div>
      </div>

      {/* AI reasoning */}
      {opp.ai_reasoning && (
        <div className="mt-4 pt-4 border-t border-roast-700/50">
          <div className="flex items-start gap-2">
            <Zap size={11} className="text-gilt mt-0.5 flex-shrink-0" />
            <p className="text-xs text-roast-400 leading-relaxed">{opp.ai_reasoning}</p>
          </div>
        </div>
      )}
    </div>
  )
}
