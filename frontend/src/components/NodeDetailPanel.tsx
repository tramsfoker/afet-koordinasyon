import { useEffect, useState } from 'react'
import type { ChatMessage, MeshNode } from '../types'
import { formatTimeTR } from '../utils/dateFormat'
import { haversineKm } from '../utils/geo'
import { displayNameForNodeId, nodeDisplayLabel } from '../utils/nodeDisplay'
import { isEffectivelyOnline } from '../utils/nodeOnline'
import { roleColorHex, roleTone } from '../utils/roleStyle'

interface Props {
  node: MeshNode
  nodes: MeshNode[]
  nowMs: number
  messages: ChatMessage[]
  centerLat: number | null
  centerLon: number | null
  onClose: () => void
  onShowOnMap: () => void
  onSendMessage: () => void
  onRequestLocation: () => void
  onSendTemplate: (text: string) => void
  onRename: (name: string) => Promise<void>
  onTeamChange: (isTeam: boolean) => Promise<boolean>
  myNodeId?: string | null
}

function initials(n: MeshNode): string {
  const s = nodeDisplayLabel(n).trim()
  const parts = s.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return s.slice(0, 2).toUpperCase()
}

export function NodeDetailPanel({
  node,
  nodes,
  nowMs,
  messages,
  centerLat,
  centerLon,
  onClose,
  onShowOnMap,
  onSendMessage,
  onRequestLocation,
  onSendTemplate,
  onRename,
  onTeamChange,
  myNodeId,
}: Props) {
  const eff = isEffectivelyOnline(node, nowMs)
  const [nameDraft, setNameDraft] = useState(node.fullName || nodeDisplayLabel(node))
  const [savingName, setSavingName] = useState(false)
  const [teamUi, setTeamUi] = useState(node.isTeam)

  useEffect(() => {
    setNameDraft(node.fullName || nodeDisplayLabel(node))
  }, [node.nodeId, node.fullName])
  useEffect(() => {
    setTeamUi(node.isTeam)
  }, [node.nodeId, node.isTeam])
  const tone = roleTone(node.role)
  const bg = roleColorHex(tone)
  const dist =
    centerLat != null &&
    centerLon != null &&
    node.latitude != null &&
    node.longitude != null
      ? haversineKm(centerLat, centerLon, node.latitude, node.longitude)
      : null

  const related = messages
    .filter(
      (m) => m.fromNode === node.nodeId || m.toNode === node.nodeId,
    )
    .slice(-10)
    .reverse()

  const copyCoords = () => {
    if (node.latitude == null || node.longitude == null) return
    void navigator.clipboard?.writeText(`${node.latitude}, ${node.longitude}`)
  }

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-nilufer-text/15 bg-nilufer-surface">
      <div className="flex items-start gap-2 border-b border-nilufer-text/10 p-2">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white"
          style={{ backgroundColor: bg }}
        >
          {initials(node)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold text-nilufer-text">{nodeDisplayLabel(node)}</div>
          <div className="font-mono text-[10px] text-nilufer-text/50">{node.nodeId}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-nilufer-text/70">
            <span>{node.role || 'Görev —'}</span>
            {node.team ? <span>· {node.team}</span> : null}
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={teamUi}
                onChange={(e) => {
                  const v = e.target.checked
                  const revert = teamUi
                  setTeamUi(v)
                  void onTeamChange(v)
                    .then((confirmed) => setTeamUi(confirmed))
                    .catch(() => setTeamUi(revert))
                }}
              />
              Ekibimizden
            </label>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            <input
              className="min-w-0 flex-1 rounded border border-nilufer-text/20 px-1 text-xs"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Görünen ad (full_name)"
            />
            <button
              type="button"
              disabled={savingName || !nameDraft.trim()}
              className="shrink-0 rounded bg-nilufer-primary px-2 py-0.5 text-[11px] text-white disabled:opacity-50"
              onClick={() => {
                setSavingName(true)
                void onRename(nameDraft.trim()).finally(() => setSavingName(false))
              }}
            >
              Kaydet
            </button>
          </div>
          <span
            className={`mt-1 inline-block rounded px-2 py-0.5 text-[11px] font-medium ${
              eff ? 'bg-green-100 text-green-800' : 'bg-nilufer-bg text-nilufer-text/60'
            }`}
          >
            {eff ? 'Çevrimiçi' : 'Çevrimdışı'}
          </span>
        </div>
        <button
          type="button"
          className="text-nilufer-text/50 hover:text-nilufer-text"
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 text-sm">
        <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded bg-nilufer-bg p-2">
            <div className="text-nilufer-text/60">Batarya</div>
            <div className="font-medium">
              {node.batteryLevel != null ? `%${node.batteryLevel}` : '—'}
            </div>
            {node.batteryLevel != null && (
              <div className="mt-1 h-1.5 overflow-hidden rounded bg-white">
                <div
                  className="h-full bg-nilufer-success"
                  style={{ width: `${Math.min(100, node.batteryLevel)}%` }}
                />
              </div>
            )}
          </div>
          <div className="rounded bg-nilufer-bg p-2">
            <div className="text-nilufer-text/60">Sinyal</div>
            <div className="font-medium">
              {node.rssi != null ? `${node.rssi} dBm` : '—'}
            </div>
          </div>
          <div className="rounded bg-nilufer-bg p-2">
            <div className="text-nilufer-text/60">Mesafe</div>
            <div className="font-medium">
              {dist != null ? `~${dist.toFixed(1)} km` : '—'}
            </div>
          </div>
          <div className="rounded bg-nilufer-bg p-2">
            <div className="text-nilufer-text/60">Atlama</div>
            <div className="font-medium">
              {node.hopsAway != null ? `${node.hopsAway} hop` : '—'}
            </div>
          </div>
          <div className="rounded bg-nilufer-bg p-2">
            <div className="text-nilufer-text/60">Son görülme</div>
            <div className="font-medium">{formatTimeTR(node.lastHeard)}</div>
          </div>
          <div className="rounded bg-nilufer-bg p-2">
            <div className="text-nilufer-text/60">Yazılım</div>
            <div className="font-medium">{node.firmwareVersion ?? '—'}</div>
          </div>
        </div>
        <div className="mb-3 rounded bg-nilufer-bg p-2 text-xs">
          <div className="mb-1 font-semibold text-nilufer-text">Konum</div>
          <div className="font-mono text-[11px]">
            {node.latitude != null && node.longitude != null ? (
              <>
                {node.latitude.toFixed(5)}, {node.longitude.toFixed(5)}
              </>
            ) : (
              '—'
            )}
          </div>
          {node.altitude != null && (
            <div>Rakım: {Math.round(node.altitude)} m</div>
          )}
          <div className="mt-2 flex flex-wrap gap-1">
            <button
              type="button"
              className="rounded border border-nilufer-primary px-2 py-1 text-nilufer-primary"
              onClick={copyCoords}
            >
              Kopyala
            </button>
            <button
              type="button"
              className="rounded bg-nilufer-primary px-2 py-1 text-white"
              onClick={onShowOnMap}
            >
              Haritada Göster
            </button>
          </div>
        </div>
        <div className="mb-3 flex flex-col gap-1">
          <button
            type="button"
            className="rounded bg-nilufer-primary py-2 text-sm font-medium text-white"
            onClick={onSendMessage}
          >
            Mesaj Gönder
          </button>
          <button
            type="button"
            className="rounded border border-nilufer-text/20 py-2 text-sm"
            onClick={onRequestLocation}
          >
            Konum İste
          </button>
          <button
            type="button"
            className="rounded border border-nilufer-text/20 py-2 text-sm"
            onClick={() => onSendTemplate('Durum Raporu İste')}
          >
            Durum Raporu İste
          </button>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold text-nilufer-text">
            Mesaj özeti (son 10)
          </div>
          <ul className="space-y-1 text-xs">
            {related.length === 0 && (
              <li className="text-nilufer-text/50">Kayıt yok</li>
            )}
            {related.map((m) => (
              <li key={m.id} className="rounded bg-white/80 px-2 py-1">
                <span className="text-nilufer-text/60">
                  {displayNameForNodeId(nodes, m.fromNode, myNodeId)}
                  {m.direction === 'out' ? ' → ' : ' ← '}
                </span>
                <span className="line-clamp-2">{m.text}</span>
                <span className="text-nilufer-text/40">
                  {' '}
                  · {formatTimeTR(m.timestamp)}
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="mt-2 text-xs text-nilufer-primary underline">
            Tüm mesajları gör
          </button>
        </div>
      </div>
    </div>
  )
}
