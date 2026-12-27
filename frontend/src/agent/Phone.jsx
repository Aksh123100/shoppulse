import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { STANDARD } from '../lib/motion'
import { personalise } from './message'

export const Bubble = ({ children, typing, className = '' }) => (
  <p className={`rounded-xl rounded-tl-sm bg-[#e7f6d5] text-[#17210f] whitespace-pre-wrap break-words ${className}`}>
    {children}
    {typing && <span aria-hidden="true" className="inline-block w-[2px] h-[1em] align-[-0.15em] ml-px bg-[#17210f]" />}
  </p>
)

// Shows the message as one real customer in the group would receive it, then what customers write back.
export default function Phone({ size, sample, count, message, typing, waiting, replies = [], more }) {
  const screen = useRef(null)
  // Keep the newest line in view, like a real chat
  useEffect(() => { screen.current?.scrollTo(0, screen.current.scrollHeight) }, [message, replies.length])

  return (
    <div
      className="rounded-[26px] bg-[#0c0704] p-[5px] ring-1 ring-roast-400 shadow-2xl shadow-black/70 flex flex-col"
      style={{ width: size.width, height: size.height }}
    >
      <div className="flex-1 min-h-0 rounded-[21px] overflow-hidden bg-[#efe4d3] flex flex-col">
        <div className="bg-[#1f5b4a] text-white px-3 pt-2.5 pb-2 flex items-center gap-2">
          <img src="/brew-icon.svg" alt="" className="w-7 h-7 rounded-full" />
          <p className="leading-tight text-[13px] font-semibold whitespace-nowrap">Brew & Co.</p>
        </div>
        <div ref={screen} tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] px-2.5 py-3 flex flex-col gap-2 text-[13px] leading-[1.35]">
          {message ? (
            <Bubble typing={typing} className="px-2.5 py-2 mr-3">{personalise(message, sample)}</Bubble>
          ) : (
            <p className="text-center text-[#6b5a48] m-auto px-2">{waiting}</p>
          )}
          <AnimatePresence initial={false}>
            {replies.map(r => (
              <motion.div
                key={r.id}
                layout="position"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={STANDARD}
                className="self-end ml-5 rounded-xl rounded-tr-sm bg-white text-[#17210f] px-2.5 py-1.5"
              >
                <span className="block text-[11px] text-[#7a5a16] font-semibold">{r.customer_name}</span>
                {r.message}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <p className="text-center text-[11px] leading-tight text-[#6b5a48] px-2 pb-2.5">
          {more || (sample ? `As ${sample.first_name} sees it, 1 of ${count}` : '\u00a0')}
        </p>
      </div>
    </div>
  )
}
