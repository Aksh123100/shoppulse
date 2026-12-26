// Remembers, for this browser session, which opportunities already have a campaign.
// Shape: { [opportunityId]: campaignId }
const KEY = 'shoppulse_opportunity_campaigns'

export const getActedOpportunities = () => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY)) || {}
  } catch {
    return {}
  }
}

export const markOpportunityActed = (opportunityId, campaignId) => {
  sessionStorage.setItem(KEY, JSON.stringify({ ...getActedOpportunities(), [opportunityId]: campaignId }))
}
