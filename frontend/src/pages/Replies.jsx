import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft } from 'lucide-react'
import { getFlaggedReplies, respondToReply } from '../lib/api'
import { setPendingReplies } from '../lib/pendingReplies'
import { STAGES } from '../lib/stages'
import { STANDARD } from '../lib/motion'
import { formatRupeesFull, timeAgo } from '../lib/utils'
import { Bubble } from '../agent/Phone'
import ErrorState from '../components/ErrorState'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/Toast'

const KIND = { sensitive: 'Complaint', unsubscribe: 'Wants to stop', simple: 'Question' }

export default function Replies() {
  const [replies, setReplies] = useState(null)
  const [error, setError] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  const load = () => {
    setError(false)
    getFlaggedReplies()
      .then(r => { setReplies(r.data); setPendingReplies(r.data.length) })
      .catch(e => { console.error(e); setError(true) })
  }
  useEffect(load, [])

  // On wide screens something is always open; on phones the list comes first
  const open = replies?.find(r => r.id === openId)
  const shown = open || replies?.[0]

  const save = async (e) => {
    e.preventDefault()
    const text = drafts[shown.id]?.trim()
    if (!text || saving) return
    setSaving(true)
    try {
      await respondToReply(shown.id, text)
      const left = replies.filter(r => r.id !== shown.id)
      setReplies(left)
      setPendingReplies(left.length)
      setOpenId(null)
      toast(`Response to ${shown.customer_name} saved`)
    } catch (err) {
      console.error(err)
      toast('Your response was not saved. Check your connection and try again.', 'error')
    }
    setSaving(false)
  }

  return (
    <div className="flex-1 overflow-y-auto scrollbar-thin">
      <div className="max-w-6xl mx-auto px-4 py-8 md:px-8 md:py-10">
        <PageHeader title="Replies">
          {replies?.length
            ? `${replies.length} ${replies.length === 1 ? 'customer needs' : 'customers need'} an answer from a person. The agent handled the rest.`
            : 'The agent answers simple replies itself and passes the difficult ones to you.'}
        </PageHeader>

        {error && !replies ? (
          <ErrorState message="Could not load replies. Check that the backend is running." onRetry={load} />
        ) : !replies ? (
          <div role="status" aria-label="Loading replies" className="h-96 rounded-2xl bg-roast-800 animate-pulse" />
        ) : replies.length === 0 ? (
          <p className="rounded-2xl bg-roast-800 text-latte px-6 py-14 text-center text-lg">Nobody is waiting for you.</p>
        ) : (
          <div className="grid md:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
            <ul className={open ? 'hidden md:block' : ''}>
              <AnimatePresence initial={false}>
                {replies.map(r => (
                  <motion.li
                    key={r.id} layout="position"
                    exit={{ opacity: 0, x: -40 }} transition={STANDARD}
                    className="border-b border-roast-700"
                  >
                    <button
                      onClick={() => setOpenId(r.id)}
                      aria-current={shown.id === r.id ? 'true' : undefined}
                      className={`w-full text-left px-4 py-3.5 rounded-lg transition-colors ${shown.id === r.id ? 'md:bg-roast-700' : 'hover:bg-roast-800'}`}
                    >
                      <span className="flex justify-between gap-3">
                        <span className="font-semibold text-cream">{r.customer_name}</span>
                        <span className="text-sm text-latte flex-shrink-0">{timeAgo(r.created_at)}</span>
                      </span>
                      <span className="block text-latte text-[15px] truncate">{r.message}</span>
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>

            <article className={`rounded-2xl bg-[#fbecd3] text-roast-900 p-5 md:p-7 ${open ? '' : 'hidden md:block'}`}>
              <button onClick={() => setOpenId(null)} className="md:hidden flex items-center gap-2 -ml-1 mb-4 font-medium"><ArrowLeft size={16} /> All replies</button>
              <h2 className="font-display text-3xl leading-none">{shown.customer_name}</h2>
              <p className="text-roast-600 mt-2">
                {KIND[shown.reply_type]}. {STAGES[shown.customer_stage].label} customer, {formatRupeesFull(shown.customer_spend)} spent.{' '}
                <Link to={`/customers?customer=${shown.customer_id}`} className="underline underline-offset-2 text-roast-900">See orders</Link>
              </p>

              <div className="mt-6 rounded-xl bg-[#efe0c6] p-4 space-y-3">
                {shown.original_message && (
                  <div className="max-w-[85%]">
                    <Bubble className="px-3.5 py-2.5">{shown.original_message}</Bubble>
                    <p className="text-sm text-roast-600 mt-1">
                      From <Link to={`/campaigns/${shown.campaign_id}`} className="underline underline-offset-2">{shown.campaign_name}</Link>
                    </p>
                  </div>
                )}
                <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-tr-sm bg-white px-3.5 py-2.5 text-lg leading-snug">{shown.message}</p>
              </div>

              <form onSubmit={save} className="mt-5">
                <label htmlFor="response" className="font-semibold">Your response</label>
                <textarea
                  id="response" rows={4}
                  value={drafts[shown.id] || ''}
                  onChange={e => setDrafts(d => ({ ...d, [shown.id]: e.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-roast-300 bg-white px-3.5 py-2.5 resize-none leading-snug"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
                  <p className="text-sm text-roast-600 max-w-[46ch]">Saving clears this from your list. ShopPulse does not deliver responses yet, so contact the customer yourself.</p>
                  <button type="submit" disabled={!drafts[shown.id]?.trim() || saving} className="btn-gold">{saving ? 'Saving' : 'Save response'}</button>
                </div>
              </form>
            </article>
          </div>
        )}
      </div>
    </div>
  )
}
