import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAlarm } from '../hooks/useAlarm'
import { useWebSocket } from '../hooks/useWebSocket'
import { ActivityLogPanel } from '../components/ActivityLogPanel'
import { BroadcastModal } from '../components/BroadcastModal'
import { ChatPanel } from '../components/ChatPanel'
import { EmergencyBanner } from '../components/EmergencyBanner'
import { MapView, type MapFlyTarget } from '../components/MapView'
import { Sidebar, type NodeFilter, type TeamFilter } from '../components/Sidebar'
import { StatusBar } from '../components/StatusBar'
import type {
  ActivityLogCategory,
  ActivityLogEntry,
  ChatMessage,
  DashboardStats,
  EmergencyItem,
  MeshNode,
  OnlineCountSample,
  PositionSample,
  WebSocketMessage,
} from '../types'
import {
  mapApiMessage,
  mapApiNode,
  meshNodeIdsEqual,
  normalizeMeshNodeId,
} from '../utils/apiMap'
import { formatDateTimeTR } from '../utils/dateFormat'
import { isEmergencyTextClient } from '../utils/emergencyText'
import { displayNameForNodeId } from '../utils/nodeDisplay'
import { isEffectivelyOnline } from '../utils/nodeOnline'
import { buildMessageVolumeBuckets } from '../utils/statsUtils'

function defaultNode(nodeId: string): MeshNode {
  return {
    nodeId,
    longName: nodeId,
    shortName: '',
    fullName: null,
    role: null,
    team: null,
    latitude: null,
    longitude: null,
    altitude: null,
    batteryLevel: null,
    snr: null,
    rssi: null,
    lastHeard: null,
    hopsAway: null,
    isOnline: true,
    isTeam: false,
  }
}

function mergeNode(prev: MeshNode, patch: Partial<MeshNode>): MeshNode {
  return { ...prev, ...patch, nodeId: prev.nodeId }
}

function wsMsgToChat(data: Record<string, unknown>, myNodeId: string | null): ChatMessage {
  const from = String(data.from_node ?? data.fromNode ?? '').trim()
  const my = myNodeId?.trim() || ''
  const isMine =
    normalizeMeshNodeId(from) === 'local' ||
    (!!my && meshNodeIdsEqual(from, my))
  const rawSt = data.status != null ? String(data.status) : 'sent'
  const delivery: ChatMessage['deliveryStatus'] =
    rawSt === 'sending' || rawSt === 'sent' || rawSt === 'failed' ? rawSt : 'sent'
  return {
    id: Number(data.id ?? Date.now()),
    fromNode: from,
    toNode: data.to_node != null ? String(data.to_node) : null,
    channel: Number(data.channel ?? 0),
    text: String(data.text ?? ''),
    timestamp:
      typeof data.timestamp === 'string'
        ? data.timestamp
        : new Date().toISOString(),
    isEmergency: Boolean(data.is_emergency ?? data.isEmergency),
    deliveryStatus: isMine ? delivery : 'sent',
    direction: isMine ? 'out' : 'in',
    radioError: data.radio_error != null ? String(data.radio_error) : null,
  }
}

function mergeChatList(prev: ChatMessage[], cm: ChatMessage): ChatMessage[] {
  const idx = prev.findIndex((x) => x.id === cm.id && cm.id > 0)
  if (idx >= 0) {
    const next = [...prev]
    next[idx] = { ...next[idx], ...cm }
    return next
  }
  if (prev.some((x) => x.id === cm.id && cm.id === 0)) return prev
  return [...prev, cm].slice(-500)
}

/** Sunucudan gelen gerçek id, optimistik (negatif id) satırıyla eşleşirse yer değiştirir */
function mergeChatWithSent(prev: ChatMessage[], cm: ChatMessage): ChatMessage[] {
  if (cm.direction === 'out' && cm.id > 0) {
    const ti = prev.findIndex(
      (x) =>
        x.id < 0 &&
        x.direction === 'out' &&
        x.deliveryStatus === 'sending' &&
        x.text === cm.text &&
        x.toNode === cm.toNode &&
        x.channel === cm.channel,
    )
    if (ti >= 0) {
      const next = [...prev]
      next[ti] = cm
      return next
    }
  }
  return mergeChatList(prev, cm)
}

