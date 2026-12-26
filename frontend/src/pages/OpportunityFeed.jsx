import { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { RefreshCw, Sparkles } from 'lucide-react'
import { getOpportunities, getCustomerStats } from '../lib/api'
import { getActedOpportunities } from '../lib/actedOpportunities'
import { formatRupees, timeAgo } from '../lib/utils'
import { STANDARD } from '../lib/motion'
import { useToast } from '../components/Toast'
import CountUp from '../components/CountUp'
import ErrorState from '../components/ErrorState'
import RevenueCup, { layerFor } from '../components/RevenueCup'
import StageBar from '../components/StageBar'

const REFRESH_MS = 60000 // matches how often the backend scans

const URGENCY = {
  critical: { label: 'Act now', className: 'badge-critical' },
  high: { label: 'High urgency', className: 'badge-high' },
  medium: { label: 'Medium urgency', className: 'badge-medium' },
}

const CHANNELS = { whatsapp: 'WhatsApp', sms: 'SMS' }

function getGreeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning.'
  if (h < 17) return 'Good afternoon.'
  return 'Good evening.'
}

export default function OpportunityFeed() {
  const [opportunities, setOpportunities] = useState([])
  const [scannedAt, setScannedAt] = useState(null)
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(false)
  const [activeId, setActiveId] = useState(null)
  const [acted] = useState(getActedOpportunities)
  const navigate = useNavigate()
  const toast = useToast()

  const load = useCallback(async () => {
    // The stage counts are a bonus: if they fail, still show the opportunities.
    const [oppRes, statsRes] = await Promise.allSettled([getOpportunities(), getCustomerStats()])
    if (statsRes.status === 'fulfilled') setStats(statsRes.value.data)
    if (oppRes.status === 'rejected') throw oppRes.reason
    const { data } = oppRes.value
    setOpportunities(Array.isArray(data?.opportunities) ? data.opportunities : [])
    setScannedAt(data?.last_updated || data?.last_scanned || null)
    setError(false)
  }, [])

  const loadFirst = useCallback(() => {
    setLoading(true)
    setError(false)
    load()
      .catch(e => { console.error(e); setError(true) })
      .finally(() => setLoading(false))
  }, [load])

  useEffect(() => {
    loadFirst()
    const timer = setInterval(() => {
      if (!document.hidden) load().catch(console.error)
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [load, loadFirst])

  const refresh = async () => {
    setRefreshing(true)
    try {
      await load()
    } catch (e) {
      console.error(e)
      toast('Could not refresh. Showing the last results.', 'error')
    }
    setRefreshing(false)
  }

  const act = (opp) => navigate('/campaigns/new', { state: { opportunity: opp } })

  const open = opportunities.filter(o => !acted[o.id])
  const started = opportunities.filter(o => acted[o.id])
  const [top, ...rest] = open
  const atStake = open.reduce((sum, o) => sum + (o.revenue_at_stake || 0), 0)

  return (
    <motion.div layoutScroll className="flex-1 overflow-y-auto scrollbar-thin">
      <div className="max-w-6xl mx-auto px-4 py-6 sm:p-8 lg:px-10">
        {loading ? <LoadingState /> : error ? (
          <ErrorState message="Could not load opportunities. Check that the backend is running." onRetry={loadFirst} />
        ) : (
          <>
            <header className="flex flex-wrap items-start justify-between gap-4 mb-8">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-cream leading-tight text-balance">
                  {getGreeting()}
                  {open.length > 0 && <><br /><CountUp value={atStake} format={formatRupees} /> is at stake today.</>}
                </h1>
                <p className="text-latte mt-3 max-w-prose">
                  {open.length > 0
                    ? `${open.length} ${open.length === 1 ? 'group' : 'groups'} of customers worth reaching, biggest first.`
                    : started.length > 0
                      ? 'Every opportunity has a campaign.'
                      : 'No opportunities right now.'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm text-mocha">
                {scannedAt && <span>Scanned {timeAgo(scannedAt)}</span>}
                <button onClick={refresh} disabled={refreshing} className="btn-ghost flex items-center gap-2 disabled:opacity-50">
                  <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>
            </header>

            {top ? (
              <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-8 lg:gap-12 items-center mb-10">
                <div className="lg:order-2 w-52 sm:w-60 lg:w-full mx-auto">
                  <RevenueCup opportunities={open} activeId={activeId} onHover={setActiveId} />
                </div>
                <ul>
                  <Entrance index={0}>
                    <TopOpportunity opp={top} onAct={() => act(top)} onHover={setActiveId} />
                  </Entrance>
                  {rest.map((opp, i) => (
                    <Entrance key={opp.id} index={i + 1}>
                      <OpportunityRow
                        opp={opp}
                        layer={i + 1}
                        active={activeId === opp.id}
                        onAct={() => act(opp)}
                        onHover={setActiveId}
                      />
                    </Entrance>
                  ))}
                </ul>
              </div>
            ) : started.length === 0 && (
              <div className="card text-center py-14 mb-10">
                <p className="text-cream">Nothing needs your attention yet.</p>
                <p className="text-latte text-sm mt-1 mb-5">
                  Customers are scanned every minute. New opportunities show up here on their own.
                </p>
                <Link to="/campaigns/new" className="btn-primary inline-block">Start a campaign</Link>
              </div>
            )}

            {started.length > 0 && (
              <section className="mb-10">
                <h2 className="text-sm text-latte mb-2">Campaign created this session</h2>
                <ul className="divide-y divide-roast-700 border-y border-roast-700">
                  {started.map(opp => (
                    <li key={opp.id} className="flex items-center justify-between gap-4 py-3">
                      <span className="text-cream text-sm">{opp.title}</span>
                      <Link to={`/campaigns/${acted[opp.id]}`} className="btn-ghost flex-shrink-0">View campaign</Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {stats && <StageBar stats={stats} />}
          </>
        )}
      </div>
    </motion.div>
  )
}

function Entrance({ index, children }) {
  return (
    <motion.li
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...STANDARD, delay: 0.1 + Math.min(index, 4) * 0.07 }}
    >
      {children}
    </motion.li>
  )
}

const hoverProps = (opp, onHover) => ({
  onPointerEnter: () => onHover(opp.id),
  onPointerLeave: () => onHover(null),
  onFocus: () => onHover(opp.id),
  onBlur: () => onHover(null),
})

function Swatch({ layer }) {
  return (
    <span
      aria-hidden="true"
      className="w-3 h-3 rounded-full flex-shrink-0 ring-1 ring-cream/25"
      style={{ background: layerFor(layer).fill }}
    />
  )
}

function UrgencyBadge({ urgency }) {
  const { label, className } = URGENCY[urgency] || URGENCY.medium
  return <span className={className}>{label}</span>
}

// The scanner and the SQL fallback name their explanation differently
const reasonFor = (opp) => opp.window_note || opp.ai_reasoning

function TopOpportunity({ opp, onAct, onHover }) {
  return (
    <motion.article
      layoutId={`opportunity-${opp.id}`}
      transition={STANDARD}
      whileHover={{ y: -3 }}
      className="rounded-2xl bg-roast-800 border border-roast-600 p-5 sm:p-7 mb-3"
      {...hoverProps(opp, onHover)}
    >
      <div className="flex items-center gap-3 mb-4">
        <Swatch layer={0} />
        <UrgencyBadge urgency={opp.urgency} />
      </div>
      <h2 className="font-display text-2xl font-semibold text-cream text-balance">{opp.title}</h2>
      <p className="text-latte mt-2 max-w-prose">{opp.subtitle}</p>
      {reasonFor(opp) && <p className="text-latte text-sm mt-3 max-w-prose">{reasonFor(opp)}</p>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 mt-6">
        <button onClick={onAct} className="btn-primary flex items-center gap-2 !px-5 !py-2.5">
          <Sparkles size={14} />
          {opp.cta || 'Build a campaign'}
        </button>
        <p className="text-sm text-latte">
          <span className="text-gilt font-semibold">{formatRupees(opp.revenue_at_stake || 0)}</span> at stake
          {opp.recommended_channel && `, best reached on ${CHANNELS[opp.recommended_channel] || opp.recommended_channel}`}
        </p>
      </div>
    </motion.article>
  )
}

function OpportunityRow({ opp, layer, active, onAct, onHover }) {
  return (
    <motion.article
      layoutId={`opportunity-${opp.id}`}
      transition={STANDARD}
      className={`rounded-xl px-5 sm:px-7 py-4 flex flex-wrap sm:flex-nowrap items-center gap-x-5 gap-y-3 transition-colors duration-150 ${active ? 'bg-roast-800' : ''}`}
      {...hoverProps(opp, onHover)}
    >
      <Swatch layer={layer} />
      <div className="flex-1 min-w-[200px]">
        <h2 className="font-medium text-cream">{opp.title}</h2>
        <p className="text-sm text-latte mt-0.5">{opp.subtitle}</p>
      </div>
      <p className="text-gilt font-semibold tabular-nums">{formatRupees(opp.revenue_at_stake || 0)}</p>
      <button onClick={onAct} className="btn-secondary flex-shrink-0">{opp.cta || 'Build a campaign'}</button>
    </motion.article>
  )
}

function LoadingState() {
  return (
    <div role="status" aria-label="Loading opportunities" className="animate-pulse">
      <div className="h-9 w-56 rounded-lg bg-roast-800 mb-3" />
      <div className="h-9 w-80 max-w-full rounded-lg bg-roast-800 mb-10" />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-12">
        <div className="space-y-4">
          <div className="h-60 rounded-2xl bg-roast-800" />
          <div className="h-16 rounded-xl bg-roast-800" />
          <div className="h-16 rounded-xl bg-roast-800" />
        </div>
        <div className="hidden lg:block h-80 rounded-2xl bg-roast-800" />
      </div>
    </div>
  )
}
