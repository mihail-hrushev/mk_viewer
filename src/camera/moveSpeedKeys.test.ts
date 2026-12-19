/** Q / Z: the keyboard movement speed, on the real controls and Viewer with a stub window. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHeadlessViewer, type HeadlessViewer } from '../__tests__/headlessViewer';
import type { NavigationSettings } from '../types';
import { Camera } from './Camera';
import { OrbitControls } from './OrbitControls';

type Listener = (e: unknown) => void;

let keydown: Listener[] = [];
let hv: HeadlessViewer | null = null;
const canvasListeners = new Map<string, Listener>();

const element = {
  clientWidth: 800,
  clientHeight: 600,
  style: { getPropertyValue: () => '', setProperty() {}, removeProperty() {} },
  addEventListener: (type: string, l: Listener) => canvasListeners.set(type, l),
  removeEventListener() {},
} as unknown as HTMLElement;

function press(code: string, init: Record<string, unknown> = {}): void {
  const e = { code, key: '', target: null, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}, ...init };
  for (const l of keydown) l(e);
}

beforeEach(() => {
  keydown = [];
  canvasListeners.clear();
  vi.stubGlobal('window', {
    addEventListener: (type: string, l: Listener) => void (type === 'keydown' && keydown.push(l)),
    removeEventListener: (_: string, l: Listener) => void (keydown = keydown.filter((k) => k !== l)),
  });
  vi.stubGlobal('document', { activeElement: element });
});
afterEach(() => {
  hv?.dispose();
  hv = null;
  vi.unstubAllGlobals();
});

describe('Q / Z movement speed keys', () => {
  it('10% per press, opposite presses cancel, key repeat does not count', () => {
    const seen: number[] = [];
    const c = new OrbitControls(element, new Camera({}), { onMoveSpeedChange: (v) => seen.push(v) });
    press('KeyQ');
    expect(c.moveSpeed).toBeCloseTo(1.1, 12);
    press('KeyQ', { repeat: true });
    expect(c.moveSpeed).toBeCloseTo(1.1, 12);
    press('KeyZ');
    press('KeyZ');
    expect(c.moveSpeed).toBeCloseTo(1 / 1.1, 12);
    expect(seen.length).toBe(3);
    expect(c.animating).toBe(false); // the keys do not move the camera
    c.dispose();
  });

  it('works while moving', () => {
    const c = new OrbitControls(element, new Camera({}));
    press('KeyW');
    press('KeyQ', { shiftKey: true });
    expect(c.moveSpeed).toBeCloseTo(1.1, 12);
    expect(c.animating).toBe(true);
    c.dispose();
  });

  it('ignored with ctrl / meta / alt, in form fields, when disabled, at speed 0 and away from the canvas', () => {
    const c = new OrbitControls(element, new Camera({}));
    press('KeyZ', { ctrlKey: true });
    press('KeyZ', { metaKey: true });
    press('KeyQ', { altKey: true });
    press('KeyQ', { target: { tagName: 'INPUT' } });
    c.enabled = false;
    press('KeyQ');
    c.enabled = true;
    vi.stubGlobal('document', { activeElement: null });
    press('KeyQ');
    expect(c.moveSpeed).toBe(1);
    canvasListeners.get('pointerenter')!({});
    press('KeyQ');
    expect(c.moveSpeed).toBeCloseTo(1.1, 12);
    c.moveSpeed = 0;
    press('KeyQ');
    expect(c.moveSpeed).toBe(0);
    c.dispose();
  });

  it('stays within 0.01 to 100 and leaves values set outside that range alone', () => {
    const c = new OrbitControls(element, new Camera({}));
    for (let i = 0; i < 100; i++) press('KeyQ');
    expect(c.moveSpeed).toBe(100);
    for (let i = 0; i < 200; i++) press('KeyZ');
    expect(c.moveSpeed).toBe(0.01);
    c.moveSpeed = 500;
    press('KeyQ');
    expect(c.moveSpeed).toBe(500);
    c.dispose();
  });

  it('setNavigation emits the navigation event with a copy of the settings', () => {
    hv = createHeadlessViewer();
    const v = hv.viewer;
    const events: NavigationSettings[] = [];
    v.on('navigation', (n) => events.push(n));
    v.setNavigation({ moveSpeed: 2 });
    expect(events).toEqual([v.getNavigation()]);
    events[0].moveSpeed = 9;
    expect(v.getNavigation().moveSpeed).toBe(2);
    expect(() => v.setNavigation({ moveSpeed: -1 })).toThrow(RangeError);
    expect(events.length).toBe(1);
  });
});
