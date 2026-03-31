export interface MeshNode {
  nodeId: string
  longName: string
  shortName: string
  fullName: string | null
  role: string | null
  team: string | null
  latitude: number | null
  longitude: number | null
  altitude: number | null
  batteryLevel: number | null
  snr: number | null
  rssi: number | null
  lastHeard: string | null
  hopsAway: number | null
  isOnline: boolean
  /** Koordinasyon merkezi: sahadaki cihaz bizim ekibimizden mi */
  isTeam: boolean
  firmwareVersion?: string | null
  hasEmergency?: boolean
  /** Acil bildirimi zamanı (epoch ms) */
  emergencyAt?: number
}

export type MessageDeliveryStatus = 'sending' | 'sent' | 'failed'

export interface ChatMessage {
  id: number
  fromNode: string
  toNode: string | null
  channel: number
  text: string
  timestamp: string
  isEmergency: boolean
  /** Yerel gönderim durumu; gelen mesajlarda genelde sent */
  deliveryStatus: MessageDeliveryStatus | null
  direction: 'in' | 'out'
  radioError?: string | null
}

export type WebSocketMessageType =
  | 'node_update'
  | 'message_received'
  | 'message_sent'
  | 'position_update'
  | 'emergency'
  | 'connection_status'
  | 'error'

export interface WebSocketMessage {
  type: WebSocketMessageType
  data: Record<string, unknown>
}

export interface PositionSample {
  lat: number
  lon: number
  t: number
}

export interface EmergencyItem {
  id: string
  nodeId: string
  text: string
  at: number
}

export type ActivityLogCategory = 'connection' | 'message' | 'emergency' | 'position'

export type ActivityLogFilter = 'all' | ActivityLogCategory

export interface ActivityLogEntry {
  id: string
  at: number
  category: ActivityLogCategory
  text: string
}

export interface DashboardStats {
  totalDevices: number
  onlineDevices: number
  messagesLastHour: number
  emergenciesLastHour: number
  avgBattery: number | null
  avgSnr: number | null
  /** dBm ortalaması (varsa SNR yerine gösterim için) */
  avgRssi: number | null
}

export interface MessageVolumeBucket {
  label: string
  count: number
}

export interface OnlineCountSample {
  label: string
  online: number
}
