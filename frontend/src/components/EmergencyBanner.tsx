import { MapPin, MessageCircle, X } from 'lucide-react'
import type { EmergencyItem, MeshNode } from '../types'
import { formatDateTimeTR, formatRelativeTR } from '../utils/dateFormat'
import { nodeDisplayLabel } from '../utils/nodeDisplay'

interface Props {
  nodes: MeshNode[]
  items: EmergencyItem[]
  onDismiss: (id: string) => void
  onFocusMap: (lat: number, lon: number) => void
  onReply: (nodeId: string) => void
}

export function EmergencyBanner({
  nodes,
  items,
  onDismiss,
  onFocusMap,
  onReply,
}: Props) {
  if (items.length === 0) return null

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[5000] flex flex-col gap-1 p-2 pointer-events-none">
      {items.map((e) => {
        const node = nodes.find((n) => n.nodeId === e.nodeId)
        const name = node ? nodeDisplayLabel(node) : e.nodeId
        const role = node?.role ?? null
        const lat = node?.latitude ?? null
        const lon = node?.longitude ?? null
        return (
        <div
          key={e.id}
          className="pointer-events-auto flex flex-wrap items-center gap-2 border-2 border-white/30 bg-nilufer-error px-3 py-2 text-white shadow-lg animate-banner-pulse"
        >
          <span className="font-semibold">
            🚨 {name} — {role || 'Görev belirtilmedi'} ACİL YARDIM İSTİYOR
          </span>
          <span className="text-sm opacity-90">
            ({formatRelativeTR(e.at)} · {formatDateTimeTR(new Date(e.at).toISOString())})
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {lat != null && lon != null && (
              <button
                type="button"
                className="flex items-center gap-1 rounded bg-white/20 px-2 py-1 text-sm hover:bg-white/30"
                onClick={() => onFocusMap(lat, lon)}
              >
                <MapPin className="h-4 w-4" />
                Konuma Git
              </button>
            )}
            <button
              type="button"
              className="flex items-center gap-1 rounded bg-white/20 px-2 py-1 text-sm hover:bg-white/30"
              onClick={() => onReply(e.nodeId)}
            >
              <MessageCircle className="h-4 w-4" />
              Yanıtla
            </button>
            <button
              type="button"
              aria-label="Kapat"
              className="rounded p-1 hover:bg-white/20"
              onClick={() => onDismiss(e.id)}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        )
      })}
    </div>
  )
}
