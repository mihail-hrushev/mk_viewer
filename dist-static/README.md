# mk-viewer: using the built library

This folder is the built mk-viewer library: a dependency-free WebGL2 3D viewer for very large scenes
(millions of meshes, tens of millions of triangles) with a runtime geometry API, model loaders
(glTF/GLB, OBJ, IFC) and viewer plugins (measurement, colours, status legend, sets, selection levels,
screenshots, camera panel).

| file | what it is |
| --- | --- |
| `mk-viewer.js` | ES module build (for bundlers and `<script type="module">`) |
| `mk-viewer.umd.cjs` | UMD build: CommonJS `require`, or a classic `<script>` that defines the global `MKViewer` |
| `*.map` | source maps |
| `types/` | TypeScript declarations (`types/index.d.ts` is the entry) |

The library has no runtime dependencies. It needs a browser with WebGL2.

## 1. Add it to your project

### With npm and a bundler (Vite, webpack, esbuild, ...)

The package is not on the npm registry. Build a tarball in the mk-viewer repository and install it:

```sh
# in the mk-viewer repository
npm run build && npm pack                  # -> mk-viewer-0.1.0.tgz

# in your project
npm install ../path/to/mk-viewer-0.1.0.tgz
```

```ts
import { Viewer, gltfLoader } from 'mk-viewer';
```

TypeScript picks up the declarations automatically. The package is marked side-effect free, so
loaders and plugins you do not import are left out of your bundle.

### Without a bundler, as an ES module

Copy `mk-viewer.js` (and optionally `mk-viewer.js.map`) next to your page:

```html
<script type="module">
  import { Viewer, gltfLoader } from './mk-viewer.js';
  const viewer = new Viewer(document.getElementById('c'), { loaders: [gltfLoader] });
</script>
```

### Without a bundler, as a classic script

```html
<script src="./mk-viewer.umd.cjs"></script>
<script>
  var viewer = new MKViewer.Viewer(document.getElementById('c'), { loaders: [MKViewer.gltfLoader] });
</script>
```

Every export is a property of `MKViewer` (`MKViewer.measurePlugin`, `MKViewer.createViewerUi`, ...).
Some servers send `.cjs` with a wrong MIME type; rename the file to `.js` if the script does not run.

Pages must be served over HTTP(S) (`file://` blocks model downloads).

## 2. Create a viewer

The viewer draws into a `<canvas>` you own. Give the canvas a CSS size; the viewer follows it on
resize by itself.

```html
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; }
  #c { display: block; width: 100%; height: 100%; }
</style>
<canvas id="c"></canvas>
```

```ts
import { Viewer } from 'mk-viewer';

const viewer = new Viewer(document.getElementById('c') as HTMLCanvasElement, {
  up: 'z',                      // world up axis, 'y' (default) or 'z'
  background: [0.92, 0.93, 0.95], // or two colours for a gradient
});
```

Orbit, pan, zoom, click selection and hover highlight are built in (see *Controls* below). You never
need to request a redraw: every change is picked up on the next frame.

Commonly used options (all optional; the full list is `ViewerOptions` in the typings):

| option | meaning |
| --- | --- |
| `up` | `'y'` or `'z'` |
| `loaders` | loader plugins (file formats) to register |
| `plugins` | viewer plugins to install, in order |
| `controls` | `false` turns the built-in mouse / touch / keyboard controls off |
| `autoSelect` | `false` turns click selection and hover highlight off |
| `projection`, `fov`, `navigation` | initial camera projection, field of view, navigation speeds |
| `edges`, `selectionXray`, `ghostHidden` | display settings |
| `environment` | HDR image or preset (`'studio'`) as light source |

Conventions: right-handed coordinates, 4x4 matrices column-major (glTF layout, 16 numbers), colours
sRGB in 0..1 (`[r, g, b]` or `[r, g, b, a]`), angles in radians.

When the viewer is no longer needed, call `viewer.dispose()`: it uninstalls the plugins and frees the
GPU resources.

## 3. Load models

Loader plugins are registered explicitly, so only the formats you import are bundled:

```ts
import { Viewer, gltfLoader, objLoader, ifcLoader } from 'mk-viewer';

const viewer = new Viewer(canvas, { up: 'z', loaders: [gltfLoader, objLoader, ifcLoader] });

const model = await viewer.load('/models/plant.glb');
```

`viewer.registerLoader(plugin)` adds a loader later; `registerDefaultLoaders()` registers all built-in
ones into the shared registry.

