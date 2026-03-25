import L from 'leaflet'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  ScaleControl,
  TileLayer,
  useMap,
} from 'react-leaflet'
import { Layers } from 'lucide-react'
import type { MeshNode, PositionSample } from '../types'
import { formatTimeTR } from '../utils/dateFormat'
import { nodeDisplayLabel } from '../utils/nodeDisplay'
import { isEffectivelyOnline } from '../utils/nodeOnline'
import { roleColorHex, roleTone } from '../utils/roleStyle'

const NIL_CENTER: [number, number] = [40.22, 28.95]
const ONE_H = 60 * 60 * 1000
const MIN_Z = 10
const MAX_Z = 16
/** Bursa bölgesi kilidi [güneybatı], [kuzeydoğu] lat,lng */
const MAX_BOUNDS: L.LatLngBoundsExpression = [
  [40.05, 28.65],
  [40.4, 29.25],
]

interface LayerToggles {
  personnel: boolean
  waypoints: boolean
  trace: boolean
}

export interface MapFlyTarget {
  lat: number
  lon: number
  token: number
}

function MapFlyTo({ target }: { target: MapFlyTarget | null }) {
  const map = useMap()
  useEffect(() => {
    if (!target) return
    const z = Math.min(MAX_Z, Math.max(MIN_Z, map.getZoom()))
    map.setView([target.lat, target.lon], z, { animate: true })
  }, [map, target])
  return null
}

interface Props {
  nodes: MeshNode[]
  selectedNodeId: string | null
  emergencyNodeIds: Set<string>
  trailByNode: Record<string, PositionSample[]>
  flyTo: MapFlyTarget | null
  onSelectNode: (id: string) => void
  onOpenChat: (nodeId: string) => void
}

function initials(n: MeshNode): string {
  const s = nodeDisplayLabel(n).trim()
  const parts = s.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return s.slice(0, 2).toUpperCase() || '?'
}

function buildDivIcon(
  node: MeshNode,
  selected: boolean,
  emergency: boolean,
  effectiveOnline: boolean,
): L.DivIcon {
  const tone = roleTone(node.role)
  const bg = roleColorHex(tone)
  const op = effectiveOnline ? 1 : 0.45
  const ring = emergency ? 'animate-emergency-ring' : ''
  const teamBorder = node.isTeam ? '2px solid white' : '2px dashed rgba(255,255,255,0.9)'
  const border = selected ? '3px solid #007A7F' : teamBorder
  const html = `<div class="${ring} flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white shadow-md" style="background:${bg};opacity:${op};border:${border}">${initials(node)}</div>`
  return L.divIcon({
    className: 'bg-transparent',
    html,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  })
}

function FitAllButton({ points }: { points: [number, number][] }) {
  const map = useMap()
  const onClick = useCallback(() => {
    if (points.length === 0) {
      map.setView(NIL_CENTER, 13)
      return
    }
    const b = L.latLngBounds(points)
    map.fitBounds(b, { padding: [40, 40], maxZoom: MAX_Z })
  }, [map, points])
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded border border-nilufer-text/20 bg-white px-2 py-1 text-xs font-medium text-nilufer-text shadow hover:bg-nilufer-bg"
    >
      Tümünü Göster
    </button>
  )
}

function MapLayersPanel({
  layers,
  onChange,
  tileLabel,
}: {
  layers: LayerToggles
  onChange: (l: LayerToggles) => void
  tileLabel: string
}) {
  return (
    <div className="w-48 rounded border border-nilufer-text/20 bg-white/95 p-2 text-xs text-nilufer-text shadow">
      <div className="mb-1 font-semibold">Katmanlar</div>
      <label className="flex cursor-pointer items-center gap-2 py-0.5">
        <input
          type="checkbox"
          checked={layers.personnel}
          onChange={(e) => onChange({ ...layers, personnel: e.target.checked })}
        />
        Personel
      </label>
      <label className="flex cursor-pointer items-center gap-2 py-0.5 opacity-60" title="Yakında">
        <input type="checkbox" checked={layers.waypoints} disabled readOnly />
        İşaret noktaları
      </label>
      <label className="flex cursor-pointer items-center gap-2 py-0.5">
        <input
          type="checkbox"
          checked={layers.trace}
          onChange={(e) => onChange({ ...layers, trace: e.target.checked })}
        />
        Hareket izi
      </label>
      <div className="mt-2 border-t border-nilufer-text/10 pt-1 text-[10px] text-nilufer-text/70">
        {tileLabel}
      </div>
    </div>
  )
}

function MapCornerControls({
  layers,
  onLayersChange,
  tileLabel,
  fitPoints,
}: {
  layers: LayerToggles
  onLayersChange: (l: LayerToggles) => void
  tileLabel: string
  fitPoints: [number, number][]
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="leaflet-top leaflet-right pointer-events-auto z-[1000] m-2 flex flex-col items-end gap-2">
      <div className="flex flex-row gap-1">
        <button
          type="button"
          title="Katmanlar"
          onClick={() => setOpen((o) => !o)}
          className={`flex h-8 w-8 items-center justify-center rounded border border-nilufer-text/20 bg-white shadow hover:bg-nilufer-bg ${open ? 'ring-2 ring-nilufer-primary' : ''}`}
        >
          <Layers className="h-4 w-4 text-nilufer-text" />
        </button>
        <FitAllButton points={fitPoints} />
      </div>
      {open && (
        <MapLayersPanel layers={layers} onChange={onLayersChange} tileLabel={tileLabel} />
      )}
    </div>
  )
}

