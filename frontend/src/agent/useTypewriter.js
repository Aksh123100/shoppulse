import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'

const CHARS_PER_SECOND = 48

// Reveals text at reading pace, never ahead of what has actually arrived.
// With animate off, the whole text appears at once.
export default function useTypewriter(text, animate) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(0)
  const available = useRef(text.length)
  available.current = text.length
  const typing = !reduced && animate && shown < text.length

  useEffect(() => {
    if (!text.length) setShown(0)
  }, [text])

  useEffect(() => {
    if (!typing) return
    let frame, last = performance.now(), owed = 0
    const tick = (now) => {
      owed += ((now - last) / 1000) * CHARS_PER_SECOND
      last = now
      const whole = Math.floor(owed)
      if (whole) {
        owed -= whole
        setShown(n => Math.min(available.current, n + whole))
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [typing])

  return { text: reduced || !animate ? text : text.slice(0, shown), typing }
}
