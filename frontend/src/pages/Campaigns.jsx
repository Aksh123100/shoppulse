import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { getCampaigns } from '../lib/api'
import { formatDay, STATUS, TYPES } from '../lib/campaigns'
import { formatPercent, formatRupeesFull, parseApiDate } from '../lib/utils'
import ErrorState from '../components/ErrorState'
import PageHeader from '../components/PageHeader'

const TABS = [['all', 'All'], ['draft', 'Drafts'], ['scheduled', 'Scheduled'], ['live', 'Sending'], ['completed', 'Sent']]

export default function Campaigns() {
  const [campaigns, setCampaigns] = useState(null)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')

  const load = () => {
    setError(false)
    getCampaigns()
      .then(r => setCampaigns(r.data || []))
      .catch(e => { console.error(e); setError(true) })
  }
  useEffect(load, [])

  // Keep numbers moving while something is being sent
  const sending = campaigns?.some(c => c.status === 'live')
  useEffect(() => {
    if (!sending) return
    const timer = setInterval(() => getCampaigns().then(r => setCampaigns(r.data)).catch(console.error), 5000)
    return () => clearInterval(timer)
  }, [sending])

  const counts = useMemo(() => {
    const n = { all: campaigns?.length || 0 }
    campaigns?.forEach(c => { n[c.status] = (n[c.status] || 0) + 1 })
    return n
  }, [campaigns])
  const shown = campaigns?.filter(c =>
    (tab === 'all' || c.status === tab) && c.name.toLowerCase().includes(query.trim().toLowerCase()))
  const recovered = campaigns?.reduce((sum, c) => sum + (c.saved_results?.revenue_recovered || 0), 0) || 0

  return (
    <div className="flex-1 overflow-y-auto scrollbar-thin">
      <div className="max-w-6xl mx-auto px-4 py-8 md:px-8 md:py-10">
        <PageHeader
          title="Campaigns"
          action={<Link to="/campaigns/new" className="btn-gold">Plan a campaign</Link>}
        >
          {recovered > 0
            ? <>Finished campaigns have brought back an estimated <span className="text-cream font-semibold">{formatRupeesFull(recovered)}</span>.</>
            : 'Everything the agent has drafted and sent.'}
        </PageHeader>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
            {TABS.filter(([id]) => id === 'all' || counts[id]).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-pressed={tab === id}
                className={`px-3.5 py-2 rounded-lg text-[15px] transition-colors ${tab === id ? 'bg-cream text-roast-900 font-semibold' : 'text-latte hover:bg-roast-800'}`}
              >
                {label} <span className="tabular-nums opacity-75">{counts[id]}</span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mocha" />
            <input
              type="search" aria-label="Search campaigns" placeholder="Search campaigns"
              value={query} onChange={e => setQuery(e.target.value)} className="input w-full !pl-9 !text-[15px]"
            />
          </div>
        </div>

        {error && !campaigns ? (
          <ErrorState message="Could not load campaigns. Check that the backend is running." onRetry={load} />
        ) : !campaigns ? (
          <div role="status" aria-label="Loading campaigns" className="space-y-px animate-pulse">
            {Array(6).fill(0).map((_, i) => <div key={i} className="h-[76px] rounded-lg bg-roast-800" />)}
          </div>
        ) : shown.length === 0 ? (
          <p className="rounded-2xl bg-roast-800 text-latte px-6 py-12 text-center">
            {campaigns.length ? 'No campaigns match.' : 'No campaigns yet. Open an opportunity on the live map to start one.'}
          </p>
        ) : (
          <ul className="border-t border-roast-700">
            {shown.map(c => <CampaignRow key={c.id} campaign={c} />)}
          </ul>
        )}
      </div>
    </div>
  )
}

function CampaignRow({ campaign: c }) {
  const { stats, saved_results: saved } = c
  const tracked = stats.sent > 0
  const date = c.sent_at || c.created_at
  return (
    <li className="border-b border-roast-700">
      <Link
        to={`/campaigns/${c.id}`}
        className="grid grid-cols-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_130px] items-center gap-x-6 gap-y-3 py-4 md:px-3 md:-mx-3 rounded-lg hover:bg-roast-800 transition-colors"
      >
        <div className="col-span-2 md:col-span-1 min-w-0">
          <p className="font-display text-xl text-cream truncate">{c.name}</p>
          <p className="text-latte text-[15px]">
            {TYPES[c.opportunity_type] || c.opportunity_type}, {c.total_customers} customers, {date && formatDay(parseApiDate(date))}
          </p>
        </div>
        {tracked ? (
          <div className="col-span-2 md:col-span-1">
            <div className="relative h-2.5 rounded-full bg-roast-700 overflow-hidden" aria-hidden="true">
              <Bar share={stats.delivered / stats.total} className="bg-roast-400" />
              <Bar share={stats.opened / stats.total} className="bg-cream" />
              <Bar share={stats.purchased / stats.total} className="bg-[#ffc53d]" />
            </div>
            <p className="mt-1.5 text-sm text-latte">
              {stats.delivered} delivered, {stats.opened} opened, <span className="text-[#ffc53d] font-semibold">{stats.purchased} ordered</span>
            </p>
          </div>
        ) : (
          <p className="text-[15px] text-latte">
            {saved
              ? `${formatPercent(saved.open_rate)} opened, ${formatPercent(saved.conversion_rate)} converted`
              : 'Waiting for your approval'}
          </p>
        )}
        <p className="md:text-right text-[15px]">
          {c.status !== 'completed' ? (
            <span className="font-semibold text-cream">{STATUS[c.status]}</span>
          ) : saved ? (
            <>
              <span className="block font-display text-xl text-cream leading-tight">{formatRupeesFull(saved.revenue_recovered)}</span>
              <span className="text-sm text-latte">est. recovered</span>
            </>
          ) : <span className="text-latte">Sent</span>}
        </p>
      </Link>
    </li>
  )
}

const Bar = ({ share, className }) => (
  <span className={`absolute inset-0 rounded-full origin-left transition-transform duration-500 ${className}`} style={{ transform: `scaleX(${share || 0})` }} />
)
