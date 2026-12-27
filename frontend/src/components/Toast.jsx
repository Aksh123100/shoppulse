import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { STANDARD } from '../lib/motion'

const ToastContext = createContext(() => {})

// const toast = useToast(); toast('Saved') or toast('Could not save', 'error')
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)

  const dismiss = useCallback((id) => setToasts(list => list.filter(t => t.id !== id)), [])

  const show = useCallback((message, type = 'success') => {
    const id = nextId.current++
    setToasts(list => [...list, { id, message, type }])
    setTimeout(() => dismiss(id), type === 'error' ? 8000 : 4000)
  }, [dismiss])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 inset-x-4 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96 z-50 space-y-2 pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={STANDARD}
              className={`pointer-events-auto flex items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-xl shadow-black/40 ${
                t.type === 'error'
                  ? 'bg-red-950 border-red-800 text-red-200'
                  : 'bg-roast-700 border-roast-500 text-cream'
              }`}
            >
              {t.type === 'error'
                ? <AlertTriangle size={16} className="mt-0.5 flex-shrink-0 text-red-400" />
                : <Check size={16} className="mt-0.5 flex-shrink-0 text-gilt" />}
              <p className="flex-1">{t.message}</p>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="p-0.5 opacity-70 hover:opacity-100">
                <X size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}
