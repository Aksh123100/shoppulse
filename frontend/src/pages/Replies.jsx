import { useState, useEffect } from 'react'
import { getFlaggedReplies, respondToReply } from '../lib/api'
import { parseApiDate } from '../lib/utils'
import { useToast } from '../components/Toast'
import ErrorState from '../components/ErrorState'
import { MessageSquare, Check, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react'

export default function Replies() {
  const [replies, setReplies] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState(null)
  const [responseTexts, setResponseTexts] = useState({})
  const [responding, setResponding] = useState({})
  const [done, setDone] = useState({})

  const [error, setError] = useState(false)
  const toast = useToast()

  const load = () => {
    setLoading(true)
    setError(false)
    getFlaggedReplies()
      .then(r => setReplies(r.data || []))
      .catch(e => { console.error(e); setError(true) })
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const handleToggle = (id) => {
    setExpandedId(prev => prev === id ? null : id)
    // Set default response if empty
    if (!responseTexts[id]) {
      setResponseTexts(t => ({
        ...t,
        [id]: 'We apologise for any inconvenience. Your feedback has been noted and you have been removed from our list.'
      }))
    }
  }

  const handleRespond = async (reply) => {
    const text = responseTexts[reply.id]
    if (!text?.trim()) return
    setResponding(r => ({ ...r, [reply.id]: true }))
    try {
      await respondToReply(reply.id, text)
      setDone(d => ({ ...d, [reply.id]: true }))
      setExpandedId(null)
      // Remove from list after short delay
      setTimeout(() => {
        setReplies(prev => prev.filter(r => r.id !== reply.id))
        setDone(d => { const n = { ...d }; delete n[reply.id]; return n })
      }, 1200)
    } catch (err) {
      console.error(err)
      toast('Your response was not saved. Check your connection and try again.', 'error')
    }
    setResponding(r => ({ ...r, [reply.id]: false }))
  }

  const replyTypeBadge = (type) => {
    if (type === 'sensitive') return 'badge-critical'
    if (type === 'unsubscribe') return 'badge-high'
    return 'badge-medium'
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 scrollbar-thin">
      <div className="mb-6">
        <h1 className="section-title mb-1">Flagged Replies</h1>
        <p className="text-latte text-sm">
          Customer replies that need your attention.{' '}
          {replies.length > 0 && (
            <span className="text-orange-400 font-medium">{replies.length} pending</span>
          )}
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array(3).fill(0).map((_, i) => (
            <div key={i} className="card h-20 animate-pulse bg-roast-700" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message="Could not load replies. Check that the backend is running." onRetry={load} />
      ) : replies.length === 0 ? (
        <div className="card text-center py-16">
          <MessageSquare size={32} className="mx-auto text-mocha mb-3" />
          <p className="text-latte">No flagged replies right now. You're all caught up.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {replies.map(r => {
            const isExpanded = expandedId === r.id
            const isDone = done[r.id]
            return (
              <div
                key={r.id}
                className={`card transition-all ${isDone ? 'border-emerald-800 bg-emerald-950/20' : 'border-orange-800 bg-orange-950/10'}`}
              >
                {/* Reply header */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-medium text-cream text-sm">{r.customer_name}</p>
                      <span className={`badge ${replyTypeBadge(r.reply_type)}`}>
                        {r.reply_type}
                      </span>
                    </div>
                    <p className="text-xs text-latte mb-2">
                      {parseApiDate(r.created_at).toLocaleString('en-IN', {
                        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                        timeZone: 'Asia/Kolkata'
                      })}
                    </p>
                    <p className="text-sm text-roast-200 bg-roast-900/60 rounded-lg p-3 italic">
                      "{r.message}"
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {isDone ? (
                      <span className="badge badge-success">
                        <Check size={10} /> Saved
                      </span>
                    ) : (
                      <button
                        onClick={() => handleToggle(r.id)}
                        className="btn-secondary flex items-center gap-1.5"
                      >
                        Respond
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline reply composer */}
                {isExpanded && !isDone && (
                  <div className="mt-4 pt-4 border-t border-roast-700">
                    <p className="text-xs text-latte font-medium mb-2">Your response</p>
                    <textarea
                      aria-label={`Response to ${r.customer_name}`}
                      rows={3}
                      className="input w-full resize-none text-sm leading-relaxed mb-3"
                      value={responseTexts[r.id] || ''}
                      onChange={e => setResponseTexts(t => ({ ...t, [r.id]: e.target.value }))}
                      placeholder="Type your response..."
                    />
                    <div className="flex flex-wrap gap-3 items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs text-mocha">
                        <AlertTriangle size={11} className="text-orange-400" />
                        This saves your response and clears the flag. It is not delivered to the customer yet.
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => setExpandedId(null)} className="btn-ghost">
                          Cancel
                        </button>
                        <button
                          onClick={() => handleRespond(r)}
                          disabled={responding[r.id] || !responseTexts[r.id]?.trim()}
                          className="btn-primary flex items-center gap-2 disabled:opacity-40"
                        >
                          <Check size={13} />
                          {responding[r.id] ? 'Saving…' : 'Save response'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
