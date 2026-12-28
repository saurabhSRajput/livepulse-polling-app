import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, ArrowLeft, CornerDownLeft, Loader2, Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useDocumentHead } from '../hooks/useDocumentHead'
import { api, ApiError } from '../services/api'

interface OptionDraft {
  key: number
  value: string
}

export function CreatePollPage() {
  const { token } = useAuth()
  const navigate = useNavigate()

  useDocumentHead({
    title: 'Create a Live Poll',
    description: 'Create a new real-time poll with dynamic options and optional expiry.',
    canonicalPath: '/create',
    noIndex: true,
  })

  const nextKeyRef = useRef(3)
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({})

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [options, setOptions] = useState<OptionDraft[]>([
    { key: 1, value: '' },
    { key: 2, value: '' },
  ])
  const [expiresAt, setExpiresAt] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const focusOption = (key: number) => {
    window.requestAnimationFrame(() => {
      inputRefs.current[key]?.focus()
    })
  }

  const addOption = (autoFocus = false) => {
    if (options.length >= 10) return
    const key = nextKeyRef.current++
    setOptions((prev) => [...prev, { key, value: '' }])
    if (autoFocus) focusOption(key)
  }

  const removeOption = (index: number) => {
    if (options.length <= 2) return
    const prevKey = options[Math.max(0, index - 1)]?.key
    setOptions((prev) => prev.filter((_, i) => i !== index))
    if (prevKey) focusOption(prevKey)
  }

  const updateOption = (index: number, value: string) => {
    setOptions((prev) => prev.map((opt, i) => (i === index ? { ...opt, value } : opt)))
  }

  const handleOptionKeyDown = (e: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (index === options.length - 1 && options.length < 10) {
        addOption(true)
      } else {
        const nextOpt = options[index + 1]
        if (nextOpt) focusOption(nextOpt.key)
      }
    } else if (e.key === 'Backspace' && options[index].value === '' && options.length > 2) {
      e.preventDefault()
      removeOption(index)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!token) return
    setError(null)

    const trimmedOptions = options.map((o) => o.value.trim()).filter(Boolean)
    if (trimmedOptions.length < 2) {
      setError('Please enter at least 2 non-empty options.')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || undefined,
        options: trimmedOptions,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      }
      const res = await api.createPoll(payload, token)
      navigate(`/poll/${res.poll.slug || res.poll.id}`, { state: { justCreated: true } })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create poll.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <Link
        to="/dashboard"
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 transition hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-[#FAFAFA]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Dashboard
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-[#18181B] sm:p-8"
      >
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA]">
          Create a Live Poll
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Add a question and 2–10 options. Press{' '}
          <kbd className="font-mono-num rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-900">
            Enter
          </kbd>{' '}
          on the last option to add another.
        </p>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Question
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Which backend runtime should we pick for Q1?"
              className="w-full rounded-xl border border-zinc-200 bg-[#FAFAF9] px-4 py-3 text-sm text-[#09090B] outline-none transition focus:border-blue-600 focus:bg-white dark:border-zinc-800 dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Description <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add quick context for voters..."
              className="w-full resize-none rounded-xl border border-zinc-200 bg-[#FAFAF9] px-4 py-2.5 text-sm text-[#09090B] outline-none transition focus:border-blue-600 focus:bg-white dark:border-zinc-800 dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-blue-500"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Options
              </label>
              <span className="font-mono-num text-xs text-zinc-400">{options.length}/10</span>
            </div>

            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {options.map((opt, idx) => (
                  <motion.div
                    key={opt.key}
                    initial={{ opacity: 0, height: 0, y: -6 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className="flex items-center gap-2"
                  >
                    <span className="font-mono-num w-5 text-center text-xs text-zinc-400">
                      {idx + 1}.
                    </span>
                    <input
                      ref={(el) => {
                        inputRefs.current[opt.key] = el
                      }}
                      type="text"
                      required
                      maxLength={100}
                      value={opt.value}
                      onChange={(e) => updateOption(idx, e.target.value)}
                      onKeyDown={(e) => handleOptionKeyDown(e, idx)}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 rounded-xl border border-zinc-200 bg-[#FAFAF9] px-4 py-2.5 text-sm text-[#09090B] outline-none transition focus:border-blue-600 focus:bg-white dark:border-zinc-800 dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-blue-500"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOption(idx)}
                        aria-label={`Remove option ${idx + 1}`}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 text-zinc-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {options.length < 10 && (
              <button
                type="button"
                onClick={() => addOption(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add option
                <CornerDownLeft className="ml-1 h-3 w-3 opacity-60" aria-hidden="true" />
              </button>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Auto-close time <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 bg-[#FAFAF9] px-4 py-2.5 text-sm text-[#09090B] outline-none transition focus:border-blue-600 focus:bg-white dark:border-zinc-800 dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-blue-500"
            />
          </div>

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Launch Live Poll
          </motion.button>
        </form>
      </motion.div>
    </div>
  )
}
