import { Megaphone } from 'lucide-react'
import type { DashboardStats, MessageVolumeBucket, OnlineCountSample } from '../types'
import { StatsDropdown } from './StatsDropdown'
import { formatDateTimeTR } from '../utils/dateFormat'

interface Props {
  wsConnected: boolean
  meshConnected: boolean
  deviceLabel: string | null
  onlineCount: number
  totalCount: number
  lastUpdate: string | null
  clock: string
  onBroadcastClick: () => void
  stats: DashboardStats
  messageBuckets: MessageVolumeBucket[]
  onlineHistory: OnlineCountSample[]
}

export function StatusBar({
  wsConnected,
  meshConnected,
  deviceLabel,
  onlineCount,
  totalCount,
  lastUpdate,
  clock,
  onBroadcastClick,
  stats,
  messageBuckets,
  onlineHistory,
}: Props) {
  const meshOk = meshConnected
  const connLabel = !wsConnected
    ? 'WebSocket yok'
    : meshOk
      ? deviceLabel
        ? `Bağlı (${deviceLabel})`
        : 'Bağlı'
      : 'Cihaz bekleniyor'

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-4 bg-nilufer-primary px-4 text-white shadow">
      <h1 className="text-sm font-semibold tracking-tight sm:text-base">
        Nilüfer Afet Koordinasyon Merkezi
      </h1>
      <div className="hidden text-sm md:block text-center flex-1 truncate">{connLabel}</div>
      <div className="flex items-center gap-3 text-sm">
        <span title="Ağ bağlantısı">
          {wsConnected ? '🟢 WS' : '🔴 WS'} {meshOk ? '🟢 RF' : '🔴 RF'}
        </span>
        <span className="hidden sm:inline">
          Cihaz: {onlineCount}/{totalCount}
        </span>
        <span className="hidden lg:inline text-xs opacity-90" title="Son güncelleme">
          Son: {lastUpdate ? formatDateTimeTR(lastUpdate) : '—'}
        </span>
        <span className="font-mono text-xs">{clock}</span>
        <StatsDropdown stats={stats} messageBuckets={messageBuckets} onlineHistory={onlineHistory} />
        <button
          type="button"
          onClick={onBroadcastClick}
          className="flex items-center gap-1 rounded bg-white/15 px-2 py-1 text-xs font-medium hover:bg-white/25"
        >
          <Megaphone className="h-4 w-4" />
          <span className="hidden sm:inline">Tüm Sahaya Mesaj</span>
        </button>
      </div>
    </header>
  )
}
