import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { getCampaign, sendCampaign, streamChat } from '../lib/api'
import { STAGES } from '../lib/stages'
import { STANDARD } from '../lib/motion'
import { describeSegment } from '../lib/campaigns'
import { formatRupeesFull } from '../lib/utils'
import Phone from '../agent/Phone'
import Steps from '../agent/Steps'
import FormattedMessage from '../components/FormattedMessage'
import { useToast } from '../components/Toast'

const IDEAS = [
  "Win back customers who haven't ordered in 30 days",
  'Thank our most loyal customers',
  'Reach customers who spent over ₹2,000 and went quiet',
]

// What the agent is told when the chat starts from an opportunity. The user sees a card instead.
const briefFor = (o) =>
  `Plan a campaign for this opportunity: ${o.title}. ${o.subtitle}. ` +
  `Use exactly these segment criteria: ${JSON.stringify(o.segment_criteria)}. ` +
  `Amount at stake: ₹${Math.round(o.revenue_at_stake)}.`

const emptyChat = { entries: [], history: [], campaign: null }

export default function CampaignBuilder() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const opportunity = state?.opportunity
  const key = `shoppulse_plan_${opportunity?.id || 'new'}`

  // entries: { role: 'user', text, prompt, card } or { role: 'agent', steps, text, error, done }
  const [chat, setChat] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(key)) || emptyChat } catch { return emptyChat }
  })
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [sample, setSample] = useState(null)
  const stream = useRef(null)
  const end = useRef(null)
  const field = useRef(null)

  useEffect(() => { sessionStorage.setItem(key, JSON.stringify(chat)) }, [key, chat])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [chat.entries])
  useEffect(() => () => stream.current?.abort(), [])

  const campaignId = chat.campaign?.id
  useEffect(() => {
    if (!campaignId) return setSample(null)
    getCampaign(campaignId).then(r => setSample(r.data)).catch(console.error)
  }, [campaignId])

  const ask = async (prompt, shown = {}) => {
    if (busy) return
    setBusy(true)
    const controller = new AbortController()
    stream.current = controller
    const history = chat.history
    setChat(c => ({
      ...c,
      entries: [...c.entries, { role: 'user', prompt, text: prompt, ...shown }, { role: 'agent', steps: [], text: '' }],
    }))
    const update = (change) => setChat(c => {
      const entries = [...c.entries]
      const last = entries[entries.length - 1]
      entries[entries.length - 1] = { ...last, ...change(last) }
      return { ...c, entries }
    })
    const onEvent = (event) => {
      if (controller.signal.aborted) return
      const { type, ...data } = event
      if (type === 'step') {
        update(a => ({
          steps: a.steps.some(s => s.id === data.id) ? a.steps.map(s => (s.id === data.id ? data : s)) : [...a.steps, data],
        }))
      } else if (type === 'text') update(a => ({ text: a.text + data.text }))
      else if (type === 'clear_text') update(() => ({ text: '' }))
      else if (type === 'reply') update(() => ({ text: data.text, done: true }))
      else if (type === 'error') update(a => ({ error: data.message, steps: a.steps.map(s => (s.status === 'running' ? { ...s, status: 'error' } : s)) }))
      else if (type === 'campaign') setChat(c => ({ ...c, campaign: data }))
      else if (type === 'history') setChat(c => ({ ...c, history: data.messages }))
    }
    try {
      await streamChat({ message: prompt, conversation_history: history }, onEvent, controller.signal)
    } catch (e) {
      if (controller.signal.aborted) return
      console.error(e)
      onEvent({ type: 'error', message: 'Could not reach the agent. Check that the backend is running.' })
    }
    setBusy(false)
    field.current?.focus()
  }

  useEffect(() => {
    if (!opportunity || chat.entries.length) return
    const timer = setTimeout(() => ask(briefFor(opportunity), { card: opportunity }))
    return () => clearTimeout(timer)
  }, [])

  const submit = (e) => {
    e?.preventDefault()
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    ask(text)
  }

  // An answer that never finished: the page was reloaded or left, or the agent failed
  const last = chat.entries[chat.entries.length - 1]
  const unfinished = !busy && last?.role === 'agent' && !last.done
  const retry = () => {
    const question = chat.entries[chat.entries.length - 2]
    setChat(c => ({ ...c, entries: c.entries.slice(0, -2) }))
    ask(question.prompt, { card: question.card, text: question.text })
  }

  const send = async () => {
    setSending(true)
    try {
      await sendCampaign(campaignId)
      setChat(emptyChat)
      sessionStorage.removeItem(key)
      navigate(`/campaigns/${campaignId}`)
    } catch (e) {
      console.error(e)
      toast(e.response?.data?.detail || 'The campaign was not sent. Check your connection and try again.', 'error')
      setSending(false)
    }
  }

  const canConfirm = !busy && last?.done && !campaignId
  return (
    <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden scrollbar-thin">
      <div className="lg:h-full lg:grid lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Plan with the agent" className="flex flex-col lg:min-h-0 min-h-full">
          <div className="flex-1 lg:min-h-0 lg:overflow-y-auto scrollbar-thin">
            <div className="max-w-2xl mx-auto px-4 md:px-8 py-8">
              <div className="flex items-start justify-between gap-4 mb-8">
                <h1 className="font-display text-4xl md:text-6xl leading-none tracking-[-0.01em] text-balance">Plan a campaign</h1>
                {chat.entries.length > 0 && !busy && (
                  <button onClick={() => { setChat(emptyChat); field.current?.focus() }} className="btn-ghost flex-shrink-0">Start over</button>
                )}
              </div>

              {chat.entries.length === 0 && (
                <>
                  <p className="text-lg text-latte max-w-prose">Say who you want to reach and why. The agent checks your customers and past campaigns, then proposes a plan. Nothing is sent until you approve it.</p>
                  <ul className="mt-6 border-t border-roast-700">
                    {IDEAS.map(idea => (
                      <li key={idea} className="border-b border-roast-700">
                        <button onClick={() => ask(idea)} className="w-full text-left py-3.5 px-3 -mx-3 rounded-lg text-lg hover:bg-roast-800 transition-colors">{idea}</button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <ol className="space-y-6" aria-live="polite">
                {chat.entries.map((entry, i) => (
                  <motion.li key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={STANDARD}>
                    {entry.role === 'user' ? <Request entry={entry} /> : <Answer entry={entry} busy={busy && i === chat.entries.length - 1} />}
                  </motion.li>
                ))}
              </ol>
              {unfinished && <button onClick={retry} className="btn-gold mt-4">Try again</button>}
              {canConfirm && <button onClick={() => ask('Go ahead')} className="btn-gold mt-5">Go ahead with this plan</button>}
              <div ref={end} />
            </div>
          </div>

          <form onSubmit={submit} className="sticky bottom-0 bg-roast-900 border-t border-roast-700">
            <div className="max-w-2xl mx-auto px-4 md:px-8 py-4 flex gap-3 items-end">
              <textarea
                ref={field} rows={2} value={input} aria-label="Message to the agent"
                placeholder={chat.entries.length ? 'Ask for a change' : 'Who do you want to reach?'}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) submit(e) }}
                className="input flex-1 resize-none !text-base leading-snug"
              />
              <button type="submit" disabled={!input.trim() || busy} className="btn-gold h-11">Ask</button>
            </div>
          </form>
        </section>

        <aside aria-label="Draft campaign" className="border-t lg:border-t-0 lg:border-l border-roast-700 lg:overflow-y-auto scrollbar-thin px-4 md:px-8 lg:px-6 py-8 flex flex-col items-center">
          {chat.campaign ? (
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={STANDARD} className="w-full flex flex-col items-center">
              <Phone
                size={{ width: 250, height: 400 }}
                message={sample?.sample_message?.text}
                waiting="Loading the message"
                more={sample?.sample_message && `As ${sample.sample_message.customer_name.split(' ')[0]} sees it`}
              />
              <h2 className="font-display text-2xl mt-6 text-center text-balance">{chat.campaign.name}</h2>
              {sample && <p className="text-latte text-center mt-1">{describeSegment(sample.segment_criteria)}</p>}
              <button onClick={send} disabled={sending || busy} className="btn-gold mt-5 w-full max-w-[280px] !py-3 !text-base">
                {sending ? 'Sending' : `Approve and send to ${chat.campaign.count}`}
              </button>
              <p className="text-sm text-latte mt-3 text-center">Saved as a draft in Campaigns.</p>
            </motion.div>
          ) : (
            <div className="hidden lg:flex flex-col items-center">
              <Phone size={{ width: 250, height: 400 }} waiting="Your campaign appears here once you agree a plan" more=" " />
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

function Request({ entry }) {
  if (entry.card) {
    const { card } = entry
    return (
      <article className="rounded-2xl bg-[#fbecd3] text-roast-900 p-5">
        <div className="flex items-start justify-between gap-4 font-display text-2xl leading-tight">
          <h2>{card.title}</h2>
          <p>{formatRupeesFull(card.revenue_at_stake)}</p>
        </div>
        <p className="mt-1.5 text-roast-600">
          <span aria-hidden="true" className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 ring-1 ring-black/50" style={{ background: STAGES[card.segment_criteria.lifecycle_stage]?.color }} />
          {card.subtitle}.
        </p>
      </article>
    )
  }
  return <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-md bg-roast-700 px-4 py-2.5 text-lg leading-snug whitespace-pre-wrap">{entry.text}</p>
}

function Answer({ entry, busy }) {
  return (
    <div>
      {entry.steps.length > 0 && (
        <div className="text-latte border-l-2 border-roast-700 pl-4"><Steps steps={entry.steps} /></div>
      )}
      {entry.text && <div className="mt-4 text-lg leading-relaxed text-cream"><FormattedMessage content={entry.text} /></div>}
      {entry.error && <p role="alert" className="mt-4 text-red-300">{entry.error}</p>}
      {!busy && !entry.done && !entry.error && <p className="mt-4 text-latte">This answer was interrupted.</p>}
    </div>
  )
}
