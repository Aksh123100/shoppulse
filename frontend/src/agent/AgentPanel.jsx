import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeft, MessageCircle } from 'lucide-react'
import { STAGES } from '../lib/stages'
import { STANDARD } from '../lib/motion'
import { formatRupeesFull, timeAgo } from '../lib/utils'
import { approve, close, draft, jobFor, open, restoreSkipped, results, saveEdit, setEditing, skip } from './agentStore'
import { personalise, unknownPlaceholders } from './message'
import { Bubble } from './Phone'
import Steps from './Steps'

// Buttons differ by surface: cream for the leading card, roast for the rest
const TONES = {
  cream: {
    card: 'bg-[#fbecd3] text-roast-900', soft: 'text-roast-600', amount: 'text-roast-900',
    quiet: 'border-roast-300 text-roast-800 hover:bg-roast-100', field: 'bg-white border-roast-300 text-roast-900',
    empty: 'border-roast-200 text-roast-600 hover:border-roast-400 hover:bg-white',
  },
  roast: {
    card: 'bg-roast-800 text-cream', soft: 'text-latte', amount: 'text-cream',
    quiet: 'border-roast-500 text-cream hover:bg-roast-700', field: 'bg-roast-900 border-roast-500 text-cream',
    empty: 'border-roast-600 text-latte hover:border-roast-400 hover:bg-roast-700',
  },
}

export default function AgentPanel({ opportunities, agent, onHighlight, flat, typing, scannedAt }) {
  const shown = opportunities.filter(o => !agent.skipped.includes(o.id))
  const opened = shown.find(o => o.id === agent.openId)

  if (opened) {
    return <OpenOpportunity key={opened.id} opp={opened} job={jobFor(agent, opened.id)} editing={agent.editing} flat={flat} typing={typing} />
  }

  return (
    <div className="space-y-3">
      {shown.map((opp, i) => (
        <OpportunityCard
          key={opp.id}
          opp={opp}
          job={jobFor(agent, opp.id)}
          tone={i === 0 ? 'cream' : 'roast'}
          onHighlight={onHighlight}
        />
      ))}
      {shown.length === 0 && (
        <p className="rounded-2xl bg-roast-800 text-latte p-6">
          {opportunities.length ? 'You skipped every opportunity.' : 'The agent has not found any opportunities yet. It checks every minute.'}
        </p>
      )}
      <p className="text-sm text-mocha px-1">
        The agent checks every customer once a minute{scannedAt && `. Last check ${timeAgo(scannedAt)}`}. Nothing is sent until you approve it.
      </p>
      {agent.skipped.length > 0 && (
        <button onClick={restoreSkipped} className="btn-ghost w-full">
          Bring back {agent.skipped.length} skipped
        </button>
      )}
    </div>
  )
}

const channelText = ({ whatsapp, sms }) =>
  [whatsapp && `${whatsapp} on WhatsApp`, sms && `${sms} by SMS`].filter(Boolean).join(', ')

function Heading({ opp, tone, big }) {
  const t = TONES[tone]
  return (
    <div className="flex items-start justify-between gap-4">
      <h2 className={`font-display leading-[1.12] text-balance ${big ? 'text-[26px]' : 'text-xl'}`}>{opp.title}</h2>
      <p className={`font-display flex-shrink-0 leading-[1.12] ${big ? 'text-[26px]' : 'text-xl'} ${t.amount}`}>
        {formatRupeesFull(opp.revenue_at_stake)}
      </p>
    </div>
  )
}

function OpportunityCard({ opp, job, tone, onHighlight }) {
  const t = TONES[tone]
  const big = tone === 'cream'
  const hover = {
    onPointerEnter: () => onHighlight(opp.segment_criteria),
    onPointerLeave: () => onHighlight(null),
    onFocus: () => onHighlight(opp.segment_criteria),
    onBlur: () => onHighlight(null),
  }
  return (
    <article className={`rounded-2xl ${t.card} ${big ? 'p-5' : 'px-5 py-4'}`} {...hover}>
      <Heading opp={opp} tone={tone} big={big} />
      <p className={`mt-1.5 text-[15px] leading-snug ${t.soft}`}>
        <span
          aria-hidden="true"
          className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 ring-1 ring-black/50"
          style={{ background: STAGES[opp.segment_criteria.lifecycle_stage].color }}
        />
        {opp.subtitle}. {opp.ai_reasoning}
      </p>
      <Preview opp={opp} job={job} tone={tone} />
      <Actions opp={opp} job={job} tone={tone} />
    </article>
  )
}

