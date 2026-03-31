import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import type { ActivityLogEntry, ActivityLogFilter, ChatMessage, MeshNode } from '../types'
import { mapApiMessage } from '../utils/apiMap'
import { formatTimeTR } from '../utils/dateFormat'
import { buildMessagesCsv, messagesInLastHours } from '../utils/statsUtils'

const FILTERS: { key: ActivityLogFilter; label: string }[] = [
  { key: 'all', label: 'Tümü' },
  { key: 'connection', label: 'Bağlantı' },
  { key: 'message', label: 'Mesaj' },
  { key: 'emergency', label: 'Acil' },
  { key: 'position', label: 'Konum' },
]

interface Props {
  entries: ActivityLogEntry[]
  messages: ChatMessage[]
  nodes: MeshNode[]
}

export function ActivityLogPanel({ entries, messages, nodes }: Props) {
  const [filter, setFilter] = useState<ActivityLogFilter>('all')
  const [exportHours, setExportHours] = useState<1 | 6 | 24>(24)

  const filtered = useMemo(() => {
    if (filter === 'all') return [...entries].reverse()
    return [...entries].filter((e) => e.category === filter).reverse()
  }, [entries, filter])

  const downloadCsv = async () => {
    let rows: ChatMessage[] = messagesInLastHours(messages, exportHours)
    try {
      const res = await fetch('/api/messages?limit=5000')
      if (res.ok) {
        const raw = (await res.json()) as Record<string, unknown>[]
        rows = messagesInLastHours(raw.map((r) => mapApiMessage(r)), exportHours)
      }
    } catch {
      /* yerel state */
    }
    const nodeById = new Map(nodes.map((n) => [n.nodeId, n]))
    const csv = buildMessagesCsv(rows, nodeById)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nilufer-mesajlar-${exportHours}saat.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-nilufer-surface">
      <div className="border-b border-nilufer-text/10 p-2">
        <div className="mb-2 flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                filter === f.key
                  ? 'bg-nilufer-primary text-white'
                  : 'border border-nilufer-text/20 text-nilufer-text hover:bg-nilufer-bg'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] text-nilufer-text/70">Rapor süresi:</label>
          <select
            className="rounded border border-nilufer-text/20 bg-white px-1.5 py-0.5 text-[11px]"
            value={exportHours}
            onChange={(e) => setExportHours(Number(e.target.value) as 1 | 6 | 24)}
          >
            <option value={1}>Son 1 saat</option>
            <option value={6}>Son 6 saat</option>
            <option value={24}>Son 24 saat</option>
          </select>
          <button
            type="button"
            onClick={downloadCsv}
            className="ml-auto flex items-center gap-1 rounded bg-nilufer-primary px-2 py-1 text-[11px] font-medium text-white hover:bg-nilufer-primary/90"
          >
            <Download className="h-3.5 w-3.5" />
            Rapor İndir
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2 text-xs">
        {filtered.length === 0 ? (
          <p className="text-nilufer-text/50">Henüz olay yok.</p>
        ) : (
          filtered.map((e) => (
            <div
              key={e.id}
              className={`rounded border px-2 py-1.5 ${
                e.category === 'emergency'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-nilufer-text/10 bg-nilufer-bg text-nilufer-text'
              }`}
            >
              <span className="font-mono text-[10px] text-nilufer-text/50">
                [{formatTimeTR(new Date(e.at).toISOString()).slice(0, 5)}]
              </span>{' '}
              {e.text}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