`load()` accepts a URL, a `File` / `Blob` (e.g. from `<input type="file">` or drag and drop), an
`ArrayBuffer` or a `Uint8Array`. The format is detected from the extension and the file content.
Content appears while it loads, and the first model is framed automatically.

`load()` returns a `LoadTask`: a promise of the `Model` with progress and cancellation:

```ts
const task = viewer.load(file, {
  name: 'Plant A',                                       // shown in the model tree
  transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1], // placement: shift 100 along x
  onWarning: (msg) => console.warn(msg),
});
task.onProgress((p) => console.log(p.stage, Math.round(p.fraction * 100) + '%'));
cancelButton.onclick = () => task.abort();

try {
  const model = await task;
} catch (e) {
  // failed or aborted (isAbortError(e) tells which)
}
```

Other `load` options: `loader` (force a plugin by name), `up` / `sourceUp` (the file's up axis),
`resolve` (find external resources, e.g. the `.bin` files of a multi-file `.gltf` dropped together),
`fetchInit` (headers, credentials), `signal` (an `AbortSignal`), `fitToView` (false: do not frame),
`options` (options for the loader plugin).

Loader-specific options are set by creating a configured loader:

```ts
import { createGltfLoader, createIfcLoader } from 'mk-viewer';

const viewer = new Viewer(canvas, {
  up: 'z',
  loaders: [createGltfLoader({ objectIds: 'node' /* also scene, srgbColors, primitiveDecoders */ }), createIfcLoader({ solidCuts: true })],
});
```

IFC options: `circleSegments` (24), `simplifyBolts` (true), `solidCuts` (false), `openings` (true),
`spaces` (false), `properties` (true).

### Several models at once (federation)

Call `load` several times. Loads run concurrently; each model gets its own object id range.

```ts
const [site, plant] = await Promise.all([viewer.load('site.glb'), viewer.load('plant.ifc')]);

viewer.on('pick', (hit) => {
  if (hit) console.log(hit.model?.name, hit.objectId);  // which model the picked object belongs to
});
```

### Working with a model

```ts
model.name;
model.stats;                 // meshes, triangles, objects, nodes, loadMs, ...
model.bounds;                // bounding box
model.setVisible(false);     // hide / show the whole model
model.isolate();             // show only this model
model.fitToView(true);       // frame it (animated)
model.setTransform(matrix);  // move it
model.unload();              // remove it and free its memory

// metadata: the node tree and the properties of each node
const node = model.hierarchy.nodeOfObject(objectId);
model.hierarchy.properties(node);        // the node's own properties
model.hierarchy.properties(node, true);  // merged with all its ancestors'
model.getProperties(objectId);
```

### Searching properties

```ts
viewer.propertyKeys();                                         // searchable keys of all models
const r = viewer.findObjects({ key: 'Category', equals: 'FABRICATION' });
viewer.findObjects({ key: 'Spool', startsWith: 'P-101-' });
viewer.findObjects({ key: 'Spool', matches: '^P-10[1-3]-' });  // regular expression
viewer.findObjects({ key: 'Weight', min: 100, max: 500 });     // numeric range
viewer.findObjects({ key: 'Spool', in: listOfNames });         // a whole list; r.hits[i] per value
viewer.findObjects({ key: 'name', startsWith: 'Pump' });       // node names

viewer.select(r.objectIds);
viewer.isolate(r.objectIds);
viewer.setColor(r.objectIds, [1, 0.5, 0]);
viewer.fitToView(r.objectIds, true);
```

Results are sorted id lists; combine them with `sortedIntersection` (AND), `sortedUnion` (OR) and
`sortedDifference` (NOT), all exported from the package.

## 4. Build geometry from code

Geometry is created once and can be placed any number of times; meshes may be added, moved,
recoloured and removed at any time, every frame if you like.

```ts
const box = viewer.primitives.box([1, 1, 1]);          // also sphere, cylinder, cone, plane, torus, extrusion
const own = viewer.createGeometry({ positions, indices }); // your own triangles (Float32Array, Uint32Array)
const orange = viewer.createMaterial({ color: [0.95, 0.55, 0.15], roughness: 0.5 });
const glass = viewer.createMaterial({ color: [0.4, 0.65, 1, 0.35] }); // alpha < 1: transparent

const mesh = viewer.addMesh({ geometry: box, material: orange, transform: [1,0,0,0, 0,1,0,0, 0,0,1,0, 5,0,0,1] });

// many instances in one call: 16 numbers per instance back to back
const first = viewer.addMeshes({ geometry: box, material: orange, transforms: new Float32Array(1000 * 16) });

// gizmo layer: on top of the model, not clipped by section planes, picked before the model
const handle = viewer.addMesh({ geometry: box, material: glass, layer: 'gizmo' });

viewer.setTransform(mesh, matrix);
viewer.setMaterial(mesh, glass);
viewer.remove(mesh);
viewer.releaseGeometry(own);   // once no mesh uses it
viewer.fitToView();
```

Objects: every mesh carries an `objectId` (default: its mesh id). Picking, selection, visibility,
isolation and colours work on object ids; give several meshes the same `objectId` to make them one
object. Use `viewer.allocObjectIds(n)` for ids that never collide with loaded models.

## 5. Interact with the scene

```ts
viewer.on('pick', (hit) => { /* click: hit.objectId, hit.position, hit.model, or null */ });
viewer.on('hover', (hit) => { /* ... */ });
viewer.on('selection', (ids) => { /* selection changed */ });
viewer.on('modelLoaded', (model) => { /* ... */ });
const off = viewer.on('camera', () => { /* camera moved */ });
off(); // every on() returns an unsubscribe function

viewer.select(ids);  viewer.getSelection();
viewer.setVisible(ids, false);  viewer.isolate(ids);  viewer.isolate(ids, true);  viewer.showAll();
viewer.setColor(ids, [1, 0, 0]);  viewer.setColor(ids, null);  viewer.clearColors();
const hit = await viewer.pick(x, y);  // canvas CSS pixels

viewer.setCamera({ eye: [24, 20, 26], target: [0, 6, 0] });
viewer.setStandardView('top');               // top, bottom, front, back, left, right, iso
viewer.setProjection('orthographic');
viewer.setSectionPlanes([{ normal: [0, 0, -1], point: [0, 0, 3] }]); // up to 6
viewer.setEdges(true);
const png = await viewer.getScreenshot(4000, 3000);   // a Blob
```

`ids` is one object id, an array of them, or a `{ first, count }` range.

### Controls

| action | mouse / pen | touch |
| --- | --- | --- |
| orbit | left drag | one finger drag |
| pan | right or middle drag, Shift + left drag | two finger drag |
| zoom | wheel | pinch |
| select | click (Ctrl / Shift + click toggles) | tap |
| zoom to object | double click | double tap |

Keyboard (pointer over the canvas): `W` `A` `S` `D` `E` `C` move the camera (Shift: faster), `Q` / `Z`
make that movement 10% faster / slower per press, `F` frames the selection.

## 6. Add the built-in UI

The viewer draws no UI by itself. `createViewerUi` adds a toolbar at the bottom of the canvas with
the model tree, models, properties, search and settings panels, and a right-click menu:

```ts
import { Viewer, createViewerUi, gltfLoader } from 'mk-viewer';

const viewer = new Viewer(canvas, { loaders: [gltfLoader] });
const ui = createViewerUi(viewer);

ui.addButton({ label: 'Top', title: 'Top view', onClick: () => viewer.setStandardView('top') });
ui.addMenuItem({ label: 'Log selection', onClick: (selection) => console.log(selection) });
```

The UI is laid over the canvas wherever the page puts it. Files can be opened from the **Models** panel or dropped on the canvas.
`ui.dispose()` removes the UI.

## 7. Use viewer plugins

Viewer plugins add tools and UI. They are installed when the viewer is created, or later with
`viewer.use()`:

```ts
import {
  Viewer, createViewerUi, gltfLoader,
  measurePlugin, colorPlugin, statusPlugin, setsPlugin, selectionPlugin, screenshotPlugin, cameraPlugin,
  type MeasurePlugin, type StatusPlugin,
} from 'mk-viewer';

const viewer = new Viewer(canvas, {
  loaders: [gltfLoader],
  plugins: [
    measurePlugin({ decimals: 3 }), // "Measure" button: distances with vertex / edge snapping
    colorPlugin(),                  // "Change colour" / "Reset colour" in the right-click menu
    statusPlugin(),                 // "Status" button: legend of pasted Tag / Status / State / Colour rows
    setsPlugin(),                   // "Sets" button: saved property searches
    selectionPlugin(),              // "Selection" button: what a click selects, Parent / Child / Leaf / Sibling
    screenshotPlugin(),             // "Screenshot" button: render the view at a chosen size
    cameraPlugin(),                 // "Camera" button: projection, field of view, standard views, speeds
  ],
});
createViewerUi(viewer); // plugins add their toolbar buttons when the UI exists
```

Every plugin also has an API for code, fetched by name:

```ts
const measure = viewer.getPlugin<MeasurePlugin>('measure')!;
measure.activate();                     // start the measuring tool
measure.add([0, 0, 0], [10, 0, 0]);     // or add a measurement directly
measure.clear();

const status = viewer.getPlugin<StatusPlugin>('status')!;
status.add('304-SP001\tErection\tFab\tyellow\n440-SP003\tErection\tErected\t#00ff00');
await status.resolve();                 // matched against every loaded model
status.applyColors(['Erection']);

viewer.plugins;                         // names of the installed plugins
viewer.removePlugin('status');          // uninstall
```

Plugins work without the built-in UI too. Measure, status, sets, selection, screenshot and camera
take `ui: false` (no button or panel) for driving them from code only.

### Writing your own plugin

A viewer plugin is an object with a unique `name` and an `install(context)` function. `install` gets
the whole viewer API and returns the plugin's own API, optionally with a `ui(ui)` hook (adds toolbar
buttons) and `dispose()` (undoes everything on removal):

