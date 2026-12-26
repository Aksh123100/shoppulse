import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const api = axios.create({
  baseURL: API_URL,
  timeout: 60000, // 60s for AI agent calls
})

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

// Agent — Day 2/3 endpoints
export const agentChat = (payload) => api.post('/agent/chat', payload)
export const agentRecommendations = () => api.get('/agent/recommendations')
export const agentCreateCampaign = (payload) => api.post('/agent/create-campaign', payload)

// Draft for one opportunity. The backend streams one JSON event per line; onEvent gets each as it lands.
export async function streamDraft(opportunityId, onEvent, signal) {
  const res = await fetch(`${API_URL}/agent/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ opportunity_id: opportunityId }),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`Draft request failed (${res.status})`)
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
export const approveDraft = (payload) => api.post('/agent/approve', payload)

// Replies
export const getFlaggedReplies = () => api.get('/replies/flagged')
export const respondToReply = (id, text) => api.post(`/replies/${id}/respond`, { response_text: text })

// Seed
export const seedData = () => api.post('/seed')

export default api
