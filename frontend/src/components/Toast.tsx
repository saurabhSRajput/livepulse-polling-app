import { motion } from 'framer-motion'
import { AlertCircle, CheckCircle2 } from 'lucide-react'

interface ToastProps {
  message: string
  type?: 'success' | 'error'
}

export function Toast({ message, type = 'success' }: ToastProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
      className="fixed bottom-6 right-6 z-50"
      role="status"
      aria-live="polite"
    >
      <div
        className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg ${
          type === 'success'
            ? 'border-zinc-800 bg-[#09090B] text-white dark:border-zinc-200 dark:bg-white dark:text-[#09090B]'
            : 'border-red-500 bg-red-600 text-white'
        }`}
      >
        {type === 'success' ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
        ) : (
          <AlertCircle className="h-4 w-4 text-red-100" aria-hidden="true" />
        )}
        {message}
      </div>
    </motion.div>
  )
}