function Preview({ opp, job, tone }) {
  if (job.status === 'sent') return <Outcome job={job} tone={tone} compact />
  if (job.message) {
    return (
      <Bubble className="mt-3 px-3 py-2 text-sm leading-snug line-clamp-3">
        {personalise(job.message, job.segment?.sample)}
      </Bubble>
    )
  }
  return (
    <button
      onClick={() => open(opp.id)}
      className={`mt-3 w-full text-left rounded-xl rounded-tl-sm border border-dashed px-3 py-2 text-sm flex items-center gap-2.5 transition-colors ${TONES[tone].empty}`}
    >
      <MessageCircle size={16} className="flex-shrink-0" />
      {job.status === 'drafting' ? 'The agent is writing this message' : 'No message yet. Have the agent write it'}
    </button>
  )
}

function Actions({ opp, job, tone, onEdit, typing }) {
  const t = TONES[tone]
  const quiet = `rounded-lg border px-3 sm:px-4 py-2 text-[15px] font-medium transition-colors ${t.quiet}`

  if (job.status === 'sent') {
    return (
      <div className="flex gap-2 mt-4">
        {onEdit
          ? <Link to={`/campaigns/${job.campaignId}`} className={quiet}>Full results</Link>
          : <button onClick={() => open(opp.id)} className={quiet}>Watch replies</button>}
      </div>
    )
  }

  const unknown = job.draft ? unknownPlaceholders(job.draft.message) : []
  const ready = job.status === 'ready' && !typing && unknown.length === 0
  return (
    <>
      {unknown.length > 0 && (
        <p className="mt-3 text-sm font-medium">Edit the message first: {unknown.join(', ')} would be sent as written.</p>
      )}
      {job.error && job.status === 'ready' && <p role="alert" className="mt-3 text-sm font-medium">{job.error}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        {job.status === 'idle' ? (
          <button onClick={() => open(opp.id)} className="btn-gold">Draft message</button>
        ) : (
          <button onClick={() => { open(opp.id); approve(opp.id) }} disabled={!ready} className="btn-gold">
            {job.status === 'approving' ? 'Sending' : `Approve and send to ${job.segment?.count ?? opp.customer_count}`}
          </button>
        )}
        {job.status !== 'idle' && (
          <button onClick={onEdit || (() => open(opp.id, { edit: true }))} disabled={job.status === 'drafting' || job.status === 'approving' || typing} className={`${quiet} disabled:opacity-40`}>
            Edit
          </button>
        )}
        <button onClick={() => skip(opp.id)} disabled={job.status === 'approving'} className={`${quiet} disabled:opacity-40`}>Skip</button>
      </div>
    </>
  )
}

function OpenOpportunity({ opp, job, editing, flat, typing }) {
  useEffect(() => {
    ;['agent-panel', 'live-page'].forEach(id => document.getElementById(id)?.scrollTo(0, 0))
  }, [])

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={STANDARD}>
      <button onClick={close} className="btn-ghost !px-2 mb-2 flex items-center gap-2">
        <ArrowLeft size={16} /> All opportunities
      </button>
      <article className={`rounded-2xl p-5 ${TONES.cream.card}`}>
        <Heading opp={opp} tone="cream" big />
        <p className={`mt-1.5 text-[15px] leading-snug ${TONES.cream.soft}`}>{opp.subtitle}.</p>

        {job.status === 'sent' ? (
          <Outcome job={job} tone="cream" />
        ) : (
          <div className="mt-4 pt-4 border-t border-roast-200">
            <Steps steps={job.steps} />
          </div>
        )}

        {job.status === 'failed' && !editing && (
          <div className="mt-4">
            <p role="alert" className="text-[15px] font-medium text-red-800">{job.error}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              <button onClick={() => draft(opp.id)} className="btn-gold">Try again</button>
              <button onClick={() => setEditing(true)} className={`rounded-lg border px-4 py-2 text-[15px] font-medium ${TONES.cream.quiet}`}>Write it myself</button>
            </div>
          </div>
        )}

        {editing ? (
          <Editor opp={opp} job={job} onDone={() => setEditing(false)} />
        ) : job.draft && !typing && (
          <div className="mt-4 pt-4 border-t border-roast-200 text-[15px] leading-snug">
            <p className="font-semibold">{job.draft.name}</p>
            {job.draft.reasoning && <p className={TONES.cream.soft}>{job.draft.reasoning}</p>}
            {flat && (
              <Bubble className="mt-3 px-3 py-2">{personalise(job.draft.message, job.segment?.sample)}</Bubble>
            )}
            {job.status !== 'sent' && job.segment && (
              <p className={`mt-2 ${TONES.cream.soft}`}>Goes to {channelText(job.segment.channels)}.</p>
            )}
          </div>
        )}
        {!editing && job.status !== 'failed' && (
          <Actions opp={opp} job={job} tone="cream" typing={typing} onEdit={() => setEditing(true)} />
        )}
      </article>
      {job.status !== 'sent' && job.status !== 'approving' && (
        <Link to="/campaigns/new" state={{ opportunity: opp }} className="btn-ghost block w-fit mx-auto mt-2">Talk it through with the agent</Link>
      )}
    </motion.div>
  )
}

