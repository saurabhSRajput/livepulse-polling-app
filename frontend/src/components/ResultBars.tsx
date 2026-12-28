import { AnimatePresence, motion } from 'framer-motion'
import { Check, Crown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PollOption } from '../types'
import { RollingNumber } from './RollingNumber'

interface ResultBarsProps {
  options: PollOption[]
  totalVotes: number
  selectedOptionId?: string | null
  large?: boolean
}

interface PulseDelta {
  id: number
  amount: number
}

export function ResultBars({
  options,
  totalVotes,
  selectedOptionId,
  large = false,
}: ResultBarsProps) {
  const prevVotesRef = useRef<Record<string, number>>({})
  const pulseCounterRef = useRef(0)
  const [pulses, setPulses] = useState<Record<string, PulseDelta>>({})

  useEffect(() => {
    const prev = prevVotesRef.current
    const hasBaseline = Object.keys(prev).length > 0
    const nextPulses: Record<string, PulseDelta> = {}

    for (const opt of options) {
      if (hasBaseline && typeof prev[opt.id] === 'number' && opt.votes > prev[opt.id]) {
        pulseCounterRef.current += 1
        nextPulses[opt.id] = {
          id: pulseCounterRef.current,
          amount: opt.votes - prev[opt.id],
        }
      }
      prev[opt.id] = opt.votes
    }

    if (Object.keys(nextPulses).length > 0) {
      setPulses((curr) => ({ ...curr, ...nextPulses }))
      const timer = window.setTimeout(() => {
        setPulses((curr) => {
          const copy = { ...curr }
          for (const [k, v] of Object.entries(nextPulses)) {
            if (copy[k]?.id === v.id) delete copy[k]
          }
          return copy
        })
      }, 950)
      return () => window.clearTimeout(timer)
    }
  }, [options])

  // Rank options by votes descending while keeping original order on ties
  const rankedOptions = useMemo(() => {
    return options
      .map((opt, idx) => ({ opt, idx }))
      .sort((a, b) => {
        if (b.opt.votes !== a.opt.votes) return b.opt.votes - a.opt.votes
        return a.idx - b.idx
      })
      .map((item) => item.opt)
  }, [options])

  const maxVotes = Math.max(...options.map((o) => o.votes), 0)
  const winnersCount = maxVotes > 0 ? options.filter((o) => o.votes === maxVotes).length : 0

  return (
    <div className={large ? 'space-y-4' : 'space-y-2.5'}>
      {rankedOptions.map((opt, rank) => {
        const percentage = totalVotes > 0 ? (opt.votes / totalVotes) * 100 : 0
        const isLeader = maxVotes > 0 && opt.votes === maxVotes
        const isSoleWinner = isLeader && winnersCount === 1
        const isUserChoice = selectedOptionId === opt.id
        const activePulse = pulses[opt.id]

        return (
          <motion.div
            key={opt.id}
            layout
            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
            className={`relative overflow-hidden rounded-xl border transition-colors duration-300 ${
              large ? 'min-h-[74px] px-5 py-4' : 'min-h-[60px] px-4 py-3.5'
            } ${
              activePulse
                ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                : isSoleWinner
                  ? 'border-blue-600/40 bg-white dark:border-blue-500/40 dark:bg-[#18181B]'
                  : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#18181B]'
            }`}
          >
            {/* Animated progress bar fill */}
            <motion.div
              className={`pointer-events-none absolute inset-y-0 left-0 ${
                isSoleWinner
                  ? 'bg-blue-600/12 dark:bg-blue-500/20'
                  : 'bg-zinc-100 dark:bg-zinc-800/80'
              }`}
              initial={false}
              animate={{ width: `${percentage}%` }}
              transition={{ type: 'spring', stiffness: 180, damping: 26 }}
            />

            <div className="relative flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${
                    isSoleWinner
                      ? 'bg-blue-600 text-white'
                      : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {isSoleWinner ? (
                    <Crown className="h-3.5 w-3.5" aria-label="Leading option" />
                  ) : (
                    rank + 1
                  )}
                </span>

                <span
                  className={`truncate font-medium text-[#09090B] dark:text-[#FAFAFA] ${
                    large ? 'text-lg' : 'text-sm sm:text-[15px]'
                  }`}
                >
                  {opt.text}
                </span>

                {isUserChoice && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-600/10 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Voted
                  </span>
                )}
              </div>

              <div className="relative flex shrink-0 items-center gap-3">
                <AnimatePresence>
                  {activePulse && (
                    <motion.span
                      key={activePulse.id}
                      initial={{ opacity: 0, y: 8, scale: 0.85 }}
                      animate={{ opacity: 1, y: -2, scale: 1 }}
                      exit={{ opacity: 0, y: -14, scale: 0.9 }}
                      transition={{ duration: 0.4 }}
                      className="font-mono-num rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-xs font-bold text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400"
                    >
                      +{activePulse.amount}
                    </motion.span>
                  )}
                </AnimatePresence>

                <span className="min-w-[4.5rem] text-right text-xs text-zinc-500 dark:text-zinc-400">
                  <RollingNumber value={opt.votes} />{' '}
                  <span>{opt.votes === 1 ? 'vote' : 'votes'}</span>
                </span>

                <RollingNumber
                  value={percentage}
                  decimals={totalVotes > 0 ? 1 : 0}
                  suffix="%"
                  className={`min-w-[3.75rem] text-right font-semibold ${
                    large ? 'text-lg' : 'text-sm'
                  } ${
                    isSoleWinner
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-[#09090B] dark:text-[#FAFAFA]'
                  }`}
                />
              </div>
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
