// Stand-in backend for preview builds (see vite.config.js). Runs in the browser, in memory.
//
// sample.json is one run of the backend's own seed script. Delivery, opens, orders and replies
// follow the odds and texts in channel-stub/app/main.py, a little faster. The agent's messages
// are written here, because a preview has no AI service. The app labels all of this as sample data.
import { AxiosError } from 'axios'
import sample from './sample.json'

const DAY = 864e5
const loadedAt = Date.now()
const daysAgo = (n) => new Date(loadedAt - n * DAY - 36e5).toISOString().slice(0, -1)
const now = () => new Date().toISOString().slice(0, -1)
const newId = () => crypto.randomUUID()

const customers = sample.customers.map(([name, phone, stage, channel, health, days, orders], i) => ({
  id: `c${i}`, name, phone, email: null, channel_preference: channel, lifecycle_stage: stage, health_score: health,
  last_purchase_date: daysAgo(days),
  orders: orders.map(([product, amount, ago], n) => ({ id: `o${i}-${n}`, product_name: sample.products[product], amount, purchased_at: daysAgo(ago) })),
  get total_spend() { return this.orders.reduce((sum, o) => sum + o.amount, 0) },
  get order_count() { return this.orders.length },
}))
const byId = new Map(customers.map(c => [c.id, c]))
const daysQuiet = (c) => Math.floor((Date.now() - new Date(`${c.last_purchase_date}Z`)) / DAY)

let campaigns = sample.campaigns.map((c, i) => ({
  ...c, id: `past-${i}`, status: 'completed', created_at: daysAgo(c.days_ago), sent_at: daysAgo(c.days_ago), messages: [], replies: [],
}))
let flagged = []

/* ---- Opportunities: same rules as backend/app/services/opportunities.py ---- */

const OPPORTUNITIES = [
  { id: 'opp-at-risk', title: 'Win back quiet customers', criteria: { lifecycle_stage: 'at_risk' }, rate: 0.15, type: 'lapsed' },
  { id: 'opp-churned', title: 'Win back lost customers', criteria: { lifecycle_stage: 'churned' }, rate: 0.15, type: 'retry' },
  { id: 'opp-loyal-upsell', title: 'Offer regulars a subscription', criteria: { lifecycle_stage: 'loyal', min_orders: 6 }, rate: 0.1, type: 'primed' },
]
const select = (criteria) => customers
  .filter(c => (!criteria.lifecycle_stage || c.lifecycle_stage === criteria.lifecycle_stage)
    && c.order_count >= (criteria.min_orders || 0) && c.total_spend >= (criteria.min_spend || 0)
    && daysQuiet(c) >= (criteria.days_since_purchase || 0))
  .sort((a, b) => b.total_spend - a.total_spend)
const mean = (list, of) => Math.round(list.reduce((sum, x) => sum + of(x), 0) / (list.length || 1))
const spendOf = (list) => list.reduce((sum, c) => sum + c.total_spend, 0)
const channelsOf = (list) => {
  const whatsapp = list.filter(c => c.channel_preference === 'whatsapp').length
  return { whatsapp, sms: list.length - whatsapp }
}

function describe(o, group, stageTotal) {
  const n = group.length, quiet = mean(group, daysQuiet)
  if (o.id === 'opp-at-risk') return [`${n} customers, ${quiet} days since their last order on average`, 'After 90 days without an order they count as lost, so this is the time to reach them.']
  if (o.id === 'opp-churned') return [`${n} customers with no order in over 90 days`, `They have been gone ${quiet} days on average, so expect this group to be the hardest.`]
  return [`${n} of your ${stageTotal} loyal customers have ordered 6 or more times`, `They average ${mean(group, c => c.order_count)} orders each, so a subscription fits what they already do.`]
}

const scan = () => OPPORTUNITIES.map(o => {
  const group = select(o.criteria)
  const stage_total = select({ lifecycle_stage: o.criteria.lifecycle_stage }).length
  const [subtitle, ai_reasoning] = describe(o, group, stage_total)
  return {
    id: o.id, title: o.title, subtitle, ai_reasoning, rate: o.rate, stage_total,
    revenue_at_stake: spendOf(group) * o.rate, past_spend: spendOf(group), customer_count: group.length,
    channels: channelsOf(group), opportunity_type: o.type, segment_criteria: o.criteria,
  }
}).filter(o => o.customer_count).sort((a, b) => b.revenue_at_stake - a.revenue_at_stake)

/* ---- Campaigns ---- */

