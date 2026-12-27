import { AnimatePresence, motion } from 'motion/react'
import { Check, X } from 'lucide-react'
import { QUICK } from '../lib/motion'

// The agent's work log. Every line is an event from the backend.
export default function Steps({ steps }) {
  return (
    <ol aria-live="polite" className="space-y-2.5">
      <AnimatePresence initial={false}>
        {steps.map(step => (
          <motion.li
            key={step.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={QUICK}
            className="flex gap-2.5 text-[15px] leading-snug"
          >
            <span className="mt-0.5 w-4 h-4 flex-shrink-0 grid place-items-center">
              {step.status === 'running' && <span className="w-2.5 h-2.5 rounded-full border-2 border-current border-t-transparent animate-spin motion-reduce:animate-none" />}
              {step.status === 'done' && <Check size={15} strokeWidth={2.5} />}
              {step.status === 'error' && <X size={15} strokeWidth={2.5} className="text-red-700" />}
            </span>
            <span>
              <span className="font-medium">{step.label}</span>
              {step.detail && <span className="block opacity-75 text-sm">{step.detail}</span>}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  )
}