export function MapView({
  nodes,
  selectedNodeId,
  emergencyNodeIds,
  trailByNode,
  flyTo,
  onSelectNode,
  onOpenChat,
}: Props) {
  const [useLocalTiles, setUseLocalTiles] = useState(false)
  const [layerToggles, setLayerToggles] = useState<LayerToggles>({
    personnel: true,
    waypoints: false,
    trace: true,
  })
  const [nowTick, setNowTick] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (import.meta.env.VITE_LOCAL_TILES === 'true') {
      setUseLocalTiles(true)
      return
    }
    let cancelled = false
    const origin = window.location.origin
    const tryLocal = async () => {
      try {
        const r = await fetch(`${origin}/tiles/offline-ready.json`, { method: 'HEAD' })
        if (!cancelled && r.ok) {
          setUseLocalTiles(true)
          return
        }
      } catch {
        /* devam */
      }
      try {
        const r2 = await fetch(`${origin}/tiles/.offline`, { method: 'HEAD' })
        if (!cancelled && r2.ok) setUseLocalTiles(true)
      } catch {
        /* OSM */
      }
    }
    void tryLocal()
    return () => {
      cancelled = true
    }
  }, [])

  const placedNodes = useMemo(
    () => nodes.filter((n) => n.latitude != null && n.longitude != null),
    [nodes],
  )

  const fitPoints = useMemo(
    () => placedNodes.map((n) => [n.latitude!, n.longitude!] as [number, number]),
    [placedNodes],
  )

  const now = Date.now()
  const tileUrl = useLocalTiles
    ? '/tiles/{z}/{x}/{y}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
  const tileLabel = useLocalTiles
    ? '🟢 Çevrimdışı (yerel karo)'
    : '🟡 Çevrimiçi (OpenStreetMap)'

  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden bg-nilufer-surface">
      <MapContainer
        center={NIL_CENTER}
        zoom={13}
        minZoom={MIN_Z}
        maxZoom={MAX_Z}
        maxBounds={MAX_BOUNDS}
        maxBoundsViscosity={1.0}
        className="h-full w-full"
        scrollWheelZoom
      >
        <TileLayer
          attribution={useLocalTiles ? 'Yerel karolar' : '&copy; OpenStreetMap'}
          url={tileUrl}
          subdomains={useLocalTiles ? undefined : ['a', 'b', 'c']}
          minZoom={MIN_Z}
          maxZoom={MAX_Z}
          noWrap
          bounds={MAX_BOUNDS}
        />
        <ScaleControl position="bottomleft" />
        <MapFlyTo target={flyTo} />
        <MapCornerControls
          layers={layerToggles}
          onLayersChange={setLayerToggles}
          tileLabel={tileLabel}
          fitPoints={fitPoints}
        />
        {layerToggles.trace &&
          placedNodes.map((n) => {
            const raw = trailByNode[n.nodeId] ?? []
            const pts = raw
              .filter((p) => now - p.t < ONE_H)
              .map((p) => [p.lat, p.lon] as [number, number])
            if (pts.length < 2) return null
            const tone = roleTone(n.role)
            return (
              <Polyline
                key={`t-${n.nodeId}`}
                positions={pts}
                pathOptions={{
                  color: roleColorHex(tone),
                  weight: 3,
                  opacity: 0.55,
                }}
              />
            )
          })}
        {layerToggles.personnel &&
          placedNodes.map((n) => {
            const eff = isEffectivelyOnline(n, nowTick)
            return (
              <Marker
                key={n.nodeId}
                position={[n.latitude!, n.longitude!]}
                icon={buildDivIcon(
                  n,
                  n.nodeId === selectedNodeId,
                  emergencyNodeIds.has(n.nodeId),
                  eff,
                )}
                eventHandlers={{
                  click: () => onSelectNode(n.nodeId),
                }}
              >
                <Popup>
                  <div className="min-w-[200px] text-nilufer-text">
                    <div className="font-bold">{nodeDisplayLabel(n)}</div>
                    <div className="text-xs text-nilufer-text/60">{n.nodeId}</div>
                    <div className="text-sm">
                      {n.role || 'Görev —'} {n.team ? `· ${n.team}` : ''}
                    </div>
                    <div className="text-sm">
                      🔋 Batarya: {n.batteryLevel != null ? `%${n.batteryLevel}` : '—'}
                    </div>
                    <div className="text-sm">
                      📡 Sinyal: {n.rssi != null ? `${n.rssi} dBm` : '—'}
                    </div>
                    <div className="text-sm">
                      🕐 Son: {formatTimeTR(n.lastHeard)}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <button
                        type="button"
                        className="rounded bg-nilufer-primary px-2 py-1 text-xs text-white"
                        onClick={() => onOpenChat(n.nodeId)}
                      >
                        Mesaj Gönder
                      </button>
                      {n.latitude != null && n.longitude != null && (
                        <a
                          className="rounded border border-nilufer-primary px-2 py-1 text-xs text-nilufer-primary"
                          href={`https://www.google.com/maps?q=${n.latitude},${n.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Yol Tarifi
                        </a>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            )
          })}
      </MapContainer>
    </div>
  )
}
