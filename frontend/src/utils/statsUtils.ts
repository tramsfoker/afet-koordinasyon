import type { ChatMessage, MessageVolumeBucket, MeshNode } from '../types'
import { nodeDisplayLabel } from './nodeDisplay'

const HOUR_MS = 60 * 60 * 1000
const BUCKET_MS = 5 * 60 * 1000

/** Son 1 saat için 12 adet 5 dakikalık mesaj sayısı */
export function buildMessageVolumeBuckets(messages: ChatMessage[]): MessageVolumeBucket[] {
  const now = Date.now()
  const start = now - HOUR_MS
  const buckets: MessageVolumeBucket[] = Array.from({ length: 12 }, (_, i) => ({
    label: `${String(i * 5).padStart(2, '0')}–${String((i + 1) * 5).padStart(2, '0')} dk`,
    count: 0,
  }))
  for (const m of messages) {
    const t = new Date(m.timestamp).getTime()
    if (Number.isNaN(t) || t < start || t > now) continue
    const idx = Math.min(11, Math.floor((t - start) / BUCKET_MS))
    buckets[idx].count += 1
  }
  return buckets
}

export function messagesInLastHours(messages: ChatMessage[], hours: number): ChatMessage[] {
  const cutoff = Date.now() - hours * HOUR_MS
  return messages.filter((m) => {
    const t = new Date(m.timestamp).getTime()
    return !Number.isNaN(t) && t >= cutoff
  })
}

function csvCell(v: string | number | boolean): string {
  const s = String(v).replace(/"/g, '""')
  return `"${s}"`
}

/** Sütunlar: Zaman, Gönderen, Alıcı, Kanal, Mesaj, Acil, Konum, Durum */
export function buildMessagesCsv(
  rows: ChatMessage[],
  nodeById: Map<string, MeshNode>,
): string {
  const header = ['Zaman', 'Gönderen', 'Alıcı', 'Kanal', 'Mesaj', 'Acil', 'Konum', 'Durum']
    .map(csvCell)
    .join(';')
  const lines = rows.map((m) => {
    const fromN = nodeById.get(m.fromNode)
    const toN = m.toNode ? nodeById.get(m.toNode) : undefined
    const loc =
      fromN?.latitude != null && fromN?.longitude != null
        ? `${fromN.latitude.toFixed(5)},${fromN.longitude.toFixed(5)}`
        : ''
    const fromLabel =
      m.fromNode === 'local'
        ? 'Merkez'
        : fromN
          ? nodeDisplayLabel(fromN)
          : m.fromNode
    const toLabel =
      m.toNode == null
        ? 'Yayın'
        : toN
          ? nodeDisplayLabel(toN)
          : m.toNode
    const st =
      m.direction === 'out'
        ? m.deliveryStatus === 'sending'
          ? 'Gönderiliyor'
          : m.deliveryStatus === 'failed'
            ? 'Hata'
            : 'Gönderildi'
        : 'Alındı'
    return [
      csvCell(m.timestamp.replace('T', ' ').slice(0, 19)),
      csvCell(fromLabel),
      csvCell(toLabel),
      csvCell(m.channel),
      csvCell(m.text),
      csvCell(m.isEmergency ? 'Evet' : 'Hayır'),
      csvCell(loc),
      csvCell(st),
    ].join(';')
  })
  return `\uFEFF${header}\n${lines.join('\n')}`
}
