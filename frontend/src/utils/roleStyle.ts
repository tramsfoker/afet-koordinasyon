export type RoleTone =
  | 'rescue'
  | 'logistics'
  | 'health'
  | 'coord'
  | 'civil'
  | 'default'

export function roleTone(role: string | null | undefined): RoleTone {
  const r = (role ?? '').toLowerCase()
  if (r.includes('arama') || r.includes('kurtarma')) return 'rescue'
  if (r.includes('lojistik')) return 'logistics'
  if (r.includes('sağlık') || r.includes('saglik')) return 'health'
  if (r.includes('koordinat')) return 'coord'
  if (r.includes('sivil')) return 'civil'
  return 'default'
}

export function roleColorHex(tone: RoleTone): string {
  switch (tone) {
    case 'rescue':
      return '#D32F2F'
    case 'logistics':
      return '#FF9800'
    case 'health':
      return '#388E3C'
    case 'coord':
      return '#1976D2'
    case 'civil':
      return '#7B1FA2'
    default:
      return '#00979D'
  }
}
