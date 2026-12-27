import { AlertTriangle } from 'lucide-react'

export default function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="rounded-xl border border-red-800 bg-red-950/30 p-4 flex flex-wrap items-center gap-3">
      <AlertTriangle size={16} className="text-red-400 flex-shrink-0" />
      <p className="text-sm text-red-300 flex-1 min-w-[200px]">{message}</p>
      {onRetry && <button onClick={onRetry} className="btn-secondary">Try again</button>}
    </div>
  )
}