const personalise = (template, c) => template
  .replaceAll('{name}', c.name.split(' ')[0]).replaceAll('{days}', daysQuiet(c)).replaceAll('{order_count}', c.order_count)
  .replaceAll('{total_spend}', `₹${c.total_spend.toLocaleString('en-US')}`)

function createCampaign({ name, criteria, template, type, rate, reasoning, only }) {
  const group = select(criteria).filter(c => !only || only.includes(c.id))
  const campaign = {
    id: newId(), name, opportunity_type: type, segment_criteria: criteria, total_customers: group.length,
    estimated_revenue: spendOf(group) * rate, ai_reasoning: reasoning, status: 'draft', created_at: now(), sent_at: null,
    memory: null, replies: [],
    messages: group.map(c => ({ customer_id: c.id, status: 'pending', channel: c.channel_preference, text: personalise(template, c) })),
  }
  campaigns = [campaign, ...campaigns]
  return campaign
}

const REPLIES = {
  simple: ['Is this still available?', 'Thanks! Will visit soon.', 'Can I use this with my existing points?', 'Which outlets is this valid at?'],
  sensitive: ['This is spam. Please stop messaging me.', 'I never signed up for this. Remove me.', 'This is very annoying.'],
  unsubscribe: ['STOP', 'Unsubscribe', 'Remove me from your list'],
}
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const between = (a, b) => a + Math.random() * (b - a)
const after = (seconds, run) => setTimeout(run, seconds * 1000)

function send(campaign) {
  campaign.status = 'live'
  campaign.sent_at = now()
  campaign.messages.forEach((m, i) => after(0.3 + i * 0.035, () => {
    m.status = 'sent'
    after(between(1, 4), () => {
      m.status = Math.random() < 0.82 ? 'delivered' : 'failed'
      if (campaign.messages.every(x => !['pending', 'sent'].includes(x.status))) campaign.status = 'completed'
      if (m.status === 'failed') return
      if (Math.random() < 0.45) after(between(4, 40), () => {
        m.status = 'opened'
        if (Math.random() < 0.4) after(between(4, 12), () => {
          m.status = 'clicked'
          if (Math.random() < 0.35) after(between(3, 9), () => order(m))
        })
      })
      if (Math.random() < 0.15) after(between(10, 60), () => reply(campaign, m))
    })
  }))
}

// Like the real callback, this records that the customer is active again but not what they bought
function order(m) {
  m.status = 'purchased'
  const c = byId.get(m.customer_id)
  c.last_purchase_date = now()
  c.health_score = Math.min(100, c.health_score + 20)
  c.lifecycle_stage = c.order_count >= 8 || c.total_spend >= 2000 ? 'loyal' : 'growing'
}

function reply(campaign, m) {
  const roll = Math.random()
  const reply_type = roll < 0.05 ? 'unsubscribe' : roll < 0.15 ? 'sensitive' : 'simple'
  const c = byId.get(m.customer_id)
  const entry = { id: newId(), customer_id: c.id, customer_name: c.name, message: pick(REPLIES[reply_type]), reply_type, created_at: now() }
  campaign.replies.push(entry)
  if (reply_type === 'sensitive') {
    flagged = [{ ...entry, campaign_id: campaign.id, campaign_name: campaign.name, original_message: m.text, flagged: true }, ...flagged]
  }
}

const countOf = (c, ...statuses) => c.messages.filter(m => statuses.includes(m.status)).length
const summary = ({ messages, replies, memory, ...c }) => ({
  ...c,
  stats: {
    total: messages.length, sent: messages.length - countOf({ messages }, 'pending'),
    delivered: countOf({ messages }, 'delivered', 'opened', 'clicked', 'purchased'),
    opened: countOf({ messages }, 'opened', 'clicked', 'purchased'), purchased: countOf({ messages }, 'purchased'),
  },
  saved_results: memory,
})
const detail = (c) => {
  const [first] = c.messages
  return {
    ...summary(c), memory: c.memory,
    sample_message: first ? { customer_name: byId.get(first.customer_id).name, channel: first.channel, text: first.text } : null,
  }
}

/* ---- Requests ---- */

const publicCustomer = ({ orders, ...c }) => ({ ...c, total_spend: byId.get(c.id).total_spend, order_count: orders.length })
class NotFound extends Error {}
const found = (x) => { if (!x) throw new NotFound(); return x }
const campaignById = (id) => found(campaigns.find(c => c.id === id))