function Editor({ opp, job, onDone }) {
  const [name, setName] = useState(job.draft?.name || opp.title)
  const [message, setMessage] = useState(job.draft?.message || '')
  const field = `w-full rounded-lg border px-3 py-2 text-[15px] ${TONES.cream.field}`
  const valid = name.trim() && message.trim()
  return (
    <form
      className="mt-4 pt-4 border-t border-roast-200"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        saveEdit(opp.id, { name: name.trim(), message: message.trim() })
        onDone()
      }}
    >
      <label className="block text-sm font-medium mb-1" htmlFor="campaign-name">Campaign name</label>
      <input id="campaign-name" value={name} maxLength={120} onChange={e => setName(e.target.value)} className={field} />
      <label className="block text-sm font-medium mt-3 mb-1" htmlFor="campaign-message">Message</label>
      <textarea id="campaign-message" rows={6} value={message} maxLength={1000} onChange={e => setMessage(e.target.value)} className={`${field} resize-none leading-snug`} autoFocus />
      <p className={`text-sm mt-1 ${TONES.cream.soft}`}>
        {'{name}, {days} and {order_count} are filled in for each customer.'}
      </p>
      <div className="flex gap-2 mt-4">
        <button type="submit" disabled={!valid} className="btn-gold">Save changes</button>
        <button type="button" onClick={onDone} className={`rounded-lg border px-4 py-2 text-[15px] font-medium ${TONES.cream.quiet}`}>Cancel</button>
      </div>
    </form>
  )
}

function Outcome({ job, tone, compact }) {
  const r = results(job.activity)
  const t = TONES[tone]
  if (!r) return <p className={`mt-3 text-[15px] ${t.soft}`}>Sending the first messages.</p>
  const wins = [[r.replies, r.replies === 1 ? 'reply' : 'replies'], [r.orders, r.orders === 1 ? 'order' : 'orders']]
  return (
    <div className={compact ? 'mt-3' : 'mt-4 pt-4 border-t border-roast-200'}>
      <div className="flex gap-7">
        {wins.map(([n, label]) => (
          <p key={label} className="leading-none">
            <span className={`font-display tabular-nums ${compact ? 'text-3xl' : 'text-5xl'}`}>{n}</span>
            <span className={`ml-2 text-[15px] ${t.soft}`}>{label}</span>
          </p>
        ))}
      </div>
      {!compact && (
        <>
          <dl className="mt-5 space-y-2 text-[15px]">
            {[['Sent', r.sent], ['Delivered', r.delivered], ['Opened', r.opened], ['Could not be delivered', r.failed]].map(([label, n]) => (
              <div key={label} className="relative flex justify-between py-1">
                <dt>{label}</dt>
                <dd className="font-semibold tabular-nums">{n}</dd>
                <span className="absolute left-0 right-0 bottom-0 h-[3px] rounded-full bg-roast-100 overflow-hidden" aria-hidden="true">
                  <span className="block h-full bg-roast-500 origin-left transition-transform duration-500" style={{ transform: `scaleX(${n / r.total})` }} />
                </span>
              </div>
            ))}
          </dl>
          <p className={`mt-4 text-sm ${t.soft}`}>
            Beans turn gold when that customer replies or orders.
            {r.declined > 0 && ` ${r.declined} asked us to stop or complained; they stay as they are.`}
          </p>
        </>
      )}
    </div>
  )
}