function patchFromWsNode(data: Record<string, unknown>): Partial<MeshNode> & { nodeId: string } {
  const nodeId = String(data.node_id ?? data.nodeId ?? '')
  const p: Partial<MeshNode> & { nodeId: string } = { nodeId }
  if (data.long_name != null) p.longName = String(data.long_name)
  if (data.short_name != null) p.shortName = String(data.short_name)
  if (data.full_name != null) p.fullName = String(data.full_name)
  if (data.role != null) p.role = String(data.role)
  if (data.team != null) p.team = String(data.team)
  if (typeof data.latitude === 'number') p.latitude = data.latitude
  if (typeof data.longitude === 'number') p.longitude = data.longitude
  if (typeof data.altitude === 'number') p.altitude = data.altitude
  if (typeof data.battery_level === 'number') p.batteryLevel = data.battery_level
  if (typeof data.batteryLevel === 'number') p.batteryLevel = data.batteryLevel
  if (typeof data.snr === 'number') p.snr = data.snr
  if (typeof data.rssi === 'number') p.rssi = data.rssi
  if (data.last_heard != null) p.lastHeard = String(data.last_heard)
  if (typeof data.hops_away === 'number') p.hopsAway = data.hops_away
  if (typeof data.is_online === 'boolean') p.isOnline = data.is_online
  if (typeof data.is_team === 'boolean') p.isTeam = data.is_team
  if (data.firmware_version != null) p.firmwareVersion = String(data.firmware_version)
  return p
}

