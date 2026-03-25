import { useEffect, useRef } from 'react'
import type { ChatMessage, MeshNode } from '../types'
import { formatTimeTR } from '../utils/dateFormat'
import { displayNameForNodeId } from '../utils/nodeDisplay'

interface Props {
  nodes: MeshNode[]
  messages: ChatMessage[]
  targetNodeId: string | null
  onTargetChange: (id: string | null) => void
  draft: string
  onDraftChange: (v: string) => void
  onSend: () => void
  onRetry?: (m: ChatMessage) => void
  disabled?: boolean
  error?: string | null
  /** Sekmeli düzende dış çerçeve kullanılıyorsa sol border kapatılır */
  embedded?: boolean
}

function statusIcon(m: ChatMessage): string {
  if (m.direction !== 'out') return ''
  if (m.deliveryStatus === 'sending') return '⏳ '
  if (m.deliveryStatus === 'sent') return '✓ '
  if (m.deliveryStatus === 'failed') return '❌ '
  return ''
}

export function ChatPanel({
  nodes,
  messages,
  targetNodeId,
  onTargetChange,
  draft,
  onDraftChange,
  onSend,
  onRetry,
  disabled,
  error,
  embedded,
}: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  const quick = ['Durum Raporu İste', 'Toplanma Emri', 'Geri Çekil']

  return (
    <div
      className={`flex h-full min-h-0 flex-col bg-nilufer-surface ${embedded ? '' : 'border-l border-nilufer-text/10'}`}
    >
      <div className="border-b border-nilufer-text/10 p-2">
        <label className="mb-1 block text-xs font-medium text-nilufer-text">Hedef</label>
        <select
          className="w-full rounded border border-nilufer-text/20 bg-white px-2 py-1.5 text-sm text-nilufer-text"
          value={targetNodeId ?? ''}
          onChange={(e) => onTargetChange(e.target.value || null)}
        >
          <option value="">Yayın (tüm saha)</option>
          {nodes.map((n) => (
            <option key={n.nodeId} value={n.nodeId}>
              {displayNameForNodeId(nodes, n.nodeId)}
            </option>
          ))}
        </select>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {messages.map((m) => {
          const outgoing = m.direction === 'out'
          const bubble = m.isEmergency
            ? 'bg-red-100 text-red-900'
            : outgoing
              ? 'ml-8 bg-nilufer-primary text-white'
              : 'mr-8 bg-nilufer-bg text-nilufer-text'
          return (
            <div
              key={m.id}
              className={`rounded-lg px-2 py-1.5 text-sm ${bubble} ${outgoing ? 'text-right' : 'text-left'}`}
            >
              <div className="font-medium">
                {statusIcon(m)}
                {outgoing
                  ? 'Merkez'
                  : displayNameForNodeId(nodes, m.fromNode)}
              </div>
              <div className="whitespace-pre-wrap break-words">{m.text}</div>
              <div
                className={`text-[10px] ${outgoing ? 'text-white/80' : 'text-nilufer-text/50'}`}
              >
                {formatTimeTR(m.timestamp)}
                {m.radioError && outgoing ? ` · ${m.radioError}` : ''}
              </div>
              {outgoing && m.deliveryStatus === 'failed' && onRetry && (
                <button
                  type="button"
                  className="mt-1 rounded border border-white/40 px-2 py-0.5 text-[11px] text-white hover:bg-white/10"
                  onClick={() => onRetry(m)}
                >
                  Tekrar Dene
                </button>
              )}
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>
      <div className="border-t border-nilufer-text/10 p-2">
        <div className="mb-2 flex flex-wrap gap-1">
          {quick.map((q) => (
            <button
              key={q}
              type="button"
              className="rounded border border-nilufer-primary/40 px-2 py-0.5 text-[11px] text-nilufer-primary hover:bg-nilufer-bg"
              onClick={() => {
                onDraftChange(q)
              }}
            >
              {q}
            </button>
          ))}
        </div>
        {error && <p className="mb-1 text-xs text-nilufer-error">{error}</p>}
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded border border-nilufer-text/20 px-2 py-1.5 text-sm"
            placeholder="Mesaj yazın…"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                onSend()
              }
            }}
          />
          <button
            type="button"
            disabled={disabled}
            className="shrink-0 rounded bg-nilufer-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            onClick={onSend}
          >
            Gönder
          </button>
        </div>
      </div>
    </div>
  )
}
