/** last_heard bu süreden eskiyse çevrimdışı sayılır */
export const STALE_LAST_HEARD_MS = 5 * 60 * 1000

export function isEffectivelyOnline(
  n: { isOnline: boolean; lastHeard: string | null },
  now = Date.now(),
): boolean {
  if (n.lastHeard) {
    const t = new Date(n.lastHeard).getTime()
    if (!Number.isNaN(t) && now - t >= STALE_LAST_HEARD_MS) return false
  }
  return Boolean(n.isOnline)
}
