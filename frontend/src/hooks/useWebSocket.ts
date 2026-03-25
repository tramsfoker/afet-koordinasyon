import { useCallback, useEffect, useRef, useState } from 'react'
import type { WebSocketMessage } from '../types'

const RECONNECT_MS = 3000

function wsUrl(): string {
  const env = import.meta.env.VITE_WS_URL as string | undefined
  if (env) return env
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws`
}

export interface WsHandlers {
  onMessage?: (msg: WebSocketMessage) => void
}

export function useWebSocket(handlers: WsHandlers) {
  const [wsConnected, setWsConnected] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  const sendJson = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current
    const raw = JSON.stringify(payload)
    if (ws && ws.readyState === WebSocket.OPEN) {
      console.log('[WS FE] WebSocket\'e gönderiliyor:', payload, raw)
      ws.send(raw)
    } else {
      console.warn(
        '[WS FE] Gönderilemedi — socket hazır değil. readyState=',
        ws?.readyState,
        'payload=',
        payload,
      )
    }
  }, [])

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const connect = () => {
      if (stopped) return
      const url = wsUrl()
      const ws = new WebSocket(url)
      wsRef.current = ws

      ws.onopen = () => {
        setWsConnected(true)
      }

      ws.onclose = () => {
        setWsConnected(false)
        wsRef.current = null
        if (!stopped) {
          timer = setTimeout(connect, RECONNECT_MS)
        }
      }

      ws.onerror = () => {
        ws.close()
      }

      ws.onmessage = (ev) => {
        try {
          const raw = JSON.parse(ev.data as string) as WebSocketMessage
          handlersRef.current.onMessage?.(raw)
        } catch {
          /* ignore */
        }
      }
    }

    connect()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [])

  return { wsConnected, sendJson }
}
