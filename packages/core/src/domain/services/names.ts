interface NamedNode {
  id: string;
  name: string;
}

/** Operator-facing name of a node. An id that is not on the graph is shown as itself. */
export function nodeName(nodes: readonly NamedNode[], id: string): string {
  return nodes.find((node) => node.id === id)?.name ?? id;
}

/** Like `nodeName`, but a missing id (no handoff, no stop) uses `empty` instead. */
export function nodeNameOr(nodes: readonly NamedNode[], id: string | null, empty: string): string {
  return id == null ? empty : nodeName(nodes, id);
}
