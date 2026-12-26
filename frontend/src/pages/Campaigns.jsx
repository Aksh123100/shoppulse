import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getCampaigns } from '../lib/api'
import { formatRupees, formatPercent } from '../lib/utils'
import { ChevronRight, Plus } from 'lucide-react'
import ErrorState from '../components/ErrorState'

const STATUS_STYLES = {
  draft: 'bg-roast-700 text-latte',
  scheduled: 'bg-blue-900/50 text-blue-300',
  live: 'bg-emerald-900/50 text-emerald-300',
  completed: 'bg-roast-700 text-latte',
}

export default function Campaigns() {
  const [campaigns, setCampaigns] = useState([])
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  const [error, setError] = useState(false)

  const load = () => {
    setLoading(true)
    setError(false)
    getCampaigns()
      .then(r => setCampaigns(r.data || []))
      .catch(e => { console.error(e); setError(true) })
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const liveCampaigns = campaigns.filter(c => c.status === 'live')
  const scheduledCampaigns = campaigns.filter(c => c.status === 'scheduled')
  const draftCampaigns = campaigns.filter(c => c.status === 'draft')
  const completedCampaigns = campaigns.filter(c => c.status === 'completed')

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 scrollbar-thin">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="section-title mb-1">Campaigns</h1>
          <p className="text-latte text-sm">{campaigns.length} total campaigns</p>
        </div>
        <button onClick={() => navigate('/campaigns/new')} className="btn-primary flex items-center gap-2">
          <Plus size={14} />
          New Campaign
        </button>
      </div>

      {liveCampaigns.length > 0 && (
        <div className="mb-8">
          <p className="text-xs text-latte font-medium mb-3 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 live-dot" />
            Live Now
          </p>
          <div className="space-y-3">
            {liveCampaigns.map(c => <CampaignRow key={c.id} campaign={c} />)}
          </div>
        </div>
      )}

      {error && <ErrorState message="Could not load campaigns. Check that the backend is running." onRetry={load} />}

      {scheduledCampaigns.length > 0 && (
        <div className="mb-8">
          <p className="text-xs text-latte font-medium mb-3">Scheduled</p>
          <div className="space-y-3">
            {scheduledCampaigns.map(c => <CampaignRow key={c.id} campaign={c} />)}
          </div>
        </div>
      )}

      {draftCampaigns.length > 0 && (
        <div className="mb-8">
          <p className="text-xs text-latte font-medium mb-3">Drafts</p>
          <div className="space-y-3">
            {draftCampaigns.map(c => <CampaignRow key={c.id} campaign={c} />)}
          </div>
        </div>
      )}

      {!error && <div>
        <p className="text-xs text-latte font-medium mb-3">Campaign history</p>
        {loading ? (
          <div className="space-y-3">
            {Array(5).fill(0).map((_, i) => <div key={i} className="card h-20 animate-pulse bg-roast-700" />)}
          </div>
        ) : completedCampaigns.length === 0 ? (
          <div className="card text-center py-12">
            <p className="text-latte text-sm">No completed campaigns yet.</p>
            <p className="text-mocha text-xs mt-1">Sent campaigns will appear here once they finish.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {completedCampaigns.map(c => <CampaignRow key={c.id} campaign={c} />)}
          </div>
        )}
      </div>}
    </div>
  )
}

function CampaignRow({ campaign: c }) {
  return (
    <Link
      to={`/campaigns/${c.id}`}
      className="card hover:border-roast-500 transition-colors p-4 flex flex-wrap sm:flex-nowrap items-center gap-4"
    >
      <div className="flex-1 min-w-[200px]">
        <div className="flex items-center gap-3 mb-1">
          <p className="font-medium text-cream text-sm truncate">{c.name}</p>
          <span className={`badge border-0 text-xs ${STATUS_STYLES[c.status] || 'bg-roast-700 text-latte'}`}>
            {c.status}
          </span>
        </div>
        <p className="text-xs text-latte">
          {c.total_customers} customers · {c.opportunity_type} · {c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}
        </p>
      </div>

      {c.stats && c.status === 'completed' && (
        <div className="flex items-center gap-6 text-right text-xs">
          <div>
            <p className="stat-label">Open</p>
            <p className="text-sm font-medium text-cream">{formatPercent(c.stats.open_rate || 0)}</p>
          </div>
          <div>
            <p className="stat-label">Purchased</p>
            <p className="text-sm font-medium text-emerald-400">{c.stats.purchased || 0}</p>
          </div>
          <div>
            <p className="stat-label">Est. revenue</p>
            <p className="text-sm font-bold text-gilt">{formatRupees(c.estimated_revenue || 0)}</p>
          </div>
        </div>
      )}

      {c.status === 'live' && c.stats && (
        <div className="flex items-center gap-6 text-right text-xs">
          <div>
            <p className="stat-label">Sent</p>
            <p className="text-sm font-medium text-cream">{c.stats.sent || 0}</p>
          </div>
          <div>
            <p className="stat-label">Opened</p>
            <p className="text-sm font-medium text-blue-400">{c.stats.opened || 0}</p>
          </div>
        </div>
      )}

      <ChevronRight size={16} className="text-mocha flex-shrink-0 hidden sm:block" />
    </Link>
  )
}
