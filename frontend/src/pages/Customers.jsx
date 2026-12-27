import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Search, X } from 'lucide-react'
import { getChannelProfile, getCustomer, getCustomers, getCustomerStats } from '../lib/api'
import { STAGE_ORDER, STAGES } from '../lib/stages'
import { QUICK, STANDARD } from '../lib/motion'
import { daysSince, formatRupeesFull, parseApiDate } from '../lib/utils'
import { formatDay } from '../lib/campaigns'
import ErrorState from '../components/ErrorState'
import PageHeader from '../components/PageHeader'

const PAGE_SIZE = 50
const CHANNELS = { whatsapp: 'WhatsApp', sms: 'SMS' }
const lastOrder = (date) => {
  const days = daysSince(date)
  return days === null ? 'No orders' : days === 0 ? 'Today' : `${days} days ago`
}

export default function Customers() {
  const [data, setData] = useState(null)
  const [stats, setStats] = useState(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  // Stage and open customer live in the URL so other pages can link to them
  const [params, setParams] = useSearchParams()
  const stage = STAGES[params.get('stage')] ? params.get('stage') : null
  const openId = params.get('customer')

  const setParam = (key, value) => setParams(prev => {
    const next = new URLSearchParams(prev)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })

  useEffect(() => { getCustomerStats().then(r => setStats(r.data)).catch(console.error) }, [])

  const request = useRef(0)
  const load = useCallback(() => {
    const mine = ++request.current
    setLoading(true)
    setError(false)
    getCustomers({ page, page_size: PAGE_SIZE, ...(search.trim() && { search: search.trim() }), ...(stage && { lifecycle_stage: stage }) })
      .then(r => { if (mine === request.current) setData(r.data) })
      .catch(e => { if (mine === request.current) { console.error(e); setError(true) } })
      .finally(() => { if (mine === request.current) setLoading(false) })
  }, [page, search, stage])
  useEffect(() => {
    const timer = setTimeout(load, 200)
    return () => clearTimeout(timer)
  }, [load])

  const total = data?.total || 0
  return (
    <div className="flex-1 overflow-y-auto scrollbar-thin">
      <div className="max-w-6xl mx-auto px-4 py-8 md:px-8 md:py-10">
        <PageHeader title="Customers">
          {stats
            ? <>{stats.total_customers.toLocaleString('en-IN')} people who have spent <span className="text-cream font-semibold">{formatRupeesFull(stats.total_revenue)}</span> between them.</>
            : 'Everyone who has bought from you.'}
        </PageHeader>

        {stats && (
          <StageFilter
            counts={stats.stage_breakdown}
            active={stage}
            onChange={(s) => { setParam('stage', s); setPage(1) }}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 mt-8 mb-3">
          <div className="relative w-full sm:w-80">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mocha" />
            <input
              type="search" aria-label="Search customers" placeholder="Search name, phone or email"
              value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              className="input w-full !pl-9 !text-[15px]"
            />
          </div>
          <p className="text-latte text-[15px]" aria-live="polite">{data && `${total.toLocaleString('en-IN')} shown, biggest spenders first`}</p>
        </div>

        {error ? (
          <ErrorState message="Could not load customers. Check that the backend is running." onRetry={load} />
        ) : !data ? (
          <div role="status" aria-label="Loading customers" className="h-96 rounded-2xl bg-roast-800 animate-pulse" />
        ) : total === 0 ? (
          <p className="rounded-2xl bg-roast-800 text-latte px-6 py-12 text-center">Nobody matches. Try a different search or stage.</p>
        ) : (
          <CustomerTable customers={data.customers} dim={loading} openId={openId} onOpen={(id) => setParam('customer', id)} />
        )}

        {total > PAGE_SIZE && !error && (
          <nav aria-label="Pages" className="flex items-center justify-between mt-4 text-latte text-[15px]">
            <p>{(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, total)} of {total}</p>
            <div className="flex gap-1">
              <button onClick={() => setPage(p => p - 1)} disabled={page === 1} className="btn-ghost disabled:opacity-30">Previous</button>
              <button onClick={() => setPage(p => p + 1)} disabled={page * PAGE_SIZE >= total} className="btn-ghost disabled:opacity-30">Next</button>
            </div>
          </nav>
        )}
      </div>
      <AnimatePresence>
        {openId && <CustomerPanel key="panel" id={openId} onClose={() => setParam('customer', null)} />}
      </AnimatePresence>
    </div>
  )
}

// The customer base as one bar. Each stage's width is its share; pressing one filters the list.
function StageFilter({ counts, active, onChange }) {
  return (
    <div role="group" aria-label="Filter by stage" className="flex gap-1">
      {STAGE_ORDER.filter(s => counts[s] > 0).map(s => {
        const on = !active || active === s
        return (
          <button
            key={s}
            onClick={() => onChange(active === s ? null : s)}
            aria-pressed={active === s}
            className="group text-left min-w-[52px] md:min-w-[74px]"
            style={{ flexGrow: counts[s], flexBasis: 0 }}
          >
            <span
              className={`block h-9 md:h-12 rounded-md transition-opacity duration-200 ${on ? '' : 'opacity-25 group-hover:opacity-60'}`}
              style={{ background: STAGES[s].color }}
            />
            <span className="block mt-2 leading-tight">
              <span className="font-display text-xl md:text-2xl" style={{ color: STAGES[s].color }}>{counts[s]}</span>
              <span className={`block text-[13px] md:text-[15px] ${active === s ? 'text-cream font-semibold' : 'text-latte'}`}>{STAGES[s].label}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function CustomerTable({ customers, dim, openId, onOpen }) {
  return (
    <table className={`w-full text-[15px] transition-opacity ${dim ? 'opacity-60' : ''}`}>
      <thead className="text-left text-latte text-sm">
        <tr className="border-b border-roast-700">
          <th className="font-medium py-2.5">Customer</th>
          <th className="font-medium py-2.5 hidden sm:table-cell">Stage</th>
          <th className="font-medium py-2.5 text-right">Spent</th>
          <th className="font-medium py-2.5 text-right hidden md:table-cell">Orders</th>
          <th className="font-medium py-2.5 text-right hidden sm:table-cell">Last order</th>
          <th className="font-medium py-2.5 pl-8 hidden md:table-cell">Health</th>
        </tr>
      </thead>
      <tbody>
        {customers.map(c => (
          <tr
            key={c.id}
            onClick={() => onOpen(c.id)}
            className={`border-b border-roast-700/60 cursor-pointer transition-colors ${openId === c.id ? 'bg-roast-700' : 'hover:bg-roast-800'}`}
          >
            <td className="py-3 pr-3">
              <button onClick={(e) => { e.stopPropagation(); onOpen(c.id) }} className="font-semibold text-cream text-left">{c.name}</button>
              <span className="block text-sm text-latte">
                <span className="sm:hidden" style={{ color: STAGES[c.lifecycle_stage].color }}>{STAGES[c.lifecycle_stage].label}, {lastOrder(c.last_purchase_date).toLowerCase()}</span>
                <span className="hidden sm:inline">{c.phone}</span>
              </span>
            </td>
            <td className="py-3 hidden sm:table-cell"><Stage id={c.lifecycle_stage} /></td>
            <td className="py-3 text-right font-semibold tabular-nums">{formatRupeesFull(c.total_spend)}</td>
            <td className="py-3 text-right tabular-nums text-latte hidden md:table-cell">{c.order_count}</td>
            <td className="py-3 text-right text-latte hidden sm:table-cell">{lastOrder(c.last_purchase_date)}</td>
            <td className="py-3 pl-8 hidden md:table-cell"><Health score={c.health_score} color={STAGES[c.lifecycle_stage].color} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const Stage = ({ id }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: STAGES[id].color }} />
    {STAGES[id].label}
  </span>
)

const Health = ({ score, color }) => (
  <span className="flex items-center gap-3">
    <span aria-hidden="true" className="w-20 h-1.5 rounded-full bg-roast-700 overflow-hidden">
      <span className="block h-full rounded-full" style={{ width: `${score}%`, background: color }} />
    </span>
    <span className="tabular-nums text-latte">{score}</span>
  </span>
)

function CustomerPanel({ id, onClose }) {
  const [customer, setCustomer] = useState(null)
  const [channel, setChannel] = useState(null)
  const [error, setError] = useState(false)
  const closeButton = useRef(null)

  const load = useCallback(() => {
    setError(false)
    let current = true
    getCustomer(id).then(r => current && setCustomer(r.data)).catch(e => { console.error(e); if (current) setError(true) })
    getChannelProfile(id).then(r => current && setChannel(r.data)).catch(console.error)
    return () => { current = false }
  }, [id])
  useEffect(() => {
    setCustomer(null)
    setChannel(null)
    return load()
  }, [load])

  useEffect(() => {
    const before = document.activeElement
    closeButton.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.() }
  }, [])

  const biggest = Math.max(1, ...(customer?.orders.map(o => o.amount) || []))
  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-black/50"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={QUICK} onClick={onClose}
      />
      <motion.aside
        role="dialog" aria-modal="true" aria-label={customer?.name || 'Customer'}
        className="fixed z-50 inset-y-0 right-0 w-full sm:w-[440px] bg-[#fbecd3] text-roast-900 overflow-y-auto"
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={STANDARD}
      >
        <div className="p-6">
          <button ref={closeButton} onClick={onClose} aria-label="Close" className="float-right -mr-2 -mt-1 p-2 rounded-lg hover:bg-roast-100"><X size={20} /></button>
          {error ? (
            <div className="pt-2">
              <p role="alert" className="font-medium">Could not load this customer.</p>
              <button onClick={load} className="btn-gold mt-3">Try again</button>
            </div>
          ) : !customer ? (
            <div role="status" aria-label="Loading customer" className="animate-pulse space-y-4">
              <div className="h-9 w-56 rounded bg-roast-100" /><div className="h-40 rounded-xl bg-roast-100" />
            </div>
          ) : (
            <>
              <h2 className="font-display text-4xl leading-none text-balance">{customer.name}</h2>
              <p className="mt-2 text-roast-600">{customer.phone}{customer.email && <><br />{customer.email}</>}</p>

              <p className="mt-6 leading-none">
                <span className="font-display text-5xl">{formatRupeesFull(customer.total_spend)}</span>
                <span className="block mt-2 text-roast-600">
                  over {customer.order_count} orders. {STAGES[customer.lifecycle_stage].label}, last ordered {lastOrder(customer.last_purchase_date).toLowerCase()}.
                </span>
              </p>

              {channel && (
                <section className="mt-7 pt-5 border-t border-roast-200">
                  <h3 className="font-display text-xl">Best reached on {CHANNELS[channel.recommended_channel]}</h3>
                  <p className="text-roast-600 mt-1">
                    {channel.data_points
                      ? `Based on ${channel.data_points} past ${channel.data_points === 1 ? 'message' : 'messages'}, so confidence is ${channel.confidence}.`
                      : 'This is their own preference. No messages have reached them yet.'}
                  </p>
                </section>
              )}

              <section className="mt-7 pt-5 border-t border-roast-200">
                <h3 className="font-display text-xl mb-3">Orders</h3>
                <ol className="space-y-3">
                  {customer.orders.map(o => (
                    <li key={o.id}>
                      <div className="flex justify-between gap-4 leading-tight">
                        <span>{o.product_name}<span className="block text-sm text-roast-600">{formatDay(parseApiDate(o.purchased_at))}</span></span>
                        <span className="font-semibold tabular-nums">{formatRupeesFull(o.amount)}</span>
                      </div>
                      <span aria-hidden="true" className="block mt-1.5 h-1 rounded-full bg-roast-400" style={{ width: `${(o.amount / biggest) * 100}%` }} />
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </div>
      </motion.aside>
    </>
  )
}