```ts
import type { PluginInstance, ViewerPlugin } from 'mk-viewer';

export interface PickLog extends PluginInstance { readonly count: number }

export function pickLogPlugin(): ViewerPlugin<PickLog> {
  return {
    name: 'pick-log',
    install({ viewer, addContextMenuItem }) {
      let count = 0;
      const off = viewer.on('pick', (hit) => { count++; console.log(hit?.objectId); });
      addContextMenuItem({ label: 'Say hello', onClick: () => console.log('hello') }); // removed with the plugin
      return {
        get count() { return count; },                       // the plugin's own API
        ui(ui) {                                             // the built-in UI exists
          const button = ui.addButton({ label: 'Picks', onClick: () => console.log(count) });
          return () => button.remove();                      // cleanup when the plugin is removed
        },
        dispose: off,                                        // undo everything else
      };
    },
  };
}

const log = viewer.use(pickLogPlugin());   // returns the instance; later viewer.getPlugin<PickLog>('pick-log')
```

### Writing a loader plugin (a new file format)

A loader plugin is `{ name, extensions, canLoad?, load(source, ctx) }`. `load` builds the model
through the load context, which tracks everything it creates (so unload, abort and errors clean up)
and handles placement, up axis and object ids:

```ts
import { box, type LoaderPlugin } from 'mk-viewer';

export const myLoader: LoaderPlugin = {
  name: 'my-format',
  extensions: ['myf'],
  up: 'z',                                    // the file's up axis; the viewer converts it
  async load(source, ctx) {
    const lines = (await source.text()).split('\n');
    const unitBox = ctx.createGeometry(box([1, 1, 1])); // tracked: freed by model.unload()
    const material = ctx.createMaterial({ color: [0.7, 0.7, 0.7] });
    const root = ctx.hierarchy.addNode(-1, source.name);
    for (let i = 0; i < lines.length; i++) {
      const [name, x, y, z] = lines[i].trim().split(/\s+/);
      if (!name) continue;
      const objectId = ctx.allocObjectIds(1);
      ctx.addMesh({ geometry: unitBox, material, objectId, transform: [1,0,0,0, 0,1,0,0, 0,0,1,0, +x, +y, +z, 1] });
      ctx.hierarchy.addNode(root, name, objectId);     // name shown in the tree and on pick
      ctx.setProperties(objectId, { line: i + 1 });    // searchable properties
      if (i % 1000 === 0) {
        ctx.progress(i / lines.length, 'parse');
        await ctx.yieldIfNeeded();                     // keeps the page responsive; throws when aborted
      }
    }
  },
};

viewer.registerLoader(myLoader);
```

Scene content must be created through `ctx` (not `ctx.viewer`), so that the model can be unloaded.
The exact `LoadContext` members are in the typings (`LoaderPlugin`, `LoadContext`).

## 8. Performance notes

- Prefer `addMeshes` with one geometry and many matrices over many `addMesh` calls with copies of
  the same geometry: repeated geometry is drawn instanced.
- Use `Float64Array` transforms (or a model `transform`) for large, georeferenced coordinates.
- `viewer.stats` reports `fps`, `frameMs` (CPU), `gpuMs`, `triangles`, `drawCalls` and GPU memory.
- The viewer keeps the frame rate by drawing the most important parts first and refining the image
  when the camera stops; nothing needs to be tuned for typical scenes.

## More documentation

In the mk-viewer repository:

- `README.md`: the complete API by task, every plugin, the UI and the controls
- `docs/PLUGIN_API.md`: writing viewer plugins
- `src/loaders/README.md`: writing loader plugins
- `docs/ARCHITECTURE.md`: how the viewer works inside
- `src/types.ts` (here: `types/types.d.ts`): the commented public API
