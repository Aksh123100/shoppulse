import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'motion/react'
import { POUR } from '../lib/motion'

// Counts from the previously shown value to the new one. With intro off, the first value appears at once.
export default function CountUp({ value, format = (n) => Math.round(n).toLocaleString('en-IN'), intro = true }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(reduced || !intro ? value : 0)
  const current = useRef(shown)

  useEffect(() => {
    if (reduced) {
      current.current = value
      setShown(value)
      return
    }
    const controls = animate(current.current, value, {
      ...POUR,
      onUpdate: (n) => {
        current.current = n
        setShown(n)
      },
    })
    return () => controls.stop()
  }, [value, reduced])

  return (
    <span className="tabular-nums lining-nums">
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  )
}
