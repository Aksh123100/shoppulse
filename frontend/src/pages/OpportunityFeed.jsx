import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getCustomerMap, getOpportunities } from '../lib/api'
import { markIntroPlayed, shouldPlayIntro } from '../lib/intro'
import { daysSince, formatRupeesFull } from '../lib/utils'
import { activityByCustomer, jobFor, resumePolling, useAgent } from '../agent/agentStore'
import AgentPanel from '../agent/AgentPanel'
import Phone from '../agent/Phone'
import useTypewriter from '../agent/useTypewriter'
import CustomerMap from '../map/CustomerMap'
import CountUp from '../components/CountUp'
import ErrorState from '../components/ErrorState'
import StakeGlass from '../components/StakeGlass'

const REFRESH_MS = 60000 // matches how often the backend scans
const PHONE_QUERY = '(max-width: 767px)'
const NOTHING = new Map()

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = () => setMatches(list.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])
  return matches
}

function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const ref = useCallback((el) => {
    if (!el) return
    const measure = () => setSize({ width: el.offsetWidth, height: el.offsetHeight })
    measure()
    new ResizeObserver(measure).observe(el)
  }, [])
  return [ref, size]
}

const matches = (c, criteria) =>
  c.stage === criteria.lifecycle_stage && c.orders >= (criteria.min_orders || 0)

