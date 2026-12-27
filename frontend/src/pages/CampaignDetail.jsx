import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { getCampaign, getCampaignActivity, sendCampaign } from '../lib/api'
import { describeSegment, formatDay, segmentColor, STATUS } from '../lib/campaigns'
import { formatPercent, formatRupeesFull, parseApiDate } from '../lib/utils'
import { GOLD } from '../lib/stages'
import useMediaQuery from '../lib/useMediaQuery'
import { results } from '../agent/agentStore'
import Phone from '../agent/Phone'
import BeanRow, { beanScale } from '../components/BeanRow'
import CountUp from '../components/CountUp'
import ErrorState from '../components/ErrorState'
import { useToast } from '../components/Toast'

// The backend marks a campaign completed once every message is out, but opens, orders and
// replies keep arriving after that, so keep checking for a while.
const SETTLE_MS = 6 * 60 * 1000

export default function CampaignDetail() {
  const { id } = useParams()
  const [campaign, setCampaign] = useState(null)
  const [activity, setActivity] = useState(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const toast = useToast()

  const load = useCallback(async () => {
    const [c, a] = await Promise.all([getCampaign(id), getCampaignActivity(id)])
    setCampaign(c.data)
    setActivity(a.data)
  }, [id])

  const loadFirst = useCallback(() => {
    setError(null)
    load().catch(e => setError(e.response?.status === 404
      ? { message: 'This campaign does not exist. It may have been deleted.' }
      : { message: 'Could not load this campaign. Check that the backend is running.', canRetry: true }))
  }, [load])
  useEffect(() => { setCampaign(null); loadFirst() }, [loadFirst])

  const status = campaign?.status
  const sentAt = campaign?.sent_at
  useEffect(() => {
    const settling = () => sentAt && Date.now() - parseApiDate(sentAt).getTime() < SETTLE_MS
    if (status !== 'live' && !settling()) return
    const timer = setInterval(() => {
      if (status !== 'live' && !settling()) clearInterval(timer)
      else load().catch(console.error)
    }, 3000)
    return () => clearInterval(timer)
  }, [status, sentAt, load])

  const send = async () => {
    setSending(true)
    try {
      await sendCampaign(id)
      await load()
    } catch (e) {
      console.error(e)
      toast(e.response?.data?.detail || 'The campaign was not sent. Check your connection and try again.', 'error')
    }
    setSending(false)
  }

  const back = (
    <Link to="/campaigns" className="btn-ghost !px-2 -ml-2 inline-flex items-center gap-2 mb-4">
      <ArrowLeft size={16} /> All campaigns
    </Link>
  )
  const page = (children) => (
    <div className="flex-1 overflow-y-auto scrollbar-thin">
      <div className="max-w-6xl mx-auto px-4 py-6 md:px-8">{back}{children}</div>
    </div>
  )

  if (error) return page(<ErrorState message={error.message} onRetry={error.canRetry ? loadFirst : undefined} />)
  if (!campaign) {
    return page(
      <div role="status" aria-label="Loading campaign" className="animate-pulse">
        <div className="h-14 w-96 max-w-full rounded-lg bg-roast-800 mb-10" />
        <div className="h-96 rounded-2xl bg-roast-800" />
      </div>,
    )
  }

  const waiting = status === 'draft' || status === 'scheduled'
  const sample = campaign.sample_message
  const r = results(activity)
  return page(
    <>
      <header className="flex flex-wrap items-end justify-between gap-5 mb-10">
        <div>
          <h1 className="font-display text-4xl md:text-6xl leading-none tracking-[-0.01em] text-balance">{campaign.name}</h1>
          <p className="mt-3 text-lg text-latte">
            {STATUS[status]}{!waiting && sentAt && ` ${formatDay(parseApiDate(sentAt))}`}. {describeSegment(campaign.segment_criteria)}.
          </p>
        </div>
        {waiting && (
          <button onClick={send} disabled={sending} className="btn-gold !px-6 !py-3 !text-base">
            {sending ? 'Sending' : `Approve and send to ${campaign.total_customers}`}
          </button>
        )}
      </header>

      <div className={`grid gap-10 ${sample ? 'lg:grid-cols-[minmax(0,1fr)_260px]' : ''}`}>
        <div className="space-y-12 min-w-0">
          {r.total > 0 ? (
            <Funnel r={r} color={segmentColor(campaign.segment_criteria)} waiting={waiting} />
          ) : campaign.memory ? (
            <SavedResults memory={campaign.memory} />
          ) : (
            <p className="text-latte">There are no message records for this campaign.</p>
          )}
          <Notes campaign={campaign} showRevenue={r.total > 0} />
        </div>
        {sample && (
          <div className="justify-self-center lg:justify-self-end">
            <Phone
              size={{ width: 260, height: 460 }}
              message={sample.text}
              replies={activity?.replies.slice(-3)}
              more={activity?.replies.length ? `${activity.replies.length} ${activity.replies.length === 1 ? 'reply' : 'replies'} so far` : `As ${sample.customer_name.split(' ')[0]} sees it`}
            />
          </div>
        )}
      </div>
    </>,
  )
}

function Funnel({ r, color, waiting }) {
  const narrow = useMediaQuery('(max-width: 767px)')
  const scale = beanScale(r.total)
  const rate = (n, of, what) => (of > 0 ? `${formatPercent(n / of)} of ${what}` : ' ')
  const rows = waiting
    ? [{ label: 'waiting to be sent', n: r.waiting, color }]
    : [
        { label: 'delivered', n: r.delivered, note: rate(r.delivered, r.sent, 'sent'), color },
        { label: 'opened', n: r.opened, note: rate(r.opened, r.delivered, 'delivered'), color },
        { label: 'tapped the link', n: r.clicked, note: rate(r.clicked, r.opened, 'opened'), color },
        { label: r.orders === 1 ? 'order' : 'orders', n: r.orders, note: rate(r.orders, r.clicked, 'tapped'), color: GOLD },
      ]
  return (
    <section aria-label="Results">
      <ol className="space-y-7">
        {rows.map(row => (
          <li key={row.label} className="grid md:grid-cols-[190px_minmax(0,1fr)] gap-x-6 gap-y-2 items-start">
            <p className="leading-none">
              <span className="font-display text-5xl" style={{ color: row.color }}><CountUp value={row.n} intro={false} /></span>
              <span className="ml-2.5 md:ml-0 md:block md:mt-1.5 text-[17px] text-cream">{row.label}</span>
              <span className="ml-2.5 md:ml-0 md:block md:mt-1 text-sm text-latte">{row.note}</span>
            </p>
            {row.n > 0 && <div className="md:pt-1.5"><BeanRow count={row.n} scale={scale} color={row.color} columns={narrow ? 26 : 38} /></div>}
          </li>
        ))}
      </ol>
      <p className="mt-6 text-latte text-[15px]">
        {scale === 1 ? 'Each bean is one customer.' : `Each bean is ${scale} customers.`}
        {r.failed > 0 && ` ${r.failed} could not be delivered.`}
        {r.waiting > 0 && !waiting && ` ${r.waiting} still to send.`}
        {r.declined > 0 && ` ${r.declined} asked to stop or complained.`}
      </p>
    </section>
  )
}

function SavedResults({ memory }) {
  return (
    <section aria-label="Results">
      <dl className="flex flex-wrap gap-x-12 gap-y-6">
        {[['opened', formatPercent(memory.open_rate)], ['tapped the link', formatPercent(memory.click_rate)], ['converted', formatPercent(memory.conversion_rate)]].map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-[17px] mt-1">{label}</dt>
            <dd className="font-display text-6xl leading-none">{value}</dd>
          </div>
        ))}
        <div className="flex flex-col-reverse">
          <dt className="text-[17px] mt-1">est. recovered</dt>
          <dd className="font-display text-6xl leading-none text-[#ffc53d]">{formatRupeesFull(memory.revenue_recovered)}</dd>
        </div>
      </dl>
      <p className="mt-6 text-latte text-[15px]">Only totals were kept for this campaign, so there is no customer-by-customer view.</p>
    </section>
  )
}

function Notes({ campaign, showRevenue }) {
  const learned = campaign.memory?.learnings || {}
  const notes = [
    ['Why this campaign', campaign.ai_reasoning],
    ['Needs attention', learned.anomaly_alert],
    ['What worked', learned.what_worked],
    ["What didn't", learned.what_didnt],
    ['Next time', learned.next_time],
  ].filter(([, text]) => text)
  if (!notes.length && !showRevenue) return null
  return (
    <section aria-label="Notes" className="border-t border-roast-700 pt-7">
      <dl className="grid sm:grid-cols-2 gap-x-10 gap-y-6">
        {notes.map(([label, text]) => (
          <div key={label}>
            <dt className="font-display text-xl">{label}</dt>
            <dd className="text-latte mt-1 max-w-prose leading-relaxed">{text}</dd>
          </div>
        ))}
        {showRevenue && (
          <div>
            <dt className="font-display text-xl">Amount at stake</dt>
            <dd className="text-latte mt-1">{formatRupeesFull(campaign.estimated_revenue || 0)}, estimated when the campaign was planned.</dd>
          </div>
        )}
      </dl>
    </section>
  )
}
