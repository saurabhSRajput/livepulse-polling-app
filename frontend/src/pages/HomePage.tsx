import confetti from 'canvas-confetti'
import { motion } from 'framer-motion'
import { ArrowRight, Play, RotateCcw, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LiveBadge } from '../components/LiveBadge'
import { ResultBars } from '../components/ResultBars'
import { RollingNumber } from '../components/RollingNumber'
import { useAuth } from '../context/AuthContext'
import { useDocumentHead } from '../hooks/useDocumentHead'
import type { PollOption } from '../types'

const INITIAL_DEMO_OPTIONS: PollOption[] = [
  { id: 'demo_go', text: 'Go + Redis Pub/Sub', votes: 18 },
  { id: 'demo_node', text: 'Node.js + Socket.io', votes: 16 },
  { id: 'demo_rust', text: 'Rust + Axum', votes: 11 },
  { id: 'demo_py', text: 'Python + FastAPI', votes: 7 },
]

export function HomePage() {
  const { user } = useAuth()
  const widgetRef = useRef<HTMLDivElement>(null)

  useDocumentHead({
    title: 'LivePulse — Real-Time Live Polling with Zero Refresh',
    description:
      'Create a poll in seconds, share a link or QR code, and watch audience votes stream live across every screen with zero page refreshes.',
    canonicalPath: '/',
  })

  const [options, setOptions] = useState<PollOption[]>(INITIAL_DEMO_OPTIONS)
  const [votedId, setVotedId] = useState<string | null>(null)
  const [simulating, setSimulating] = useState(true)
  const [viewers, setViewers] = useState(14)

  const totalVotes = options.reduce((sum, o) => sum + o.votes, 0)

  // Gentle live crowd simulation so visitors see rank reordering & +1 pulses immediately
  useEffect(() => {
    if (!simulating) return
    const timer = window.setInterval(() => {
      setOptions((prev) => {
        const idx = Math.floor(Math.random() * prev.length)
        return prev.map((o, i) => (i === idx ? { ...o, votes: o.votes + 1 } : o))
      })
      setViewers((v) => Math.max(8, Math.min(29, v + (Math.random() > 0.5 ? 1 : -1))))
    }, 2400)
    return () => window.clearInterval(timer)
  }, [simulating])

  const handleDemoVote = (optionId: string) => {
    setOptions((prev) =>
      prev.map((o) => (o.id === optionId ? { ...o, votes: o.votes + 1 } : o))
    )
    setVotedId(optionId)
    confetti({
      particleCount: 28,
      spread: 55,
      origin: { y: 0.65 },
      colors: ['#2563EB', '#10B981', '#09090B'],
      disableForReducedMotion: true,
    })
  }

  const handleResetDemo = () => {
    setOptions(INITIAL_DEMO_OPTIONS)
    setVotedId(null)
  }

  const handleTryDemo = () => {
    widgetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setSimulating(true)
  }

  return (
    <div className="bg-dot-grid min-h-[calc(100vh-3.5rem)]">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-20">
        {/* Left: Tight Editorial Pitch */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-5"
        >
          <div className="font-mono-num mb-5 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Go &bull; Redis Pub/Sub &bull; MongoDB
          </div>

          <h1 className="font-display text-4xl font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA] sm:text-5xl">
            Ask once. Watch every vote land live.
          </h1>

          <p className="mt-4 max-w-md text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
            Launch a shareable QR poll in seconds and stream zero-refresh audience results across
            every device.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to={user ? '/create' : '/register'}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 active:scale-[0.98]"
            >
              Create a Live Poll
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={handleTryDemo}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 py-3 text-sm font-semibold text-[#09090B] transition hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.98] dark:border-zinc-800 dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-700"
            >
              <Play className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Try Demo
            </button>
          </div>
        </motion.section>

        {/* Right: Interactive Live Mini-Poll Workspace */}
        <motion.section
          ref={widgetRef}
          aria-labelledby="demo-poll-heading"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7"
        >
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-[#18181B] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-4 dark:border-zinc-800/80">
              <LiveBadge
                connectionState={simulating ? 'connected' : 'disconnected'}
                activeViewers={viewers}
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSimulating((s) => !s)}
                  className={`font-mono-num inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    simulating
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400'
                  }`}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {simulating ? 'Crowd Sim: ON' : 'Crowd Sim: PAUSED'}
                </button>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  aria-label="Reset demo votes"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 transition hover:bg-zinc-50 hover:text-[#09090B] dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-4">
              <h2
                id="demo-poll-heading"
                className="font-display text-lg font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA] sm:text-xl"
              >
                Best stack for real-time backends?
              </h2>
              <span className="font-mono-num shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
                <RollingNumber value={totalVotes} /> votes
              </span>
            </div>

            {/* Interactive Vote Buttons (Click directly to cast a vote in the demo) */}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {options.map((opt) => {
                const isSelected = votedId === opt.id
                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => handleDemoVote(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-zinc-200 bg-[#FAFAF9] text-zinc-800 hover:border-blue-500 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-200 dark:hover:border-blue-500'
                    }`}
                  >
                    <span className="block truncate">{opt.text.split(' + ')[0]}</span>
                    <span
                      className={`font-mono-num mt-0.5 block text-[10px] ${
                        isSelected ? 'text-blue-100' : 'text-zinc-400'
                      }`}
                    >
                      +1 vote
                    </span>
                  </motion.button>
                )
              })}
            </div>

            <div className="mt-4">
              <ResultBars
                options={options}
                totalVotes={totalVotes}
                selectedOptionId={votedId}
              />
            </div>

            <p className="font-mono-num mt-3 text-[11px] text-zinc-400 dark:text-zinc-500">
              Click any option above to cast a vote and watch ranks spring-reorder live.
            </p>
          </div>
        </motion.section>
      </div>
    </div>
  )
}
