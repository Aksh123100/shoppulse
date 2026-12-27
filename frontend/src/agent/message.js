const KNOWN = ['name', 'days', 'order_count', 'total_spend']

// Fill the template the same way the backend does when it saves the campaign.
// While text is still arriving, an unfinished "{na" at the end is held back.
export function personalise(template, sample) {
  if (!sample) return template
  const values = {
    name: sample.first_name,
    days: sample.days ?? 'a while',
    order_count: sample.order_count,
    total_spend: `₹${Math.round(sample.total_spend).toLocaleString('en-US')}`,
  }
  return template
    .replace(/\{(\w+)\}/g, (whole, key) => (key in values ? values[key] : whole))
    .replace(/\{\w*$/, '')
}

// The backend leaves unknown placeholders as they are, so a customer would see the raw braces.
export const unknownPlaceholders = (template) =>
  [...new Set([...template.matchAll(/\{([^}]*)\}/g)].filter(m => !KNOWN.includes(m[1])).map(m => m[0]))]
