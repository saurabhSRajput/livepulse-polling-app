import confetti from 'canvas-confetti'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  QrCode,
  Unlock,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { LiveBadge } from '../components/LiveBadge'
import { ResultBars } from '../components/ResultBars'
import { RollingNumber } from '../components/RollingNumber'
import { ShareModal } from '../components/ShareModal'
import { Toast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useDocumentHead } from '../hooks/useDocumentHead'
import { usePollSocket } from '../hooks/usePollSocket'
import { api, ApiError } from '../services/api'
import type { Poll, RealtimeEvent } from '../types'

const VOTED_STORAGE_PREFIX = 'lp_voted_'

export function PollPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const { user, token } = useAuth()

  const [poll, setPoll] = useState<Poll | null>(null)
  const [hasVoted, setHasVoted] = useState(false)
  const [votedOptionId, setVotedOptionId] = useState<string | null>(null)
  const [selectedOption, setSelectedOption] = useState<string | null>(null)
  const [activeViewers, setActiveViewers] = useState(1)
  const [isExpired, setIsExpired] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [viewMode, setViewMode] = useState<'vote' | 'results'>('vote')
  const [presenterMode, setPresenterMode] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    window.setTimeout(() => setToast(null), 2800)
  }, [])

  const canonicalSlug = poll?.slug || id || ''
  const pollUrl = `${window.location.origin}/poll/${canonicalSlug}`
  const isOwner = !!(user && poll && user.id === poll.creatorId)

  useDocumentHead({
    title: poll ? poll.title : 'Live Poll',
    description: poll
      ? poll.description || `Vote live on "${poll.title}" and watch results update in real time.`
      : 'Vote on a live poll and watch results stream in real time with zero refreshes.',
    canonicalPath: canonicalSlug ? `/poll/${canonicalSlug}` : undefined,
  })

  useEffect(() => {
    if (!presenterMode) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenterMode(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [presenterMode])

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setLoadError(null)

    const storageKey = `${VOTED_STORAGE_PREFIX}${id}`
    const localChoice = localStorage.getItem(storageKey)

    api
      .getPoll(id)
      .then((res) => {
        if (!active) return
        setPoll(res.poll)
        setActiveViewers(Math.max(res.activeViewers, 1))
        setIsExpired(res.isExpired)
        const idChoice = localStorage.getItem(`${VOTED_STORAGE_PREFIX}${res.poll.id}`) || localChoice
        const already = res.hasVoted || !!idChoice
        setHasVoted(already)
        if (idChoice) setVotedOptionId(idChoice)
        if (already || !res.poll.isOpen || res.isExpired) {
          setViewMode('results')
        }
        if ((location.state as { justCreated?: boolean } | null)?.justCreated) {
          setShareOpen(true)
        }
      })
      .catch((err) => {
        if (!active) return
        setLoadError(err instanceof ApiError ? err.message : 'Poll could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [id, location.state])

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      if (event.type === 'vote_update' && event.options) {
        setPoll((prev) => {
          if (!prev) return prev
          return {
            ...prev,
            options: event.options!,
            totalVotes: event.totalVotes ?? prev.totalVotes,
            isOpen: event.isOpen ?? prev.isOpen,
          }
        })
      } else if (event.type === 'viewer_count' && typeof event.activeViewers === 'number') {
        setActiveViewers(Math.max(event.activeViewers, 1))
      } else if (event.type === 'poll_status' && typeof event.isOpen === 'boolean') {
        setPoll((prev) => (prev ? { ...prev, isOpen: event.isOpen! } : prev))
        if (!event.isOpen) {
          setViewMode('results')
          notify('Poll closed by host')
        } else {
          notify('Poll reopened by host')
        }
      } else if (event.type === 'poll_deleted') {
        setDeleted(true)
      }
    },
    [notify]
  )

  const connectionState = usePollSocket({
    pollId: id,
    enabled: !!poll && !deleted,
    onEvent: handleRealtimeEvent,
  })

  const handleVote = async () => {
    if (!id || !selectedOption || submitting) return
    setSubmitting(true)
    try {
      const res = await api.vote(id, selectedOption)
      setPoll(res.poll)
      setHasVoted(true)
      setVotedOptionId(res.votedOptionId)
      localStorage.setItem(`${VOTED_STORAGE_PREFIX}${res.poll.id}`, res.votedOptionId)
      if (id !== res.poll.id) {
        localStorage.setItem(`${VOTED_STORAGE_PREFIX}${id}`, res.votedOptionId)
      }
      setViewMode('results')
      confetti({
        particleCount: 32,
        spread: 60,
        origin: { y: 0.65 },
        colors: ['#2563EB', '#10B981', '#09090B'],
        disableForReducedMotion: true,
      })
      notify('Vote counted live!')
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to submit vote.'
      notify(msg, 'error')
      if (err instanceof ApiError && err.status === 409) {
        setHasVoted(true)
        setViewMode('results')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(pollUrl)
      setCopied(true)
      notify('Poll link copied!')
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      notify('Could not copy link', 'error')
    }
  }

  const handleToggleStatus = async () => {
    if (!poll || !token) return
    try {
      const res = await api.updatePollStatus(poll.id, !poll.isOpen, token)
      setPoll(res.poll)
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to toggle status', 'error')
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
      </div>
    )
  }

  if (deleted) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
        <h1 className="font-display mt-4 text-xl font-bold text-[#09090B] dark:text-[#FAFAFA]">
          This poll was deleted
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          The creator has removed this poll.
        </p>
      </div>
    )
  }

  if (loadError || !poll) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
        <h1 className="font-display mt-4 text-xl font-bold text-[#09090B] dark:text-[#FAFAFA]">
          Poll not found
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          {loadError || 'Double-check the link and try again.'}
        </p>
      </div>
    )
  }

  const canVote = poll.isOpen && !isExpired && !hasVoted

  // Projector-ready Presenter / Fullscreen Stage
  if (presenterMode) {
    return (
      <div className="bg-dot-grid fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#FAFAF9] p-6 dark:bg-[#09090B] sm:p-10">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <LiveBadge connectionState={connectionState} activeViewers={activeViewers} />
            <span className="font-mono-num text-sm font-semibold text-zinc-500 dark:text-zinc-400">
              <RollingNumber value={poll.totalVotes} /> total votes
            </span>
          </div>

          <button
            onClick={() => setPresenterMode(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#09090B] transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:bg-zinc-800"
          >
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
            Exit Presenter (Esc)
          </button>
        </div>

        <div className="mx-auto my-auto grid w-full max-w-6xl items-center gap-8 py-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA] sm:text-5xl">
              {poll.title}
            </h1>
            {poll.description && (
              <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">{poll.description}</p>
            )}
            <div className="mt-8">
              <ResultBars
                options={poll.options}
                totalVotes={poll.totalVotes}
                selectedOptionId={votedOptionId}
                large
              />
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-[#18181B]">
              <div className="rounded-xl bg-white p-3">
                <QRCodeSVG
                  value={pollUrl}
                  size={210}
                  level="M"
                  includeMargin
                  role="img"
                  aria-label={`QR code linking to poll: ${poll.title}`}
                />
              </div>
              <p className="mt-4 text-sm font-semibold text-[#09090B] dark:text-[#FAFAFA]">
                Scan to vote live
              </p>
              <p className="font-mono-num mt-1 break-all text-xs text-zinc-500 dark:text-zinc-400">
                {pollUrl}
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Top Action Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <LiveBadge connectionState={connectionState} activeViewers={activeViewers} />

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <QrCode className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            QR
          </button>

          <button
            onClick={() => setPresenterMode(true)}
            title="Open projector-ready fullscreen view"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#09090B] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Present</span>
          </button>
        </div>
      </div>

      {/* Main Poll Card */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-[#18181B] sm:p-7"
      >
        <div className="font-mono-num flex flex-wrap items-center gap-2.5 text-xs">
          {!poll.isOpen || isExpired ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-700 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-800/60">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {isExpired ? 'EXPIRED' : 'CLOSED'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/60">
              OPEN
            </span>
          )}
          <span className="text-zinc-500 dark:text-zinc-400">
            <RollingNumber value={poll.totalVotes} />{' '}
            {poll.totalVotes === 1 ? 'vote' : 'votes'}
          </span>
          {poll.expiresAt && !isExpired && (
            <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Ends {new Date(poll.expiresAt).toLocaleString()}
            </span>
          )}
        </div>

        <h1 className="font-display mt-3 text-2xl font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA] sm:text-3xl">
          {poll.title}
        </h1>
        {poll.description && (
          <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {poll.description}
          </p>
        )}

        {/* Shared-layout View Switcher */}
        <div className="mt-5 flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-zinc-200 bg-[#FAFAF9] p-1 dark:border-zinc-800 dark:bg-[#09090B]">
            {(['vote', 'results'] as const).map((tab) => {
              const disabled = tab === 'vote' && !canVote
              const active = viewMode === tab
              return (
                <button
                  key={tab}
                  onClick={() => setViewMode(tab)}
                  disabled={disabled}
                  className={`relative rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    active
                      ? 'text-white'
                      : 'text-zinc-600 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="poll-view-pill"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-blue-600"
                    />
                  )}
                  <span className="relative z-10">
                    {tab === 'vote' ? 'Vote' : 'Live Results'}
                  </span>
                </button>
              )
            })}
          </div>

          {isOwner && (
            <button
              onClick={handleToggleStatus}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {poll.isOpen ? (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {poll.isOpen ? 'Close Poll' : 'Reopen Poll'}
            </button>
          )}
        </div>

        {/* Voting or Animated Results */}
        <div className="mt-5">
          <AnimatePresence mode="wait">
            {viewMode === 'vote' && canVote ? (
              <motion.div
                key="vote-view"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-2.5"
              >
                {poll.options.map((opt) => {
                  const active = selectedOption === opt.id
                  return (
                    <motion.button
                      key={opt.id}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setSelectedOption(opt.id)}
                      className={`flex min-h-[56px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-zinc-200 bg-[#FAFAF9] hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#09090B] dark:hover:border-zinc-700'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" aria-hidden="true" />}
                      </span>
                      <span className="text-[15px] font-medium text-[#09090B] dark:text-[#FAFAFA]">
                        {opt.text}
                      </span>
                    </motion.button>
                  )
                })}

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={handleVote}
                  disabled={!selectedOption || submitting}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Submit Vote
                </motion.button>
              </motion.div>
            ) : (
              <motion.div
                key="results-view"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <ResultBars
                  options={poll.options}
                  totalVotes={poll.totalVotes}
                  selectedOptionId={votedOptionId}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        pollTitle={poll.title}
        pollUrl={pollUrl}
      />

      <AnimatePresence>
        {toast && <Toast message={toast.message} type={toast.type} />}
      </AnimatePresence>
    </div>
  )
}
