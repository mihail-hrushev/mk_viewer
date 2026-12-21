/**
 * Gizmo layer: `MeshParams.layer: 'gizmo'` / `MeshBatchParams.layer`, the Gizmo flag surviving other
 * flag updates, the scene's gizmo set, whole-scene bounds without gizmos, and the uber pass filters
 * (node, fake GL; the pixels are checked in a browser, see CLAUDE.md).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createHeadlessViewer, type HeadlessViewer } from '../__tests__/headlessViewer';
import { FragFlags } from '../layout';
import { createFakeContext } from '../gl/__tests__/fakeGl';
import { UberProgram } from '../gl/UberProgram';

const V = FragFlags.Visible;
const G = FragFlags.Ghosted;
const Z = FragFlags.Gizmo;

describe('gizmo layer', () => {
  let hv: HeadlessViewer | null = null;
  afterEach(() => {
    hv?.dispose();
    hv = null;
  });

  it('layer gizmo sets the flag and joins the gizmo set; removal leaves it', () => {
    hv = createHeadlessViewer();
    const v = hv.viewer;
    const sc = v.scene;
    const g = v.primitives.box();
    const m = v.createMaterial({ color: [0, 0, 1, 0.5] });
    const a = v.addMesh({ geometry: g, material: m, objectId: 1, layer: 'gizmo' });
    const b = v.addMesh({ geometry: g, material: m, objectId: 2, layer: 'scene' });
    const c = v.addMesh({ geometry: g, material: m, objectId: 3 });
    const flags = sc.fragments.flags;
    expect(flags[a]).toBe(V | Z);
    expect(flags[b]).toBe(V);
    expect(flags[c]).toBe(V);
    expect(sc.gizmoCount).toBe(1);
    const v0 = sc.gizmoVersion;
    v.setVisible([1], false);
    v.setVisible([1], true);
    v.select([1]);
    v.isolate([2]);
    v.showAll();
    hv.frame();
    expect(flags[a] & Z).toBe(Z);
    v.remove(a);
    expect(sc.gizmoCount).toBe(0);
    expect(sc.gizmoVersion).toBeGreaterThan(v0);
  });

  it('MeshBatchParams.layer gizmo applies to every instance', () => {
    hv = createHeadlessViewer();
    const v = hv.viewer;
    const g = v.primitives.box();
    const m = v.createMaterial();
    const t = new Float64Array(16 * 3);
    for (let i = 0; i < 3; i++) t.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 2, 0, 0, 1], i * 16);
    const first = v.addMeshes({ geometry: g, material: m, transforms: t, layer: 'gizmo' });
    for (let i = 0; i < 3; i++) expect(v.scene.fragments.flags[first + i]).toBe(V | Z);
    expect(v.scene.gizmoCount).toBe(3);
  });

  it('whole-scene bounds leave gizmo meshes out; explicit object ids include them', () => {
    hv = createHeadlessViewer();
    const v = hv.viewer;
    const g = v.primitives.box([1, 1, 1]);
    const m = v.createMaterial();
    v.addMesh({ geometry: g, material: m, objectId: 1 });
    const far = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1];
    v.addMesh({ geometry: g, material: m, objectId: 2, transform: far, layer: 'gizmo' });
    const all = v.getBounds()!;
    expect(all[3]).toBeLessThan(10);
    const giz = v.getBounds([2])!;
    expect(giz[3]).toBeGreaterThan(90);
  });
});

describe('uber passes and the gizmo layer', () => {
  it('scene passes drop gizmo fragments; the gizmo pass draws only them, ghosted or not', () => {
    const { ctx, fake } = createFakeContext();
    const p = new UberProgram(ctx);
    const filter = (pass: Parameters<UberProgram['setPass']>[0], gizmo = false) => {
      fake.reset();
      p.setPass(pass, false, gizmo);
      return fake.callsOf('uniform1ui').map((c) => c.args[1] as number);
    };
    for (const pass of ['opaque', 'transparent', 'transparentId', 'ghost', 'ghostHidden', 'selectedId'] as const) {
      const [mask, value] = filter(pass);
      expect(mask & Z).toBe(Z);
      expect(value & Z).toBe(0);
    }
    for (const pass of ['opaque', 'transparent', 'transparentId'] as const) {
      const [mask, value] = filter(pass, true);
      expect(mask & Z).toBe(Z);
      expect(value & Z).toBe(Z);
      expect(mask & G).toBe(0);
    }
    p.dispose();
  });
});
