import L from 'leaflet'
import type { LayersControlEvent } from 'leaflet'
import { createPortal } from 'react-dom'
import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import {
  LayerGroup,
  LayersControl,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  ScaleControl,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import type { MeshNode, PositionSample } from '../types'
import { formatTimeTR } from '../utils/dateFormat'
import { nodeDisplayLabel } from '../utils/nodeDisplay'
import { isEffectivelyOnline } from '../utils/nodeOnline'
import { roleColorHex, roleTone } from '../utils/roleStyle'

const NIL_CENTER: [number, number] = [40.22, 28.95]
const ONE_H = 60 * 60 * 1000
/** Harita zoom (OSM 19’a kadar). Çevrimdışı gerçek karo üst sınırı OFFLINE_NATIVE_MAX. */
const MIN_Z = 9
const MAX_Z = 19
const OFFLINE_NATIVE_MAX = 17
/** İndirilen bölge + kenar payı [güneybatı], [kuzeydoğu] — backend/download_tiles.py bbox ile uyumlu */
const MAX_BOUNDS: L.LatLngBoundsExpression = [
  [40.08, 28.72],
  [40.34, 29.18],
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

function FitAllButton({ map, points }: { map: L.Map; points: [number, number][] }) {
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
      className="rounded border-0 border-nilufer-text/20 bg-white px-2 py-1.5 text-xs font-medium text-nilufer-text shadow-sm hover:bg-nilufer-bg"
    >
      Tümünü Göster
    </button>
  )
}

/** Leaflet sağ üst köşesine portal; katman ikonunun altında küçük kontrol */
function FitAllLeafletBar({ points }: { points: [number, number][] }) {
  const map = useMap()
  const corner = map.getContainer().querySelector<HTMLElement>('.leaflet-top.leaflet-right')
  if (!corner) return null
  return createPortal(
    <div className="leaflet-bar leaflet-control">
      <FitAllButton map={map} points={points} />
    </div>,
    corner,
  )
}

function MapLayersStateSync({
  setUseLocalTiles,
  setLayerToggles,
}: {
  setUseLocalTiles: (v: boolean) => void
  setLayerToggles: Dispatch<SetStateAction<LayerToggles>>
}) {
  useMapEvents({
    baselayerchange: (e: LayersControlEvent) => {
      if (e.name === 'Yerel karolar') setUseLocalTiles(true)
      else if (e.name === 'OpenStreetMap') setUseLocalTiles(false)
    },
    overlayadd: (e: LayersControlEvent) => {
      if (e.name === 'Personel') setLayerToggles((p) => ({ ...p, personnel: true }))
      if (e.name === 'Hareket izi') setLayerToggles((p) => ({ ...p, trace: true }))
    },
    overlayremove: (e: LayersControlEvent) => {
      if (e.name === 'Personel') setLayerToggles((p) => ({ ...p, personnel: false }))
      if (e.name === 'Hareket izi') setLayerToggles((p) => ({ ...p, trace: false }))
    },
  })
  return null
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

  const osmUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
  const localUrl = '/tiles/{z}/{x}/{y}.png'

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
        <MapFlyTo target={flyTo} />
        <MapLayersStateSync
          setUseLocalTiles={setUseLocalTiles}
          setLayerToggles={setLayerToggles}
        />
        <LayersControl position="topright" collapsed>
          <LayersControl.BaseLayer checked={!useLocalTiles} name="OpenStreetMap">
            <TileLayer
              attribution="&copy; OpenStreetMap"
              url={osmUrl}
              subdomains={['a', 'b', 'c']}
              minZoom={MIN_Z}
              maxZoom={MAX_Z}
              noWrap
              bounds={MAX_BOUNDS}
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer checked={useLocalTiles} name="Yerel karolar">
            <TileLayer
              attribution="Yerel karolar"
              url={localUrl}
              minZoom={MIN_Z}
              maxZoom={MAX_Z}
              maxNativeZoom={OFFLINE_NATIVE_MAX}
              noWrap
              bounds={MAX_BOUNDS}
            />
          </LayersControl.BaseLayer>
          <LayersControl.Overlay checked={layerToggles.personnel} name="Personel">
            <LayerGroup>
              {placedNodes.map((n) => {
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
            </LayerGroup>
          </LayersControl.Overlay>
          <LayersControl.Overlay checked={layerToggles.trace} name="Hareket izi">
            <LayerGroup>
              {placedNodes.map((n) => {
                const tNow = Date.now()
                const raw = trailByNode[n.nodeId] ?? []
                const pts = raw
                  .filter((p) => tNow - p.t < ONE_H)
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
            </LayerGroup>
          </LayersControl.Overlay>
          <LayersControl.Overlay checked={false} name="İşaret noktaları (yakında)">
            <LayerGroup />
          </LayersControl.Overlay>
        </LayersControl>
        <FitAllLeafletBar points={fitPoints} />
        <ScaleControl position="bottomleft" />
      </MapContainer>
    </div>
  )
}
