/**
 * Moving a set of hierarchy nodes through the tree: their parents, children or siblings, and the
 * objects under them. Shared by the selection plugin and the model tree panel. No DOM. Results
 * have no duplicates and keep the order of the input; the cost is linear in input plus result, also
 * when hundreds of thousands of siblings are passed in.
 */
import type { Model } from '../loaders/types';

/** A node of the hierarchy of one model. */
export interface NodeRef {
  readonly model: Model;
  readonly node: number;
}

/** Set of (model, node) pairs: `add` is false when the pair is already in. */
class NodeSet {
  private readonly byModel = new Map<Model, Set<number>>();

  add(model: Model, node: number): boolean {
    let set = this.byModel.get(model);
    if (!set) this.byModel.set(model, (set = new Set()));
    if (set.has(node)) return false;
    set.add(node);
    return true;
  }
}

/** The nodes without duplicates (the first of each stays). */
export function uniqueNodes(nodes: readonly NodeRef[]): NodeRef[] {
  const seen = new NodeSet();
  return nodes.filter((n) => seen.add(n.model, n.node));
}

/** The parents of the nodes; a node without a parent stays. */
export function parentNodes(nodes: readonly NodeRef[]): NodeRef[] {
  return uniqueNodes(
    nodes.map(({ model, node }) => {
      const p = model.hierarchy.parent(node);
      return { model, node: p >= 0 ? p : node };
    }),
  );
}

/** The children of the nodes, one level down; a node without children stays. */
export function childNodes(nodes: readonly NodeRef[]): NodeRef[] {
  const out: NodeRef[] = [];
  for (const { model, node } of nodes) {
    const ch = model.hierarchy.children(node);
    if (ch.length === 0) out.push({ model, node });
    else for (let i = 0; i < ch.length; i++) out.push({ model, node: ch[i] });
  }
  return uniqueNodes(out);
}

/** All children of the nodes' parents (the nodes included); for a node without a parent, the model's roots. */
export function siblingNodes(nodes: readonly NodeRef[]): NodeRef[] {
  const out: NodeRef[] = [];
  const parents = new NodeSet(); // each parent once: its children may all be in `nodes`
  for (const { model, node } of nodes) {
    const p = Math.max(-1, model.hierarchy.parent(node));
    if (!parents.add(model, p)) continue;
    const all = p >= 0 ? model.hierarchy.children(p) : model.hierarchy.roots();
    for (let i = 0; i < all.length; i++) out.push({ model, node: all[i] });
  }
  return out;
}

/** The objects under the nodes (their whole subtrees), ascending, no duplicates. */
export function objectsUnderNodes(nodes: readonly NodeRef[]): Float64Array {
  const parts: Float64Array[] = [];
  let total = 0;
  for (const { model, node } of nodes) {
    const ids = model.properties.objectsUnder(node);
    if (ids.length === 0) continue;
    parts.push(ids);
    total += ids.length;
  }
  if (parts.length === 1) return parts[0];
  const ids = new Float64Array(total);
  let k = 0;
  for (const p of parts) {
    ids.set(p, k);
    k += p.length;
  }
  ids.sort();
  let w = 0;
  for (let i = 0; i < ids.length; i++) if (i === 0 || ids[i] !== ids[i - 1]) ids[w++] = ids[i];
  return ids.subarray(0, w);
}
