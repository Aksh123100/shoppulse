// One colour per lifecycle stage, used by the map, the glass and every label.
// Gold is deliberately absent: it is kept for actions and for customers who respond.
export const STAGES = {
  new: { label: 'New', color: '#9fcf8b', note: 'green, unroasted beans' },
  growing: { label: 'Growing', color: '#6db7cf', note: 'the blue cup glaze' },
  loyal: { label: 'Loyal', color: '#f7e3c4', note: 'crema' },
  at_risk: { label: 'At risk', color: '#f2664f', note: 'ripe coffee cherry' },
  churned: { label: 'Lost', color: '#a59bb0', note: 'cold ash' },
}
export const STAGE_ORDER = ['new', 'growing', 'loyal', 'at_risk', 'churned']
export const GOLD = '#ffc53d'
