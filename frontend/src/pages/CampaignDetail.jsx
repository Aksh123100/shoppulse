import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getCampaign, getCampaignLive, sendCampaign } from '../lib/api'
import { formatRupees, formatPercent, parseApiDate } from '../lib/utils'
import { useToast } from '../components/Toast'
import ErrorState from '../components/ErrorState'
import {
  ArrowLeft, TrendingUp, CheckCircle, XCircle, Eye,
  MousePointer, ShoppingBag, Zap, Clock, Check, X, Lightbulb
} from 'lucide-react'

const SETTLE_MS = 5 * 60 * 1000

export default function CampaignDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [campaign, setCampaign] = useState(null)
  const [live, setLive] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const toast = useToast()
  const status = campaign?.status
  const sentAt = campaign?.sent_at

  const load = useCallback(async () => {
    const [campaignRes, liveRes] = await Promise.all([getCampaign(id), getCampaignLive(id)])
    setCampaign(campaignRes.data)
    setLive(liveRes.data)
  }, [id])

  const loadFirst = useCallback(() => {
    setLoading(true)
    setError(null)
    load()
      .catch(e => setError(e.response?.status === 404
        ? { message: 'This campaign does not exist. It may have been deleted.' }
        : { message: 'Could not load this campaign. Check that the backend is running.', canRetry: true }))
      .finally(() => setLoading(false))
  }, [load])

  useEffect(() => { loadFirst() }, [loadFirst])

  useEffect(() => {
    // The backend marks a campaign completed once every message is out, but opens,
    // clicks and purchases keep arriving after that. Keep polling for a while.
    const isSettling = () => sentAt && Date.now() - parseApiDate(sentAt).getTime() < SETTLE_MS
    if (status !== 'live' && !isSettling()) return
    const timer = setInterval(() => {
      if (status !== 'live' && !isSettling()) clearInterval(timer)
      else load().catch(console.error)
    }, 5000)
    return () => clearInterval(timer)
  }, [status, sentAt, load])

  const handleSend = async () => {
    setSending(true)
    try {
      await sendCampaign(id)
      toast('Campaign is sending')
      await load()
    } catch (e) {
      console.error(e)
      toast(e.response?.data?.detail || 'The campaign was not sent. Check your connection and try again.', 'error')
    }
    setSending(false)
  }

  if (loading) {
    return (
      <div className="flex-1 p-8">
        <div className="space-y-4">
          {Array(3).fill(0).map((_, i) => (
            <div key={i} className="card h-24 animate-pulse bg-roast-700" />
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex-1 p-4 sm:p-8">
        <ErrorState message={error.message} onRetry={error.canRetry ? loadFirst : undefined} />
        <button onClick={() => navigate('/campaigns')} className="btn-ghost mt-4">Back to campaigns</button>
      </div>
    )
  }

  const isLive = campaign.status === 'live'
  const isCompleted = campaign.status === 'completed'
  const isDraft = campaign.status === 'draft'
  const isScheduled = campaign.status === 'scheduled'

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 scrollbar-thin">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-4 mb-6">
        <button onClick={() => navigate('/campaigns')} aria-label="Back to campaigns" className="btn-ghost p-2">
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="section-title">{campaign.name}</h1>
            {isLive && (
              <span className="badge bg-emerald-900/50 text-emerald-300 border-emerald-800 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-dot" />
                Live
              </span>
            )}
            {isCompleted && <span className="badge bg-roast-700 text-latte">Completed</span>}
            {isDraft && <span className="badge bg-blue-900/50 text-blue-300 border-blue-800">Draft</span>}
            {isScheduled && <span className="badge bg-blue-900/50 text-blue-300 border-blue-800">Scheduled</span>}
          </div>
          <p className="text-xs text-latte mt-0.5">
            {campaign.total_customers} customers · {campaign.opportunity_type} · Est. {formatRupees(campaign.estimated_revenue || 0)}
          </p>
        </div>

        {/* Send button for draft campaigns */}
        {(isDraft || isScheduled) && (
          <button
            onClick={handleSend}
            disabled={sending}
            className="btn-primary flex items-center gap-2 disabled:opacity-50"
          >
            <Zap size={14} />
            {sending ? 'Sending…' : 'Send Campaign'}
          </button>
        )}
      </div>

      {/* Live stats */}
      {live && (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3 mb-6">
          <StatCard
            icon={<Clock size={14} />}
            label="Pending"
            value={live.pending}
            color="text-latte"
          />
          <StatCard
            icon={<TrendingUp size={14} />}
            label="Sent"
            value={live.sent}
            color="text-cream"
          />
          <StatCard
            icon={<CheckCircle size={14} />}
            label="Delivered"
            value={live.delivered}
            color="text-blue-400"
            sub={live.sent > 0 ? formatPercent(live.delivery_rate) : null}
          />
          <StatCard
            icon={<XCircle size={14} />}
            label="Failed"
            value={live.failed}
            color="text-red-400"
          />
          <StatCard
            icon={<Eye size={14} />}
            label="Opened"
            value={live.opened}
            color="text-purple-400"
            sub={live.delivered > 0 ? formatPercent(live.open_rate) : null}
          />
          <StatCard
            icon={<MousePointer size={14} />}
            label="Clicked"
            value={live.clicked}
            color="text-yellow-400"
            sub={live.opened > 0 ? formatPercent(live.click_rate) : null}
          />
          <StatCard
            icon={<ShoppingBag size={14} />}
            label="Purchased"
            value={live.purchased}
            color="text-emerald-400"
            sub={live.clicked > 0 ? formatPercent(live.conversion_rate) : null}
          />
        </div>
      )}

      {/* Live polling indicator */}
      {isLive && (
        <div className="flex items-center gap-2 mb-6 text-xs text-mocha">
          <Clock size={11} />
          <span>Stats refresh every 5 seconds</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-dot" />
        </div>
      )}

      {/* AI Reasoning */}
      {campaign.ai_reasoning && (
        <div className="card mb-6">
          <p className="text-xs text-latte font-medium mb-2">AI Reasoning</p>
          <p className="text-sm text-roast-200 leading-relaxed">{campaign.ai_reasoning}</p>
        </div>
      )}

      {/* Segment criteria */}
      {campaign.segment_criteria && Object.keys(campaign.segment_criteria).length > 0 && (
        <div className="card mb-6">
          <p className="text-xs text-latte font-medium mb-3">Segment Criteria</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(campaign.segment_criteria).map(([k, v]) => (
              <span key={k} className="px-3 py-1 bg-roast-900 border border-roast-600 rounded-full text-xs text-latte">
                <span className="text-mocha">{k.replace(/_/g, ' ')}: </span>
                <span className="text-cream">{String(v)}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Campaign Autopsy (completed) */}
      {isCompleted && campaign.memory && (
        <div className="card">
          <p className="text-xs text-latte font-medium mb-4">Campaign Autopsy</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div>
              <p className="stat-label">Open Rate</p>
              <p className="text-2xl font-display font-bold text-cream">
                {formatPercent(campaign.memory.open_rate)}
              </p>
            </div>
            <div>
              <p className="stat-label">Click Rate</p>
              <p className="text-2xl font-display font-bold text-cream">
                {formatPercent(campaign.memory.click_rate)}
              </p>
            </div>
            <div>
              <p className="stat-label">Conversion</p>
              <p className="text-2xl font-display font-bold text-cream">
                {formatPercent(campaign.memory.conversion_rate)}
              </p>
            </div>
            <div>
              <p className="stat-label">Revenue Recovered</p>
              <p className="text-2xl font-display font-bold text-gilt">
                {formatRupees(campaign.memory.revenue_recovered)}
              </p>
            </div>
          </div>

          {campaign.memory.learnings && (
            <div className="space-y-3">
              <LearningRow icon={Check} label="What worked" text={campaign.memory.learnings.what_worked} />
              <LearningRow icon={X} label="What didn't" text={campaign.memory.learnings.what_didnt} />
              <LearningRow icon={Lightbulb} label="Next time" text={campaign.memory.learnings.next_time} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function StatCard({ icon, label, value, color, sub }) {
  return (
    <div className="card p-4">
      <div className={`flex items-center gap-1.5 mb-2 ${color}`}>
        {icon}
        <p className="stat-label" style={{ color: 'inherit', opacity: 0.8 }}>{label}</p>
      </div>
      <p className={`text-2xl font-display font-bold ${color}`}>{value ?? '—'}</p>
      {sub && <p className="text-xs text-latte mt-0.5">{sub}</p>}
    </div>
  )
}

function LearningRow({ icon: Icon, label, text }) {
  return (
    <div className="flex gap-3 p-3 bg-roast-900/60 rounded-lg">
      <Icon size={15} className="text-gilt mt-0.5 flex-shrink-0" />
      <div>
        <p className="text-xs font-medium text-latte mb-0.5">{label}</p>
        <p className="text-sm text-roast-200">{text}</p>
      </div>
    </div>
  )
}
