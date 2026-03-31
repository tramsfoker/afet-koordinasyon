import { useEffect, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { MeshNode } from '../types'
import { formatDateTimeTR } from '../utils/dateFormat'
import { nodeDisplayLabel } from '../utils/nodeDisplay'
import { isEffectivelyOnline } from '../utils/nodeOnline'
import { roleColorHex, roleTone } from '../utils/roleStyle'

interface Props {
  node: MeshNode
  selected: boolean
  onSelect: () => void
  nowMs: number
  onRename: (nodeId: string, name: string) => Promise<void>
  onTeamChange: (nodeId: string, isTeam: boolean) => Promise<boolean>
}

function initials(n: MeshNode): string {
  const s = nodeDisplayLabel(n).trim()
  const parts = s.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return s.slice(0, 2).toUpperCase() || '?'
}

export function NodeCard({
  node,
  selected,
  onSelect,
  nowMs,
  onRename,
  onTeamChange,
}: Props) {
  const tone = roleTone(node.role)
  const color = roleColorHex(tone)
  const emergency = node.hasEmergency
  const effectiveOn = isEffectivelyOnline(node, nowMs)
  const [editingId, setEditingId] = useState(false)
  const [nameDraft, setNameDraft] = useState(node.fullName || '')
  const [saving, setSaving] = useState(false)
  const [teamUi, setTeamUi] = useState(node.isTeam)

  useEffect(() => {
    setTeamUi(node.isTeam)
  }, [node.nodeId, node.isTeam])

  const startEdit = (e: MouseEvent) => {
    e.stopPropagation()
    setNameDraft(node.fullName || '')
    setEditingId(true)
  }

  const saveName = async (e?: MouseEvent) => {
    e?.stopPropagation()
    const t = nameDraft.trim()
    if (!t) return
    setSaving(true)
    try {
      await onRename(node.nodeId, t)
      setEditingId(false)
    } finally {
      setSaving(false)
    }
  }

  const onCardKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect()
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={onCardKeyDown}
      className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border p-2 text-left text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-nilufer-primary ${
        selected ? 'ring-2 ring-nilufer-primary' : ''
      } ${
        emergency
          ? 'border-nilufer-error bg-red-50'
          : node.isTeam
            ? 'border-transparent bg-white'
            : 'border-dashed border-nilufer-text/30 bg-white/90'
      } ${effectiveOn ? '' : 'opacity-60'}`}
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
        style={{ backgroundColor: color, opacity: effectiveOn ? 1 : 0.65 }}
      >
        {initials(node)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-nilufer-text">{nodeDisplayLabel(node)}</div>
        {editingId ? (
          <div className="mt-1 flex gap-1" onClick={(e) => e.stopPropagation()}>
            <input
              className="min-w-0 flex-1 rounded border border-nilufer-text/20 px-1 text-[11px]"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Görünen ad"
            />
            <button
              type="button"
              disabled={saving}
              className="shrink-0 rounded bg-nilufer-primary px-1.5 text-[10px] text-white"
              onClick={(e) => void saveName(e)}
            >
              Kaydet
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="truncate font-mono text-[10px] text-nilufer-primary hover:underline"
            onClick={startEdit}
          >
            {node.nodeId} · İsim ata
          </button>
        )}
        <div className="truncate text-xs text-nilufer-text/70">
          {node.role || 'Görev yok'}
          {node.batteryLevel != null ? ` · 🔋${node.batteryLevel}%` : ''}
          {node.rssi != null ? ` · ${node.rssi} dBm` : ''}
        </div>
        <div className="text-[10px] text-nilufer-text/50">
          Son görülme: {formatDateTimeTR(node.lastHeard)}
          {!effectiveOn ? ' · Çevrimdışı' : ''}
        </div>
        <label
          className="mt-1 flex cursor-pointer items-center gap-1 text-[10px] text-nilufer-text/80"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={teamUi}
            onChange={(e) => {
              const v = e.target.checked
              const revert = teamUi
              setTeamUi(v)
              void onTeamChange(node.nodeId, v)
                .then((confirmed) => setTeamUi(confirmed))
                .catch(() => setTeamUi(revert))
            }}
          />
          Ekibimizden
        </label>
      </div>
    </div>
  )
}