const ROUTES = [
  ['get', /^\/opportunities$/, () => ({ opportunities: scan(), last_updated: now() })],
  ['get', /^\/customers\/map$/, () => select({}).map(c => ({
    id: c.id, name: c.name, stage: c.lifecycle_stage, spend: c.total_spend, orders: c.order_count, last_purchase_date: c.last_purchase_date,
  }))],
  ['get', /^\/customers\/stats$/, () => ({
    total_customers: customers.length, total_revenue: spendOf(customers),
    stage_breakdown: Object.fromEntries(['new', 'growing', 'loyal', 'at_risk', 'churned'].map(s => [s, select({ lifecycle_stage: s }).length])),
  })],
  ['get', /^\/customers$/, (_, { search = '', lifecycle_stage, page = 1, page_size = 50 }) => {
    const q = search.toLowerCase()
    const list = select({ lifecycle_stage }).filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q))
    return { total: list.length, page, page_size, customers: list.slice((page - 1) * page_size, page * page_size).map(publicCustomer) }
  }],
  ['get', /^\/customers\/([^/]+)$/, ([id]) => { const c = found(byId.get(id)); return { ...publicCustomer(c), orders: c.orders } }],
  ['get', /^\/customers\/([^/]+)\/channel-profile$/, ([id]) => {
    const c = found(byId.get(id))
    const reached = campaigns.flatMap(x => x.messages).filter(m => m.customer_id === id && ['delivered', 'opened', 'clicked', 'purchased'].includes(m.status))
    return { recommended_channel: c.channel_preference, data_points: reached.length, confidence: 'low' }
  }],
  ['get', /^\/campaigns$/, () => campaigns.map(summary)],
  ['get', /^\/campaigns\/([^/]+)$/, ([id]) => detail(campaignById(id))],
  ['get', /^\/campaigns\/([^/]+)\/activity$/, ([id]) => {
    const c = campaignById(id)
    return { status: c.status, messages: c.messages.map(({ customer_id, status }) => ({ customer_id, status })), replies: c.replies }
  }],
  ['post', /^\/campaigns\/([^/]+)\/send$/, ([id]) => { send(campaignById(id)); return { status: 'sending' } }],
  ['post', /^\/agent\/approve$/, (_, __, body) => {
    const o = OPPORTUNITIES.find(x => x.id === body.opportunity_id)
    const c = createCampaign({ name: body.campaign_name, criteria: o.criteria, template: body.message_template, type: o.type, rate: o.rate, reasoning: body.reasoning, only: body.customer_ids })
    return { campaign_id: c.id, name: c.name, segment_size: c.total_customers }
  }],
  ['get', /^\/replies\/flagged$/, () => flagged.map(r => {
    const c = byId.get(r.customer_id)
    return { ...r, customer_stage: c.lifecycle_stage, customer_spend: c.total_spend }
  })],
  ['post', /^\/replies\/([^/]+)\/respond$/, ([id]) => { flagged = flagged.filter(r => r.id !== id); return { ok: true } }],
]

// axios adapter
export async function request(config) {
  const response = (status, data) => ({ data: structuredClone(data), status, statusText: '', headers: {}, config, request: {} })
  await new Promise(r => setTimeout(r, 120))
  for (const [method, pattern, handle] of ROUTES) {
    const match = method === config.method && config.url.match(pattern)
    if (!match) continue
    try {
      return response(200, handle(match.slice(1), config.params || {}, config.data && JSON.parse(config.data)))
    } catch (e) {
      if (!(e instanceof NotFound)) throw e
    }
  }
  throw new AxiosError('Not found', AxiosError.ERR_BAD_REQUEST, config, {}, response(404, { detail: 'Not found' }))
}

/* ---- The agent ---- */

const DRAFTS = {
  lapsed: ['The Usual, Waiting', 'Past win-backs did best with a personal tone, so this one mentions how long it has been.', "Hi {name}, it's been {days} days since your last cup at Brew & Co. Your usual is still on the menu and the grinder's warm. Shall we have one ready for you this week? ☕"],
  retry: ["Door's Still Open", 'A short, personal note suits people who have been away longest.', "Hi {name}, it's been a while. We'd love to pour you a cup and hear what you've been drinking since. Drop in whenever you're near Brew & Co."],
  primed: ['Coffee On Repeat', 'Loyal customers responded better to exclusivity than to discounts.', "Hi {name}, you've ordered with us {order_count} times, so you know what you like. Want it to turn up on its own? Reply YES and we'll tell you about the Brew & Co. subscription."],
}
const GROUP = { at_risk: 'at-risk', churned: 'lost', loyal: 'loyal', growing: 'growing', new: 'new' }

