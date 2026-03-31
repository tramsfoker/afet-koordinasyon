/** Backend `is_emergency_text` ile aynı anahtar kelimeler (ASCII). */
const MARKERS = ['ACİL DURUM', 'SOS', 'YARDIM'] as const

export function isEmergencyTextClient(text: string): boolean {
  const u = text.toUpperCase()
  return MARKERS.some((m) => u.includes(m))
}
