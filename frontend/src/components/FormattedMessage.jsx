// Renders the small markdown subset the agent uses (**bold**, *emphasis*, `code`)
// as React elements, so any HTML in a reply shows as plain text instead of running.
const TOKEN = /(\*\*.+?\*\*|\*.+?\*|`.+?`)/g

function renderInline(line) {
  return line.split(TOKEN).map((part, i) => {
    if (/^\*\*.+\*\*$/.test(part)) {
      return <strong key={i} className="text-cream font-semibold">{part.slice(2, -2)}</strong>
    }
    if (/^\*.+\*$/.test(part)) {
      return <em key={i} className="text-espresso-300 not-italic font-medium">{part.slice(1, -1)}</em>
    }
    if (/^`.+`$/.test(part)) {
      return <code key={i} className="bg-roast-900 text-gilt px-1 rounded text-xs font-mono">{part.slice(1, -1)}</code>
    }
    return part
  })
}

export default function FormattedMessage({ content }) {
  return (
    <div className="space-y-1">
      {content.split('\n').map((line, i) => (
        line.trim() ? <p key={i}>{renderInline(line)}</p> : <br key={i} />
      ))}
    </div>
  )
}
