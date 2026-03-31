import type { MeshNode } from '../types'

export function nodeDisplayLabel(
  n: Pick<MeshNode, 'fullName' | 'longName' | 'shortName' | 'nodeId'>,
): string {
  if (n.fullName?.trim()) return n.fullName.trim()
  if (n.longName?.trim()) return n.longName.trim()
  if (n.shortName?.trim()) return n.shortName.trim()
  return n.nodeId
}

export function displayNameForNodeId(
  nodes: MeshNode[],
  nodeId: string,
  myNodeId?: string | null,
): string {
  const my = myNodeId?.trim() || null
  if (nodeId === 'local' || (my && nodeId === my)) {
    if (my) {
      const self = nodes.find((x) => x.nodeId === my)
      if (self) return nodeDisplayLabel(self)
    }
    return 'Merkez'
  }
  const n = nodes.find((x) => x.nodeId === nodeId)
  return n ? nodeDisplayLabel(n) : nodeId
}