function history(type) {
  const past = campaigns.filter(c => c.opportunity_type === type && c.memory).slice(0, 5)
  if (!past.length) return 'No past campaigns of this kind'
  const best = past.reduce((a, b) => (b.memory.open_rate > a.memory.open_rate ? b : a))
  return `Read ${past.length}. Best was ${best.name}, opened by ${Math.round(best.memory.open_rate * 100)}%`
}

export async function stream(path, body, onEvent, signal) {
  const wait = (ms) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    setTimeout(resolve, ms)
  })
  const step = async (id, label, ms, done = {}) => {
    onEvent({ type: 'step', id, status: 'running', label })
    await wait(ms)
    onEvent({ type: 'step', id, status: 'done', label: done.label || label, detail: done.detail })
  }
  const write = async (type, text) => {
    for (const word of text.split(/(?<= )/)) { onEvent({ type, text: word }); await wait(28) }
  }

  if (path === '/agent/draft') {
    const o = OPPORTUNITIES.find(x => x.id === body.opportunity_id)
    const group = select(o.criteria), [top] = group, who = `${GROUP[o.criteria.lifecycle_stage]} customers`
    onEvent({
      type: 'segment', customer_ids: group.map(c => c.id), count: group.length, channels: channelsOf(group),
      sample: { name: top.name, first_name: top.name.split(' ')[0], days: daysQuiet(top), order_count: top.order_count, total_spend: top.total_spend },
    })
    await step('segment', `Selecting ${who}`, 250, { label: `Selected ${group.length} ${who}`, detail: `${mean(group, daysQuiet)} days since their last order on average` })
    await step('think-0', 'Deciding what to check', 800)
    await step('history', 'Checking what worked in past campaigns', 350, { detail: history(o.type) })
    await step('think-1', 'Reading the results', 900)
    const [name, reasoning, message] = DRAFTS[o.type]
    onEvent({ type: 'step', id: 'write', status: 'running', label: 'Writing the message' })
    await write('message', message)
    onEvent({ type: 'step', id: 'write', status: 'done', label: 'Wrote the message', detail: `${message.length} characters` })
    onEvent({ type: 'draft', name, reasoning, message })
    return
  }

  // Chat: propose a plan, then create it when the user agrees
  const past = body.conversation_history || []
  const agreed = past.length > 0 && /\b(go ahead|yes|create it|confirm|do it)\b/i.test(body.message)
  const about = [...past.filter(m => m.role === 'user').map(m => m.content), body.message].find(t => /loyal|regular|thank|lost|churn|quiet|risk|win back/i.test(t)) || body.message
  const type = /loyal|regular|thank/i.test(about) ? 'primed' : /lost|churn/i.test(about) ? 'retry' : 'lapsed'
  const base = OPPORTUNITIES.find(o => o.type === type)
  const spend = about.match(/₹\s?([\d,]+)/) && /over ₹/.test(about) ? Number(about.match(/₹\s?([\d,]+)/)[1].replaceAll(',', '')) : 0
  const criteria = { ...base.criteria, ...(spend && { min_spend: spend }) }
  const group = select(criteria), who = `${GROUP[criteria.lifecycle_stage]} customers`
  const [name, reasoning, message] = DRAFTS[type]
  let text
  await step('think-0', 'Reading your request', 800)
  if (agreed) {
    const c = createCampaign({ name, criteria, template: message, type, rate: base.rate, reasoning })
    await step('create', 'Writing a message for each customer', 600, { detail: `${c.total_customers} messages saved as a draft. Nothing sent` })
    onEvent({ type: 'campaign', id: c.id, name: c.name, count: c.total_customers })
    text = `**${name}** is ready with ${c.total_customers} messages. Check it on the phone, then approve it when you are happy.`
  } else {
    await step('history', 'Checking what worked in past campaigns', 350, { detail: history(type) })
    await step('look', `Adding up what ${who} have spent`, 350, { detail: `${group.length} customers, ₹${spendOf(group).toLocaleString('en-IN')} so far` })
    await step('think-1', 'Reading the results', 900)
    text = `I suggest writing to **${group.length} ${who}**. ${reasoning}\n\nThe message:\n*${message}*\n\nShall I go ahead?`
  }
  await write('text', text)
  onEvent({ type: 'reply', text })
  onEvent({ type: 'history', messages: [...past, { role: 'user', content: body.message }, { role: 'assistant', content: text }].slice(-6) })
}
