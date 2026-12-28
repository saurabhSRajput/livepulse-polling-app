import type { ConnectionState } from '../types'

interface LiveBadgeProps {
  connectionState: ConnectionState
  activeViewers: number
}

export function LiveBadge({ connectionState, activeViewers }: LiveBadgeProps) {
  const isConnected = connectionState === 'connected'
  const isReconnecting = connectionState === 'reconnecting' || connectionState === 'connecting'

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-300">
      <span className="relative flex h-2 w-2 items-center justify-center" aria-hidden="true">
        {isConnected && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
        )}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            isConnected
              ? 'bg-emerald-500'
              : isReconnecting
                ? 'animate-pulse bg-amber-500'
                : 'bg-zinc-400'
          }`}
        />
      </span>

      <span className="font-mono-num tracking-tight">
        {isConnected ? (
          <>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">LIVE</span>
            <span className="mx-1.5 text-zinc-300 dark:text-zinc-700">&bull;</span>
            <span>{activeViewers} watching</span>
          </>
        ) : isReconnecting ? (
          <span className="font-semibold text-amber-600 dark:text-amber-400">
            Reconnecting...
          </span>
        ) : (
          <span className="text-zinc-500">Offline</span>
        )}
      </span>
    </div>
  )
}
