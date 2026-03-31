import type { ChatMessage, MeshNode } from '../types'

/** Meshtastic !hex veya 'local'; karşılaştırma için küçük harf + ! öneki */
export function normalizeMeshNodeId(id: string): string {
  const s = id.trim().toLowerCase()
  if (!s || s === 'local') return s || ''
  return s.startsWith('!') ? s : `!${s}`
}

export function meshNodeIdsEqual(a: string, b: string): boolean {
  return normalizeMeshNodeId(a) === normalizeMeshNodeId(b)
}

export function mapApiNode(r: Record<string, unknown>): MeshNode {
  return {
    nodeId: String(r.node_id ?? ''),
    longName: String(r.long_name ?? ''),
    shortName: String(r.short_name ?? ''),
    fullName: r.full_name != null ? String(r.full_name) : null,
    role: r.role != null ? String(r.role) : null,
    team: r.team != null ? String(r.team) : null,
    latitude: typeof r.latitude === 'number' ? r.latitude : null,
    longitude: typeof r.longitude === 'number' ? r.longitude : null,
    altitude: typeof r.altitude === 'number' ? r.altitude : null,
    batteryLevel: typeof r.battery_level === 'number' ? r.battery_level : null,
    snr: typeof r.snr === 'number' ? r.snr : null,
    rssi: typeof r.rssi === 'number' ? r.rssi : null,
    lastHeard: r.last_heard != null ? String(r.last_heard) : null,
    hopsAway: typeof r.hops_away === 'number' ? r.hops_away : null,
    isOnline: Boolean(r.is_online),
    isTeam: Boolean(r.is_team),
    firmwareVersion: r.firmware_version != null ? String(r.firmware_version) : null,
  }
}

function parseDeliveryStatus(v: unknown): ChatMessage['deliveryStatus'] {
  if (v === 'sending' || v === 'sent' || v === 'failed') return v
  return 'sent'
}

export function mapApiMessage(
  r: Record<string, unknown>,
  myNodeId?: string | null,
): ChatMessage {
  const from = String(r.from_node ?? '')
  const my = myNodeId?.trim() || ''
  const mine =
    normalizeMeshNodeId(from) === 'local' ||
    (!!my && meshNodeIdsEqual(from, my))
  const st = r.status != null ? parseDeliveryStatus(r.status) : 'sent'
  return {
    id: Number(r.id ?? 0),
    fromNode: from,
    toNode: r.to_node != null ? String(r.to_node) : null,
    channel: Number(r.channel ?? 0),
    text: String(r.text ?? ''),
    timestamp: String(r.timestamp ?? ''),
    isEmergency: Boolean(r.is_emergency),
    deliveryStatus: mine ? st : 'sent',
    direction: mine ? 'out' : 'in',
    radioError: r.radio_error != null ? String(r.radio_error) : null,
  }
}
