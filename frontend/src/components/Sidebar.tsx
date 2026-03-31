import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ChatMessage, MeshNode } from '../types'
import { formatRelativeTR } from '../utils/dateFormat'
import { isEffectivelyOnline } from '../utils/nodeOnline'
import { NodeCard } from './NodeCard'
import { NodeDetailPanel } from './NodeDetailPanel'

export type NodeFilter = 'all' | 'online' | 'offline' | 'emergency'
export type TeamFilter = 'all' | 'team' | 'other'

interface Props {
  nodes: MeshNode[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  filter: NodeFilter
  onFilterChange: (f: NodeFilter) => void
  teamFilter: TeamFilter
  onTeamFilterChange: (f: TeamFilter) => void
  nowMs: number
  messages: ChatMessage[]
  centerLat: number | null
  centerLon: number | null
  onShowOnMap: (node: MeshNode) => void
  onSendMessage: (nodeId: string) => void
  onRequestLocation: (nodeId: string) => void
  onSendTemplate: (nodeId: string, text: string) => void
  onNodeRename: (nodeId: string, name: string) => Promise<void>
  onNodeTeamChange: (nodeId: string, isTeam: boolean) => Promise<boolean>
  myNodeId?: string | null
}

export function Sidebar({
  nodes,
  selectedId,
  onSelect,
  filter,
  onFilterChange,
  messages,
  centerLat,
  centerLon,
  onShowOnMap,
  onSendMessage,
  onRequestLocation,
  onSendTemplate,
  teamFilter,
  onTeamFilterChange,
  nowMs,
  onNodeRename,
  onNodeTeamChange,
  myNodeId,
}: Props) {
  const [q, setQ] = useState('')
  const selected = nodes.find((n) => n.nodeId === selectedId)

  const filtered = useMemo(() => {
    let list = nodes
    if (filter === 'online') list = list.filter((n) => isEffectivelyOnline(n, nowMs))
    if (filter === 'offline') list = list.filter((n) => !isEffectivelyOnline(n, nowMs))
    if (filter === 'emergency') list = list.filter((n) => n.hasEmergency)
    if (teamFilter === 'team') list = list.filter((n) => n.isTeam)
    if (teamFilter === 'other') list = list.filter((n) => !n.isTeam)
    if (q.trim()) {
      const s = q.toLowerCase()
      list = list.filter(
        (n) =>
          n.nodeId.toLowerCase().includes(s) ||
          (n.longName && n.longName.toLowerCase().includes(s)) ||
          (n.shortName && n.shortName.toLowerCase().includes(s)) ||
          (n.fullName && n.fullName.toLowerCase().includes(s)) ||
          (n.role && n.role.toLowerCase().includes(s)),
      )
    }
    return list
  }, [nodes, filter, teamFilter, q, nowMs])

  const tabs: { id: NodeFilter; label: string }[] = [
    { id: 'all', label: 'Tümü' },
    { id: 'online', label: 'Çevrimiçi' },
    { id: 'offline', label: 'Çevrimdışı' },
    { id: 'emergency', label: 'Acil' },
  ]

  const teamTabs: { id: TeamFilter; label: string }[] = [
    { id: 'all', label: 'Tümü' },
    { id: 'team', label: 'Ekibimiz' },
    { id: 'other', label: 'Diğer' },
  ]

  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-r border-nilufer-text/10 bg-nilufer-bg">
      {selected ? (
        <NodeDetailPanel
          node={selected}
          nodes={nodes}
          nowMs={nowMs}
          messages={messages}
          centerLat={centerLat}
          centerLon={centerLon}
          onClose={() => onSelect(null)}
          onShowOnMap={() => onShowOnMap(selected)}
          onSendMessage={() => onSendMessage(selected.nodeId)}
          onRequestLocation={() => onRequestLocation(selected.nodeId)}
          onSendTemplate={(text) => onSendTemplate(selected.nodeId, text)}
          onRename={(name) => onNodeRename(selected.nodeId, name)}
          onTeamChange={(isTeam) => onNodeTeamChange(selected.nodeId, isTeam)}
          myNodeId={myNodeId}
        />
      ) : (
        <>
          <div className="border-b border-nilufer-text/10 p-2">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-nilufer-text/40" />
              <input
                className="w-full rounded border border-nilufer-text/20 bg-white py-1.5 pl-8 pr-2 text-sm"
                placeholder="Ara…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onFilterChange(t.id)}
                  className={`rounded px-2 py-0.5 text-xs font-medium ${
                    filter === t.id
                      ? 'bg-nilufer-primary text-white'
                      : 'bg-white text-nilufer-text/70'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1 border-t border-nilufer-text/10 pt-2">
              {teamTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onTeamFilterChange(t.id)}
                  className={`rounded px-2 py-0.5 text-xs font-medium ${
                    teamFilter === t.id
                      ? 'bg-nilufer-primary/90 text-white'
                      : 'bg-white text-nilufer-text/70'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {filter === 'emergency' && filtered.length === 0 && (
              <p className="p-2 text-xs text-nilufer-text/50">
                Acil bildirimi olan cihaz yok.
              </p>
            )}
            {filtered.map((n) => (
              <div
                key={n.nodeId}
                className={n.hasEmergency ? 'rounded-lg ring-2 ring-nilufer-error' : ''}
              >
                <NodeCard
                  node={n}
                  nowMs={nowMs}
                  selected={n.nodeId === selectedId}
                  onSelect={() => onSelect(n.nodeId)}
                  onRename={onNodeRename}
                  onTeamChange={onNodeTeamChange}
                />
                {filter === 'emergency' && n.hasEmergency && n.emergencyAt != null && (
                  <div className="px-2 pb-1 text-center text-[10px] font-medium text-nilufer-error">
                    {formatRelativeTR(n.emergencyAt)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  )
}
