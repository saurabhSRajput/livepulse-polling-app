import { animate, useMotionValue } from 'framer-motion'
import { useEffect, useState } from 'react'

interface RollingNumberProps {
  value: number
  decimals?: number
  suffix?: string
  className?: string
}

export function RollingNumber({
  value,
  decimals = 0,
  suffix = '',
  className = '',
}: RollingNumberProps) {
  const motionVal = useMotionValue(value)
  const [display, setDisplay] = useState(() =>
    decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString()
  )

  useEffect(() => {
    const controls = animate(motionVal, value, {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        setDisplay(decimals > 0 ? latest.toFixed(decimals) : Math.round(latest).toString())
      },
    })
    return () => controls.stop()
  }, [value, decimals, motionVal])

  return (
    <span className={`font-mono-num ${className}`}>
      {display}
      {suffix}
    </span>
  )
}
