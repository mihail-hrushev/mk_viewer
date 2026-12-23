/** Parent / child / sibling steps over sets of hierarchy nodes, across models. */
import { describe, expect, it } from 'vitest';
import { HierarchyStore } from '../loaders/hierarchy';
import type { Model } from '../loaders/types';
import { childNodes, objectsUnderNodes, parentNodes, siblingNodes, uniqueNodes, type NodeRef } from './nodeSteps';

/** Two roots: 0 > (1 > (3, 4), 2) and 5. */
function model(): Model {
  const h = new HierarchyStore();
  h.addNodes([-1, 0, 0, 1, 1, -1]);
  const under: Record<number, number[]> = { 1: [13, 14], 2: [12], 3: [13], 4: [14] };
  return { hierarchy: h, properties: { objectsUnder: (n: number) => Float64Array.from(under[n] ?? []) } } as unknown as Model;
}
const refs = (m: Model, ...nodes: number[]): NodeRef[] => nodes.map((node) => ({ model: m, node }));
const ids = (nodes: NodeRef[]): number[] => nodes.map((n) => n.node);

describe('node steps', () => {
  const a = model();
  const b = model();

  it('parents: merged when shared, a root stays', () => {
    expect(ids(parentNodes(refs(a, 3, 4)))).toEqual([1]);
    expect(ids(parentNodes(refs(a, 3, 2, 5)))).toEqual([1, 0, 5]);
  });

  it('children: one level down, a leaf stays, no duplicates', () => {
    expect(ids(childNodes(refs(a, 0)))).toEqual([1, 2]);
    expect(ids(childNodes(refs(a, 1, 2)))).toEqual([3, 4, 2]);
    expect(ids(childNodes(refs(a, 3, 1)))).toEqual([3, 4]);
  });

  it('siblings: the nodes included, roots give the other roots', () => {
    expect(ids(siblingNodes(refs(a, 4)))).toEqual([3, 4]);
    expect(ids(siblingNodes(refs(a, 4, 3, 2)))).toEqual([3, 4, 1, 2]);
    expect(ids(siblingNodes(refs(a, 5)))).toEqual([0, 5]);
  });

  it('keeps the models apart', () => {
    const out = parentNodes([...refs(a, 3), ...refs(b, 3), ...refs(a, 4)]);
    expect(out).toHaveLength(2);
    expect(out[0].model).toBe(a);
    expect(out[1].model).toBe(b);
    expect(siblingNodes([...refs(a, 3), ...refs(b, 3)])).toHaveLength(4);
  });

  it('objects: ascending, without duplicates; nothing for no nodes', () => {
    expect(Array.from(objectsUnderNodes(refs(a, 2, 1, 3)))).toEqual([12, 13, 14]);
    expect(objectsUnderNodes([])).toHaveLength(0);
    expect(ids(uniqueNodes(refs(a, 2, 1, 2)))).toEqual([2, 1]);
  });

  it('steps through hundreds of thousands of siblings', () => {
    const n = 300_000;
    const h = new HierarchyStore();
    h.addNode(-1);
    h.addNodes(new Int32Array(n));
    const m = { hierarchy: h } as unknown as Model;
    const all = childNodes(refs(m, 0));
    expect(all).toHaveLength(n);
    expect(siblingNodes(all)).toHaveLength(n); // quadratic work would time out
    expect(ids(parentNodes(all))).toEqual([0]);
  });
});