export default function Dashboard() {
  const [nodes, setNodes] = useState<MeshNode[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<NodeFilter>('all')
  const [teamFilter, setTeamFilter] = useState<TeamFilter>('all')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [chatTarget, setChatTarget] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [chatError, setChatError] = useState<string | null>(null)
  const [myNodeId, setMyNodeId] = useState<string | null>(null)
  const myNodeIdRef = useRef<string | null>(null)
  const [trailByNode, setTrailByNode] = useState<Record<string, PositionSample[]>>({})
  const [emergencies, setEmergencies] = useState<EmergencyItem[]>([])
  const [flyTo, setFlyTo] = useState<MapFlyTarget | null>(null)
  const flyToken = useRef(0)

  const [meshConnected, setMeshConnected] = useState(false)
  const [meshDevice, setMeshDevice] = useState<string | null>(null)
  const [lastUpdate, setLastUpdate] = useState<string | null>(null)
  const [clock, setClock] = useState(() => formatDateTimeTR(new Date().toISOString()))

  const [broadcastOpen, setBroadcastOpen] = useState(false)
  const [broadcastDraft, setBroadcastDraft] = useState('')
  const [broadcastError, setBroadcastError] = useState<string | null>(null)

  const playAlarm = useAlarm()
  const seenEmergencies = useRef<Set<string>>(new Set())
  const nodesRef = useRef(nodes)
  nodesRef.current = nodes
  const onlineByNodeRef = useRef<Map<string, boolean>>(new Map())
  const logSeqRef = useRef(0)
  const connectLogReadyRef = useRef(false)
  const nodesSeededRef = useRef(false)

  const [activityLog, setActivityLog] = useState<ActivityLogEntry[]>([])
  const [onlineHistory, setOnlineHistory] = useState<OnlineCountSample[]>([])
  const [rightTab, setRightTab] = useState<'chat' | 'log'>('chat')

  const pushActivityLog = useCallback((category: ActivityLogCategory, text: string) => {
    const id = `log-${++logSeqRef.current}-${Date.now()}`
    setActivityLog((prev) => [...prev, { id, at: Date.now(), category, text }].slice(-300))
  }, [])

  const upsertNode = useCallback((patch: Partial<MeshNode> & { nodeId: string }) => {
    setNodes((prev) => {
      const i = prev.findIndex((n) => n.nodeId === patch.nodeId)
      if (i === -1) {
        return [...prev, mergeNode(defaultNode(patch.nodeId), patch)]
      }
      const next = [...prev]
      next[i] = mergeNode(next[i], patch)
      return next
    })
    setLastUpdate(new Date().toISOString())
  }, [])

  const patchNodeFromServer = useCallback((raw: Record<string, unknown>) => {
    const mapped = mapApiNode(raw)
    setNodes((prev) => {
      const i = prev.findIndex((n) => n.nodeId === mapped.nodeId)
      if (i === -1) return [...prev, mapped]
      const next = [...prev]
      next[i] = { ...next[i], ...mapped }
      return next
    })
  }, [])

  const onNodeRename = useCallback(
    async (nodeId: string, name: string) => {
      const enc = encodeURIComponent(nodeId)
      const r = await fetch(`/api/nodes/${enc}/name`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!r.ok) throw new Error('İsim kaydedilemedi.')
      patchNodeFromServer((await r.json()) as Record<string, unknown>)
    },
    [patchNodeFromServer],
  )

  const onNodeTeamChange = useCallback(
    async (nodeId: string, isTeam: boolean) => {
      const enc = encodeURIComponent(nodeId)
      const r = await fetch(`/api/nodes/${enc}/team`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_team: isTeam }),
      })
      if (!r.ok) throw new Error('Kayıt başarısız.')
      const raw = (await r.json()) as Record<string, unknown>
      patchNodeFromServer(raw)
      return Boolean(raw.is_team)
    },
    [patchNodeFromServer],
  )

  const onWsMessage = useCallback(
    (msg: WebSocketMessage) => {
      const resolveName = (id: string) =>
        displayNameForNodeId(nodesRef.current, id, myNodeIdRef.current)
      const d = msg.data as Record<string, unknown>
      switch (msg.type) {
        case 'connection_status': {
          const ok = Boolean(d.connected)
          setMeshConnected(ok)
          setMeshDevice(d.device != null ? String(d.device) : null)
          const mid = d.my_node_id != null ? String(d.my_node_id) : null
          myNodeIdRef.current = ok ? mid : null
          setMyNodeId(ok ? mid : null)
          pushActivityLog(
            'connection',
            ok
              ? `RF bağlantısı kuruldu${d.device != null ? ` (${String(d.device)})` : ''}.`
              : 'RF bağlantısı koptu.',
          )
          break
        }
        case 'node_update': {
          const p = patchFromWsNode(d)
          if (!p.nodeId) break
          const isOnline =
            typeof d.is_online === 'boolean' ? d.is_online : p.isOnline !== false
          const was = onlineByNodeRef.current.get(p.nodeId)
          if (was === true && !isOnline) {
            pushActivityLog('connection', `${resolveName(p.nodeId)} çevrimdışı oldu`)
          } else if (isOnline && was !== true) {
            if (was === false) {
              pushActivityLog('connection', `${resolveName(p.nodeId)} yeniden çevrimiçi`)
            } else if (
              was === undefined &&
              connectLogReadyRef.current &&
              nodesSeededRef.current
            ) {
              pushActivityLog('connection', `${resolveName(p.nodeId)} bağlandı`)
            }
          }
          onlineByNodeRef.current.set(p.nodeId, isOnline)
          upsertNode(p)
          break
        }
        case 'position_update': {
          const nodeId = String(d.node_id ?? '')
          if (!nodeId) break
          const lat = typeof d.latitude === 'number' ? d.latitude : null
          const lon = typeof d.longitude === 'number' ? d.longitude : null
          const t = Date.now()
          if (lat != null && lon != null) {
            pushActivityLog('position', `Konum güncellendi: ${resolveName(nodeId)}`)
            setTrailByNode((tr) => {
              const cur = tr[nodeId] ?? []
              return {
                ...tr,
                [nodeId]: [...cur, { lat, lon, t }].slice(-200),
              }
            })
            upsertNode({
              nodeId,
              latitude: lat,
              longitude: lon,
              altitude:
                typeof d.altitude === 'number' ? d.altitude : undefined,
              lastHeard: new Date().toISOString(),
            })
          }
          break
        }
        case 'error': {
          const em = d.message != null ? String(d.message) : 'WebSocket hatası'
          setChatError(em)
          pushActivityLog('connection', `Bağlantı/istemci: ${em}`)
          console.warn('[WS FE] Sunucu hatası:', d)
          break
        }
        case 'message_sent': {
          const cm = wsMsgToChat(d, myNodeIdRef.current)
          if (
            cm.direction === 'out' &&
            d.radio_error != null &&
            String(d.radio_error).trim()
          ) {
            setChatError(String(d.radio_error))
          } else if (cm.direction === 'out' && cm.deliveryStatus === 'sent') {
            setChatError(null)
          }
          setMessages((m) => mergeChatWithSent(m, cm))
          break
        }
        case 'message_received':
        case 'emergency': {
          const cm = wsMsgToChat(d, myNodeIdRef.current)
          const chLabel = cm.channel === 0 ? 'GENEL' : `Kanal ${cm.channel}`
          if (msg.type === 'emergency' || cm.isEmergency) {
            pushActivityLog('emergency', `🚨 SOS alındı: ${resolveName(cm.fromNode)}`)
          } else {
            pushActivityLog(
              'message',
              `Yeni mesaj: ${chLabel} kanalında (${resolveName(cm.fromNode)})`,
            )
          }
          setMessages((m) => mergeChatWithSent(m, cm))
          if (
            (msg.type === 'emergency' || cm.isEmergency) &&
            cm.direction !== 'out'
          ) {
            const nodeId = cm.fromNode || 'unknown'
            const ek = `${cm.id}-${cm.timestamp}`
            if (!seenEmergencies.current.has(ek)) {
              seenEmergencies.current.add(ek)
              playAlarm()
              const at = Date.now()
              setEmergencies((e) => [
                ...e,
                { id: `${ek}-${at}`, nodeId, text: cm.text, at },
              ])
              upsertNode({
                nodeId,
                hasEmergency: true,
                emergencyAt: at,
              })
            }
          }
          break
        }
        default:
          break
      }
    },
    [playAlarm, pushActivityLog, upsertNode],
  )

  const { wsConnected, sendJson } = useWebSocket({ onMessage: onWsMessage })

  const pushOptimisticOutbound = useCallback(
    (text: string, to: string | null, channel: number) => {
      const from = myNodeIdRef.current || 'local'
      const tempId = -Date.now()
      const cm: ChatMessage = {
        id: tempId,
        fromNode: from,
        toNode: to,
        channel,
        text,
        timestamp: new Date().toISOString(),
        isEmergency: isEmergencyTextClient(text),
        deliveryStatus: 'sending',
        direction: 'out',
        radioError: null,
      }
      setMessages((m) => [...m, cm].slice(-500))
    },
    [],
  )

  const retryMessage = useCallback(
    (m: ChatMessage) => {
      if (m.direction !== 'out') return
      setChatError(null)
      setMessages((prev) => prev.filter((x) => x.id !== m.id))
      pushOptimisticOutbound(m.text, m.toNode, m.channel)
      sendJson({
        type: 'send_message',
        data: { text: m.text, to: m.toNode, channel: m.channel },
      })
    },
    [sendJson, pushOptimisticOutbound],
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatDateTimeTR(new Date().toISOString()))
    }, 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch('/api/nodes').then((r) => r.json()),
      fetch('/api/messages').then((r) => r.json()),
      fetch('/api/status').then((r) => r.json()),
    ])
      .then(([nraw, mraw, st]) => {
        if (cancelled) return
        const mid =
          st && typeof st === 'object' && (st as { my_node_id?: unknown }).my_node_id != null
            ? String((st as { my_node_id: unknown }).my_node_id)
            : null
        myNodeIdRef.current = mid
        setMyNodeId(mid)
        setNodes((nraw as Record<string, unknown>[]).map(mapApiNode))
        const loaded = (mraw as Record<string, unknown>[]).map((row) =>
          mapApiMessage(row, mid),
        )
        loaded.sort(
          (a, b) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
        )
        setMessages(loaded)
        setLastUpdate(new Date().toISOString())
      })
      .catch(() => {
        if (!cancelled) setChatError('Sunucuya bağlanılamadı (REST).')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      fetch('/api/status')
        .then((r) => r.json())
        .then(
          (s: {
            connected?: boolean
            device?: string | null
            my_node_id?: string | null
          }) => {
            setMeshConnected(Boolean(s.connected))
            setMeshDevice(s.device ?? null)
            const mid = s.my_node_id != null ? String(s.my_node_id) : null
            myNodeIdRef.current = mid
            setMyNodeId(mid)
          },
        )
        .catch(() => {})
    }, 10000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    for (const n of nodes) {
      if (!onlineByNodeRef.current.has(n.nodeId)) {
        onlineByNodeRef.current.set(n.nodeId, n.isOnline)
      }
    }
    if (nodes.length > 0) nodesSeededRef.current = true
  }, [nodes])

  useEffect(() => {
    const t = window.setTimeout(() => {
      connectLogReadyRef.current = true
    }, 5000)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    const tick = () => {
      const d = new Date()
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      const t = Date.now()
      const on = nodesRef.current.filter((n) => isEffectivelyOnline(n, t)).length
      setOnlineHistory((h) => [...h.slice(-59), { label, online: on }])
    }
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [])

  const onlineCount = useMemo(
    () => nodes.filter((n) => isEffectivelyOnline(n, nowMs)).length,
    [nodes, nowMs],
  )

  const sortedMessages = useMemo(
    () =>
      [...messages].sort(
        (a, b) =>
          new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      ),
    [messages],
  )

  const emergencyIds = useMemo(
    () => new Set(nodes.filter((n) => n.hasEmergency).map((n) => n.nodeId)),
    [nodes],
  )

  const statsBundle: DashboardStats = useMemo(() => {
    const hourAgo = Date.now() - 3600000
    const msgsInHour = messages.filter((m) => {
      const t = new Date(m.timestamp).getTime()
      return !Number.isNaN(t) && t >= hourAgo
    })
    const withBatt = nodes.filter((n) => n.batteryLevel != null && n.batteryLevel >= 0)
    const avgBattery =
      withBatt.length > 0
        ? withBatt.reduce((s, n) => s + (n.batteryLevel ?? 0), 0) / withBatt.length
        : null
    const withSnr = nodes.filter((n) => n.snr != null)
    const withRssi = nodes.filter((n) => n.rssi != null)
    const avgSnr =
      withSnr.length > 0 ? withSnr.reduce((s, n) => s + (n.snr ?? 0), 0) / withSnr.length : null
    const avgRssi =
      withRssi.length > 0
        ? withRssi.reduce((s, n) => s + (n.rssi ?? 0), 0) / withRssi.length
        : null
    return {
      totalDevices: nodes.length,
      onlineDevices: onlineCount,
      messagesLastHour: msgsInHour.length,
      emergenciesLastHour: msgsInHour.filter((m) => m.isEmergency).length,
      avgBattery,
      avgSnr,
      avgRssi,
    }
  }, [nodes, messages, onlineCount])

  const messageBuckets = useMemo(() => buildMessageVolumeBuckets(messages), [messages])

  const centerLat = 40.22
  const centerLon = 28.95

  const focusMap = useCallback((lat: number, lon: number) => {
    flyToken.current += 1
    setFlyTo({ lat, lon, token: flyToken.current })
  }, [])

  const sendChat = useCallback(() => {
    const text = draft.trim()
    if (!text) return
    setChatError(null)
    pushOptimisticOutbound(text, chatTarget, 0)
    sendJson({
      type: 'send_message',
      data: { text, to: chatTarget, channel: 0 },
    })
    setDraft('')
  }, [chatTarget, draft, sendJson, pushOptimisticOutbound])

  const sendBroadcast = useCallback(() => {
    const text = broadcastDraft.trim()
    if (!text) {
      setBroadcastError('Mesaj boş olamaz.')
      return
    }
    setBroadcastError(null)
    pushOptimisticOutbound(text, null, 0)
    sendJson({
      type: 'send_message',
      data: { text, to: null, channel: 0 },
    })
    setBroadcastOpen(false)
    setBroadcastDraft('')
  }, [broadcastDraft, sendJson, pushOptimisticOutbound])

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-nilufer-bg text-nilufer-text">
      <StatusBar
        wsConnected={wsConnected}
        meshConnected={meshConnected}
        deviceLabel={meshDevice}
        onlineCount={onlineCount}
        totalCount={nodes.length}
        lastUpdate={lastUpdate}
        clock={clock}
        onBroadcastClick={() => setBroadcastOpen(true)}
        stats={statsBundle}
        messageBuckets={messageBuckets}
        onlineHistory={onlineHistory}
      />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          nodes={nodes}
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id)
            if (!id) return
            const n = nodes.find((x) => x.nodeId === id)
            if (n?.latitude != null && n?.longitude != null) {
              focusMap(n.latitude, n.longitude)
            }
          }}
          filter={filter}
          onFilterChange={setFilter}
          teamFilter={teamFilter}
          onTeamFilterChange={setTeamFilter}
          nowMs={nowMs}
          messages={messages}
          centerLat={centerLat}
          centerLon={centerLon}
          onShowOnMap={(node) => {
            if (node.latitude != null && node.longitude != null) {
              focusMap(node.latitude, node.longitude)
            }
          }}
          onSendMessage={(nodeId) => {
            setChatTarget(nodeId)
            setSelectedId(null)
          }}
          onRequestLocation={(nodeId) => {
            const text = 'Lütfen güncel konumunuzu paylaşın.'
            pushOptimisticOutbound(text, nodeId, 0)
            sendJson({
              type: 'send_message',
              data: {
                text,
                to: nodeId,
                channel: 0,
              },
            })
          }}
          onSendTemplate={(nodeId, tpl) => {
            setChatTarget(nodeId)
            pushOptimisticOutbound(tpl, nodeId, 0)
            sendJson({
              type: 'send_message',
              data: { text: tpl, to: nodeId, channel: 0 },
            })
          }}
          myNodeId={myNodeId}
          onNodeRename={onNodeRename}
          onNodeTeamChange={onNodeTeamChange}
        />
        <main className="relative min-h-0 min-w-0 flex-1">
          <MapView
            nodes={nodes}
            selectedNodeId={selectedId}
            emergencyNodeIds={emergencyIds}
            trailByNode={trailByNode}
            flyTo={flyTo}
            onSelectNode={(id) => {
              setSelectedId(id)
              const n = nodes.find((x) => x.nodeId === id)
              if (n?.latitude != null && n?.longitude != null) {
                focusMap(n.latitude, n.longitude)
              }
            }}
            onOpenChat={(nodeId) => {
              setChatTarget(nodeId)
            }}
          />
        </main>
        <div className="flex w-[380px] shrink-0 flex-col overflow-hidden border-l border-nilufer-text/10 bg-nilufer-surface">
          <div className="flex shrink-0 border-b border-nilufer-text/15 bg-nilufer-bg">
            <button
              type="button"
              onClick={() => setRightTab('chat')}
              className={`flex-1 px-2 py-2 text-xs font-medium transition-colors ${
                rightTab === 'chat'
                  ? 'border-b-2 border-nilufer-primary bg-nilufer-surface text-nilufer-primary'
                  : 'text-nilufer-text/70 hover:bg-nilufer-surface/80'
              }`}
            >
              Mesajlar
            </button>
            <button
              type="button"
              onClick={() => setRightTab('log')}
              className={`flex-1 px-2 py-2 text-xs font-medium transition-colors ${
                rightTab === 'log'
                  ? 'border-b-2 border-nilufer-primary bg-nilufer-surface text-nilufer-primary'
                  : 'text-nilufer-text/70 hover:bg-nilufer-surface/80'
              }`}
            >
              Olay günlüğü
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {rightTab === 'chat' ? (
              <ChatPanel
                embedded
                nodes={nodes}
                myNodeId={myNodeId}
                messages={sortedMessages}
                targetNodeId={chatTarget}
                onTargetChange={setChatTarget}
                draft={draft}
                onDraftChange={setDraft}
                onSend={sendChat}
                onRetry={retryMessage}
                disabled={!wsConnected}
                error={chatError}
              />
            ) : (
              <ActivityLogPanel
                entries={activityLog}
                messages={sortedMessages}
                nodes={nodes}
              />
            )}
          </div>
        </div>
      </div>
      <EmergencyBanner
        nodes={nodes}
        items={emergencies}
        onDismiss={(id) =>
          setEmergencies((e) => e.filter((x) => x.id !== id))
        }
        onFocusMap={(lat, lon) => focusMap(lat, lon)}
        onReply={(nodeId) => {
          setChatTarget(nodeId)
        }}
      />
      <BroadcastModal
        open={broadcastOpen}
        draft={broadcastDraft}
        onDraftChange={setBroadcastDraft}
        onClose={() => setBroadcastOpen(false)}
        onSend={sendBroadcast}
        error={broadcastError}
      />
    </div>
  )
}
