import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const api = axios.create({
  baseURL: API_URL,
  timeout: 60000, // 60s for AI agent calls
})

// Preview builds run on sample data in the browser, so they work without a backend.
export const DEMO = import.meta.env.VITE_DEMO === 'true'
const demoBackend = () => import('../demo/backend')
if (DEMO) {
  api.defaults.adapter = async (config) => (await demoBackend()).request(config)
  // Sample campaigns live in memory and vanish on reload, so forget the ones saved for this session
  Object.keys(sessionStorage).filter(k => /^shoppulse_(agent|plan)/.test(k)).forEach(k => sessionStorage.removeItem(k))
}

// Customers
export const getCustomers = (params = {}) => api.get('/customers', { params })
export const getCustomerStats = () => api.get('/customers/stats')
export const getCustomerMap = () => api.get('/customers/map')
export const getCustomer = (id) => api.get(`/customers/${id}`)
export const getChannelProfile = (id) => api.get(`/customers/${id}/channel-profile`)

// Opportunities
export const getOpportunities = () => api.get('/opportunities')

// Segments
export const previewSegment = (criteria) => api.post('/segments/preview', criteria)

// Campaigns
export const getCampaigns = (params = {}) => api.get('/campaigns', { params })
export const getCampaign = (id) => api.get(`/campaigns/${id}`)
export const createCampaign = (payload) => api.post('/campaigns', payload)
export const sendCampaign = (id) => api.post(`/campaigns/${id}/send`)
export const getCampaignActivity = (id) => api.get(`/campaigns/${id}/activity`)
export const getCampaignLive = (id) => api.get(`/campaigns/${id}/live`)

// Agent
// The backend streams one JSON event per line; onEvent gets each as it lands.
async function streamEvents(path, body, onEvent, signal) {
  if (DEMO) return (await demoBackend()).stream(path, body, onEvent, signal)
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`Request failed (${res.status})`)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    const lines = buffer.split('\n')
    buffer = lines.pop()
    lines.filter(Boolean).forEach(line => onEvent(JSON.parse(line)))
  }
}
export const streamDraft = (opportunityId, onEvent, signal) =>
  streamEvents('/agent/draft', { opportunity_id: opportunityId }, onEvent, signal)
export const streamChat = (payload, onEvent, signal) => streamEvents('/agent/chat/stream', payload, onEvent, signal)
export const approveDraft = (payload) => api.post('/agent/approve', payload)

// Replies
export const getFlaggedReplies = () => api.get('/replies/flagged')
export const respondToReply = (id, text) => api.post(`/replies/${id}/respond`, { response_text: text })

// Seed
export const seedData = () => api.post('/seed')

export default api
