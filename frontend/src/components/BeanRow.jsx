import { useId } from 'react'

const MAX_BEANS = 600
const UNIT = 12

// One bean per customer, laid out in rows. Above MAX_BEANS each bean stands for several customers.
export default function BeanRow({ count, scale = 1, color, columns = 60 }) {
  const id = useId()
  const beans = Math.ceil(count / scale)
  const full = Math.floor(beans / columns), rest = beans % columns
  const rows = Math.max(1, full + (rest ? 1 : 0))
  return (
    <svg viewBox={`0 0 ${columns * UNIT} ${rows * UNIT}`} className="block w-full h-auto" aria-hidden="true">
      <defs>
        <pattern id={id} width={UNIT} height={UNIT} patternUnits="userSpaceOnUse">
          <g transform={`rotate(-32 ${UNIT / 2} ${UNIT / 2})`}>
            <ellipse cx="6" cy="6" rx="4.9" ry="3.500" fill={color} />
            <path d="M2 6 Q4.500 4.800 6 6 T10 6" stroke="#1a0f08" strokeOpacity="0.65" strokeWidth="0.9" fill="none" />
          </g>
        </pattern>
      </defs>
      {full > 0 && <rect width={columns * UNIT} height={full * UNIT} fill={`url(#${id})`} />}
      {rest > 0 && <rect y={full * UNIT} width={rest * UNIT} height={UNIT} fill={`url(#${id})`} />}
    </svg>
  )
}
export const beanScale = (total) => Math.ceil(total / MAX_BEANS) || 1
