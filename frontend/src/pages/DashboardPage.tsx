import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3,
  ExternalLink,
  Lock,
  Plus,
  Share2,
  Trash2,
  Unlock,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RollingNumber } from '../components/RollingNumber'
import { ShareModal } from '../components/ShareModal'
import { Toast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useDocumentHead } from '../hooks/useDocumentHead'
import { api, ApiError } from '../services/api'
import type { Poll } from '../types'

type FilterTab = 'all' | 'open' | 'closed'

export function DashboardPage() {
  const { token, user } = useAuth()

  useDocumentHead({
    title: 'Creator Dashboard',
    description: 'Manage your live polls, toggle voting open or closed, and share QR codes.',
    canonicalPath: '/dashboard',
    noIndex: true,
  })

  const [polls, setPolls] = useState<Poll[]>([])
  const [filter, setFilter] = useState<FilterTab>('all')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [sharePoll, setSharePoll] = useState<Poll | null>(null)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const notify = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    window.setTimeout(() => setToast(null), 2800)
  }

  useEffect(() => {
    if (!token) return
    let active = true
    setLoading(true)
    api
      .getMyPolls(token)
      .then((res) => {
        if (active) setPolls(res.polls || [])
      })
      .catch((err) => {
        if (active) {
          notify(err instanceof ApiError ? err.message : 'Failed to load polls', 'error')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const handleToggleStatus = async (poll: Poll) => {
    if (!token) return
    setBusyId(poll.id)
    try {
      const res = await api.updatePollStatus(poll.id, !poll.isOpen, token)
      setPolls((prev) => prev.map((p) => (p.id === poll.id ? res.poll : p)))
      notify(res.poll.isOpen ? 'Poll reopened live' : 'Poll closed for all viewers')
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update status', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (poll: Poll) => {
    if (!token) return
    if (!window.confirm(`Delete "${poll.title}" permanently? This cannot be undone.`)) return
    setBusyId(poll.id)
    try {
      await api.deletePoll(poll.id, token)
      setPolls((prev) => prev.filter((p) => p.id !== poll.id))
      notify('Poll deleted')
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to delete poll', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const totalVotes = polls.reduce((sum, p) => sum + p.totalVotes, 0)
  const openCount = polls.filter((p) => p.isOpen).length
  const filteredPolls = polls.filter((p) => {
    if (filter === 'open') return p.isOpen
    if (filter === 'closed') return !p.isOpen
    return true
  })

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA] sm:text-3xl">
            Creator Dashboard
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Signed in as {user?.name}. Toggle live voting or project any poll in fullscreen.
          </p>
        </div>

        <Link
          to="/create"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Poll
        </Link>
      </div>

      {/* Summary Strip */}
      <div className="mt-8 grid grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: 'Polls', value: polls.length },
          { label: 'Live Open', value: openCount },
          { label: 'Total Votes', value: totalVotes },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#18181B] sm:p-5"
          >
            <p className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {stat.label}
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[#09090B] dark:text-[#FAFAFA]">
              <RollingNumber value={stat.value} />
            </p>
          </div>
        ))}
      </div>

      {/* Filter Tabs with shared layoutId pill */}
      <div className="mt-8 flex items-center justify-between gap-4">
        <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-[#18181B]">
          {(['all', 'open', 'closed'] as FilterTab[]).map((tab) => {
            const active = filter === tab
            return (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`relative rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  active
                    ? 'text-white'
                    : 'text-zinc-600 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dash-filter-pill"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#09090B] dark:bg-blue-600"
                  />
                )}
                <span className="relative z-10">{tab}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Polls List */}
      <div className="mt-4">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900"
              />
            ))}
          </div>
        ) : polls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center dark:border-zinc-800 dark:bg-[#18181B]">
            <BarChart3 className="mx-auto h-9 w-9 text-zinc-400" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold text-[#09090B] dark:text-[#FAFAFA]">
              No polls yet
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Create your first live poll and share the link or QR code with your audience.
            </p>
            <Link
              to="/create"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create your first poll
            </Link>
          </div>
        ) : filteredPolls.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400">
            No {filter} polls found.
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence initial={false}>
              {filteredPolls.map((poll) => (
                <motion.div
                  key={poll.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#18181B] dark:hover:border-zinc-700 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/poll/${poll.slug || poll.id}`}
                        className="truncate text-base font-bold text-[#09090B] hover:text-blue-600 dark:text-[#FAFAFA] dark:hover:text-blue-400"
                      >
                        {poll.title}
                      </Link>
                      <span
                        className={`font-mono-num inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          poll.isOpen
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800/60'
                            : 'bg-zinc-100 text-zinc-600 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700'
                        }`}
                      >
                        {poll.isOpen ? 'OPEN' : 'CLOSED'}
                      </span>
                    </div>
                    <div className="font-mono-num mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{poll.options.length} options</span>
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {poll.totalVotes} {poll.totalVotes === 1 ? 'vote' : 'votes'}
                      </span>
                      <span>/{poll.slug || poll.id}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setSharePoll(poll)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Share
                    </button>

                    <button
                      onClick={() => handleToggleStatus(poll)}
                      disabled={busyId === poll.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {poll.isOpen ? (
                        <>
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Close
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                          Reopen
                        </>
                      )}
                    </button>

                    <Link
                      to={`/poll/${poll.slug || poll.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600/10 px-3 py-1.5 text-xs font-semibold text-blue-600 transition hover:bg-blue-600/15 dark:bg-blue-500/15 dark:text-blue-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Open
                    </Link>

                    <button
                      onClick={() => handleDelete(poll)}
                      disabled={busyId === poll.id}
                      aria-label="Delete poll"
                      className="inline-flex items-center justify-center rounded-lg border border-zinc-200 p-1.5 text-zinc-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-zinc-700 dark:hover:border-red-900/70 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <ShareModal
        open={!!sharePoll}
        onClose={() => setSharePoll(null)}
        pollTitle={sharePoll?.title || ''}
        pollUrl={
          sharePoll ? `${window.location.origin}/poll/${sharePoll.slug || sharePoll.id}` : ''
        }
      />

      <AnimatePresence>
        {toast && <Toast message={toast.message} type={toast.type} />}
      </AnimatePresence>
    </div>
  )
}
