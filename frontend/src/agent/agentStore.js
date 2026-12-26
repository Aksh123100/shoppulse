// What the agent is doing for each opportunity. Lives outside React so a draft or a
// running campaign carries on while the user looks at another page.
import { useSyncExternalStore } from 'react'
import { approveDraft, getCampaignActivity, sendCampaign, streamDraft } from '../lib/api'

const KEY = 'shoppulse_agent'
const POLL_MS = 2000
const POLL_FOR_MS = 6 * 60 * 1000 // the last orders and replies arrive within about five minutes

// status: idle | drafting | ready | failed | approving | sent
const EMPTY = { status: 'idle', steps: [], segment: null, message: '', draft: null, error: null, campaignId: null, activity: null, typeOut: false }

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY)) || {}
    const jobs = {}
    Object.entries(saved.jobs || {}).forEach(([id, job]) => {
      // A stream cannot survive a reload; anything half finished starts again
      if (job.status === 'drafting' || job.status === 'failed') return
      jobs[id] = { ...job, typeOut: false, status: job.status === 'approving' ? 'ready' : job.status }
    })
    return { jobs, skipped: saved.skipped || [], openId: null, editing: false }
  } catch {
    return { jobs: {}, skipped: [], openId: null, editing: false }
  }
}

let state = restore()
const listeners = new Set()
const streams = new Map()
const pollers = new Map()

function set(next) {
  state = { ...state, ...next }
  sessionStorage.setItem(KEY, JSON.stringify({ jobs: state.jobs, skipped: state.skipped }))
  listeners.forEach(l => l())
}
const jobOf = (id) => state.jobs[id] || EMPTY
const patch = (id, change) => set({ jobs: { ...state.jobs, [id]: { ...jobOf(id), ...change } } })

export const useAgent = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
  () => state,
)
export const jobFor = (agent, id) => agent.jobs[id] || EMPTY

export function open(id, { edit = false } = {}) {
  // Only the first showing of a message types itself out
  if (jobOf(id).status !== 'drafting') patch(id, { typeOut: false })
  set({ openId: id, editing: edit })
  if (jobOf(id).status === 'idle') draft(id)
}
export const setEditing = (editing) => set({ editing })
export const close = () => set({ openId: null, editing: false })

export function skip(id) {
  streams.get(id)?.abort()
  const { [id]: _, ...jobs } = state.jobs
  set({ jobs, skipped: [...state.skipped.filter(s => s !== id), id], openId: state.openId === id ? null : state.openId })
}
export const restoreSkipped = () => set({ skipped: [] })

export async function draft(id) {
  streams.get(id)?.abort()
  const controller = new AbortController()
  streams.set(id, controller)
  patch(id, { ...EMPTY, status: 'drafting' })

  const onEvent = (event) => {
    if (controller.signal.aborted) return
    const job = jobOf(id)
    if (event.type === 'step') {
      const { type, ...step } = event
      const known = job.steps.some(s => s.id === step.id)
      patch(id, { steps: known ? job.steps.map(s => (s.id === step.id ? step : s)) : [...job.steps, step] })
    } else if (event.type === 'segment') {
      const { type, ...segment } = event
      patch(id, { segment })
    } else if (event.type === 'message') {
      patch(id, { message: job.message + event.text, typeOut: true })
    } else if (event.type === 'draft') {
      patch(id, {
        status: 'ready',
        message: event.message,
        draft: { name: event.name, reasoning: event.reasoning, message: event.message, byAgent: true },
      })
    } else if (event.type === 'error') {
      fail(id, event.message)
    }
  }

  try {
    await streamDraft(id, onEvent, controller.signal)
    if (!controller.signal.aborted && jobOf(id).status === 'drafting') {
      fail(id, 'The connection closed before the draft was finished. Try again.')
    }
  } catch (e) {
    if (controller.signal.aborted) return
    console.error(e)
    fail(id, 'Could not reach the agent. Check that the backend is running.')
  }
}

function fail(id, error) {
  patch(id, {
    status: 'failed',
    error,
    message: '',
    steps: jobOf(id).steps.map(s => (s.status === 'running' ? { ...s, status: 'error' } : s)),
  })
}

export const saveEdit = (id, { name, message }) =>
  patch(id, {
    status: 'ready',
    error: null,
    message,
    typeOut: false,
    draft: { reasoning: '', ...jobOf(id).draft, name, message, byAgent: false },
  })

// Saves the campaign, then sends it. If sending fails, a retry reuses the saved campaign.
export async function approve(id) {
  const job = jobOf(id)
  if (job.status !== 'ready') return
  patch(id, { status: 'approving', error: null })
  try {
    let { campaignId } = job
    if (!campaignId) {
      const res = await approveDraft({
        opportunity_id: id,
        campaign_name: job.draft.name,
        message_template: job.draft.message,
        reasoning: job.draft.reasoning,
        customer_ids: job.segment?.customer_ids,
      })
      campaignId = res.data.campaign_id
      patch(id, { campaignId })
    }
    await sendCampaign(campaignId)
    patch(id, { status: 'sent', sentAt: Date.now() })
    follow(id)
  } catch (e) {
    console.error(e)
    const saved = jobOf(id).campaignId
    patch(id, {
      status: 'ready',
      error: saved
        ? 'The campaign was saved as a draft but not sent. Try again.'
        : e.response?.data?.detail || 'The campaign was not saved or sent. Try again.',
    })
  }
}

// Poll what really happened to each message
function follow(id) {
  if (pollers.has(id)) return
  const tick = async () => {
    const job = jobOf(id)
    if (job.status !== 'sent') return pollers.delete(id)
    try {
      const { data } = await getCampaignActivity(job.campaignId)
      patch(id, { activity: data })
    } catch (e) {
      console.error(e)
    }
    if (Date.now() - job.sentAt < POLL_FOR_MS) pollers.set(id, setTimeout(tick, POLL_MS))
    else pollers.delete(id)
  }
  pollers.set(id, setTimeout(tick, 250))
}
export function resumePolling() {
  Object.entries(state.jobs).forEach(([id, job]) => { if (job.status === 'sent') follow(id) })
}

// A reply counts as a win unless the customer asked us to stop or complained
const isWelcomeReply = (reply) => reply.reply_type === 'simple'

// Map of customer id -> { status, won, wonText } for one campaign's activity
export function activityByCustomer(activity, into = new Map()) {
  activity?.messages.forEach(m => into.set(m.customer_id, {
    status: m.status,
    won: m.status === 'purchased',
    wonText: 'Placed an order',
  }))
  activity?.replies.filter(isWelcomeReply).forEach(r => {
    const known = into.get(r.customer_id)
    if (known && !known.won) into.set(r.customer_id, { ...known, won: true, wonText: 'Replied to the message' })
  })
  return into
}

export function results(activity) {
  if (!activity) return null
  const is = (...statuses) => activity.messages.filter(m => statuses.includes(m.status)).length
  const declined = activity.replies.filter(r => !isWelcomeReply(r)).length
  return {
    total: activity.messages.length,
    waiting: is('pending'),
    sent: activity.messages.length - is('pending'),
    delivered: is('delivered', 'opened', 'clicked', 'purchased'),
    failed: is('failed'),
    opened: is('opened', 'clicked', 'purchased'),
    clicked: is('clicked', 'purchased'),
    replies: activity.replies.length - declined,
    declined,
    orders: is('purchased'),
  }
}
