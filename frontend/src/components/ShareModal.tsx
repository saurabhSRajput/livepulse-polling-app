import { AnimatePresence, motion } from 'framer-motion'
import { Check, Copy, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'

interface ShareModalProps {
  open: boolean
  onClose: () => void
  pollUrl: string
  pollTitle: string
}

export function ShareModal({ open, onClose, pollUrl, pollTitle }: ShareModalProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pollUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback ignored
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 6 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#18181B]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#09090B] dark:text-[#FAFAFA]">
                  Share Poll
                </h2>
                <p className="mt-0.5 line-clamp-1 text-sm text-zinc-500 dark:text-zinc-400">
                  {pollTitle}
                </p>
              </div>
              <button
                onClick={onClose}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-col items-center rounded-xl border border-zinc-200 bg-[#FAFAF9] p-6 dark:border-zinc-800 dark:bg-white">
              <QRCodeSVG
                value={pollUrl}
                size={184}
                level="M"
                includeMargin
                role="img"
                aria-label={`QR code linking to poll: ${pollTitle}`}
              />
              <p className="mt-3 text-xs font-medium text-zinc-500">
                Scan with phone camera to join &amp; vote live
              </p>
            </div>

            <div className="mt-5">
              <label className="font-mono-num mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Shareable URL
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={pollUrl}
                  aria-label="Shareable poll URL"
                  className="font-mono-num flex-1 rounded-xl border border-zinc-200 bg-[#FAFAF9] px-3 py-2.5 text-xs text-zinc-800 outline-none dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-200"
                />
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={handleCopy}
                  className={`inline-flex min-w-[104px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-colors ${
                    copied ? 'bg-emerald-600' : 'bg-blue-600 hover:bg-blue-500'
                  }`}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {copied ? (
                      <motion.span
                        key="copied"
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="inline-flex items-center gap-1"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Copied
                      </motion.span>
                    ) : (
                      <motion.span
                        key="copy"
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="inline-flex items-center gap-1"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy Link
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
