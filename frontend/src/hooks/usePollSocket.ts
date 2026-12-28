import { useEffect, useRef, useState } from 'react'
import { buildWebSocketUrl } from '../services/api'
import type { ConnectionState, RealtimeEvent } from '../types'

interface UsePollSocketOptions {
  pollId: string | undefined
  enabled?: boolean
  onEvent: (event: RealtimeEvent) => void
}

export function usePollSocket({ pollId, enabled = true, onEvent }: UsePollSocketOptions) {
  const [status, setStatus] = useState<ConnectionState>('disconnected')
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent

  useEffect(() => {
    if (!pollId || !enabled) {
      setStatus('disconnected')
      return
    }

    let ws: WebSocket | null = null
    let reconnectTimer: number | null = null
    let attempt = 0
    let disposed = false

    const connect = () => {
      if (disposed) return
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting')

      const url = buildWebSocketUrl(pollId)
      ws = new WebSocket(url)

      ws.onopen = () => {
        if (disposed) return
        attempt = 0
        setStatus('connected')
      }

      ws.onmessage = (msg) => {
        try {
          const event = JSON.parse(msg.data) as RealtimeEvent
          onEventRef.current(event)
        } catch {
          // Ignore malformed payloads
        }
      }

      ws.onerror = () => {
        ws?.close()
      }

      ws.onclose = () => {
        if (disposed) return
        attempt += 1
        setStatus('reconnecting')
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 12000)
        reconnectTimer = window.setTimeout(connect, delay)
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close()
      }
      setStatus('disconnected')
    }
  }, [pollId, enabled])

  return status
}