export default function OpportunityFeed() {
  const [opportunities, setOpportunities] = useState(null)
  const [customers, setCustomers] = useState(null)
  const [scannedAt, setScannedAt] = useState(null)
  const [error, setError] = useState(false)
  const [criteria, setCriteria] = useState(null)
  const [intro] = useState(shouldPlayIntro)
  const agent = useAgent()
  const flat = useMediaQuery(PHONE_QUERY)
  const [stageRef, stage] = useSize()
  const [headingRef, heading] = useSize()

  const load = useCallback(async () => {
    const [opps, map] = await Promise.all([getOpportunities(), getCustomerMap()])
    setOpportunities(opps.data.opportunities)
    setCustomers(map.data)
    setScannedAt(opps.data.last_updated)
    setError(false)
  }, [])
  const loadFirst = useCallback(() => {
    load().catch(e => { console.error(e); setError(true) })
  }, [load])

  useEffect(() => {
    loadFirst()
    resumePolling()
    const timer = setInterval(() => { if (!document.hidden) load().catch(console.error) }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [load, loadFirst])

  const ready = Boolean(opportunities && customers)
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(markIntroPlayed, 600)
    return () => clearTimeout(timer)
  }, [ready])

  const openId = opportunities?.some(o => o.id === agent.openId) ? agent.openId : null
  const job = jobFor(agent, openId)
  const opened = opportunities?.find(o => o.id === openId)
  const segment = useMemo(() => {
    if (job.segment || !opened || !customers || !job.draft) return job.segment
    // The agent failed before selecting anyone and the user wrote the message: apply the same criteria here
    const members = customers.filter(c => matches(c, opened.segment_criteria))
    const [top] = members
    return {
      customer_ids: members.map(c => c.id),
      count: members.length,
      sample: top && {
        first_name: top.name.split(' ')[0], days: daysSince(top.last_purchase_date),
        order_count: top.orders, total_spend: top.spend,
      },
    }
  }, [job.segment, job.draft, opened, customers])
  const selectedIds = openId ? segment?.customer_ids || null : null

  // Everything that happened this session, across all campaigns
  const activity = useMemo(() => {
    const sent = Object.values(agent.jobs).filter(j => j.activity)
    if (!sent.length && job.status !== 'sent') return NOTHING
    const all = new Map()
    if (openId) {
      // Until the first report arrives, every message in this campaign is still waiting
      if (job.status === 'sent' && !job.activity) selectedIds?.forEach(id => all.set(id, { status: 'pending' }))
      return activityByCustomer(job.activity, all)
    }
    sent.forEach(j => activityByCustomer(j.activity, all))
    return all
  }, [agent.jobs, openId, selectedIds])

  // An order can move a customer to another stage, so fetch the map again when one arrives
  const orders = Object.values(agent.jobs).reduce(
    (n, j) => n + (j.activity?.messages.filter(m => m.status === 'purchased').length || 0), 0)
  const lastOrders = useRef(orders)
  useEffect(() => {
    if (orders !== lastOrders.current) {
      lastOrders.current = orders
      load().catch(console.error)
    }
  }, [orders, load])

  const highlightIds = useMemo(
    () => (criteria && customers ? customers.filter(c => matches(c, criteria)).map(c => c.id) : null),
    [criteria, customers],
  )

  const typed = useTypewriter(job.message, job.typeOut)
  const total = opportunities?.reduce((sum, o) => sum + o.revenue_at_stake, 0) || 0
  const reach = opportunities?.reduce((sum, o) => sum + o.customer_count, 0) || 0

  // On short screens an open campaign needs the room more than the headline does
  const compact = Boolean(openId) && !flat && stage.height > 0 && stage.height < 740
  const free = Math.max(stage.height - heading.height, 0)
  const phoneHeight = Math.round(Math.min(410, Math.max(230, free - 222)))
  const phone = flat ? { width: 110, height: 110 } : { width: Math.max(188, Math.round(phoneHeight * 0.56)), height: phoneHeight }

  if (error && !ready) {
    return (
      <div className="p-4 sm:p-8">
        <ErrorState message="Could not load your customers. Check that the backend is running." onRetry={loadFirst} />
      </div>
    )
  }

  return (
    <div id="live-page" className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">
      <div className="lg:h-full lg:min-h-[560px] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(380px,430px)]">
        <section ref={stageRef} aria-label="Customer map" className={`relative md:h-[860px] lg:h-full ${openId ? 'h-[330px]' : 'h-[660px]'}`}>
          <div ref={headingRef} className="relative z-10 pointer-events-none px-4 md:px-8 pt-5 md:pt-6 flex items-end justify-between gap-x-8 gap-y-4">
            <h1 className={openId ? 'hidden md:block' : ''}>
              <span className="block text-lg md:text-xl text-latte leading-tight">Your agent found</span>
              <span className="block font-display text-cream leading-[0.95] tracking-[-0.02em] min-h-[0.95em]" style={{ fontSize: compact ? 60 : flat ? '19vw' : `clamp(64px, min(${Math.round(stage.width * 0.118)}px, 15.5vh), 150px)` }}>
                {ready && <CountUp value={total} format={formatRupeesFull} intro={intro} />}
              </span>
              <span className="block text-lg md:text-xl text-latte leading-tight mt-2">
                {ready ? `at stake with ${reach} of your ${customers.length} customers` : 'Reading your customers'}
              </span>
            </h1>
            {ready && opportunities.length > 0 && !compact && stage.width >= 800 && (
              <div className="hidden md:block"><StakeGlass opportunities={opportunities} intro={intro} /></div>
            )}
          </div>
          {ready && stage.width > 0 && (
            <CustomerMap
              customers={customers}
              selectedIds={selectedIds}
              highlightIds={openId ? null : highlightIds}
              activity={activity}
              working={job.status === 'drafting' || typed.typing}
              flat={flat}
              intro={intro}
              insetTop={heading.height}
              phone={phone}
            >
              {flat ? (
                <p className="text-center leading-tight text-sm text-latte w-28">
                  <span className="block font-display text-4xl text-cream">{selectedIds?.length}</span>
                  customers selected
                </p>
              ) : (
                <Phone
                  size={phone}
                  sample={segment?.sample}
                  count={segment?.count}
                  message={typed.text}
                  typing={typed.typing || (job.status === 'drafting' && Boolean(job.message))}
                  waiting={job.status === 'failed' ? 'No message yet' : 'The message appears here as the agent writes it'}
                  replies={job.activity?.replies.slice(-2)}
                  more={job.activity?.replies.length > 2 ? `${job.activity.replies.length} replies so far` : null}
                />
              )}
            </CustomerMap>
          )}
        </section>

        <aside id="agent-panel" aria-label="Agent" className="lg:overflow-y-auto scrollbar-thin px-4 pb-8 md:px-8 lg:px-5 lg:py-5">
          {ready ? (
            <AgentPanel opportunities={opportunities} agent={{ ...agent, openId }} onHighlight={setCriteria} flat={flat} typing={typed.typing} scannedAt={scannedAt} />
          ) : (
            <div role="status" aria-label="Loading opportunities" className="space-y-3 animate-pulse">
              {[56, 40, 40].map((h, i) => <div key={i} className="rounded-2xl bg-roast-800" style={{ height: h * 4 }} />)}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
