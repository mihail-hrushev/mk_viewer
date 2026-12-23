# mk-viewer

A fast WebGL2 3D viewer library for very large scenes: millions of meshes, tens of millions of
triangles, and an API for creating, changing and removing geometry at runtime, every frame if you
want. Model formats load through plugins (glTF/GLB, OBJ and IFC are built in), and several models can be
loaded side by side (federation). Mouse, touch (pinch, taps) and pen all work.

**What it is:** a TypeScript library with zero runtime dependencies and no proprietary code or
formats. It is about 90 kB gzipped (ES module build). It renders opaque and transparent triangle
meshes with a PBR-style material (colour, metalness, roughness, emissive), GPU picking, selection,
isolation and ghosting, colour overrides and section planes.

**What it is not:** a game engine or a general scene graph. It draws triangles only: no textures,
lines, points, shadows or skinned animation. Materials are a colour plus a few parameters.

```
npm run dev     # then open http://localhost:5173/ (examples)
```

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [The scene API by task](#the-scene-api-by-task)
- [Loading models and federation](#loading-models-and-federation)
  - [Properties and search](#properties-and-search)
- [Writing a loader plugin](#writing-a-loader-plugin)
- [Viewer plugins and the measurement tool](#viewer-plugins-and-the-measurement-tool)
- [Controls](#controls)
- [Built-in toolbar and model tree](#built-in-toolbar-and-model-tree)
  - [Host groups in the model tree](#host-groups-in-the-model-tree)
- [How it stays fast](#how-it-stays-fast)
- [Performance](#performance)
- [Limitations and known issues](#limitations-and-known-issues)
- [Development](#development)

## Install

The package is not on the npm registry yet. Build it, or install the tarball that `npm pack` makes:

```sh
npm run build && npm pack          # -> mk-viewer-0.1.0.tgz
npm install ./mk-viewer-0.1.0.tgz  # in your project
```

```ts
import { Viewer, gltfLoader } from 'mk-viewer';
```

The package holds `dist/mk-viewer.js` (ES module), `dist/mk-viewer.umd.cjs` (UMD, global
`MKViewer`), source maps, TypeScript declarations (`dist/types`) and a usage guide
(`dist/README.md`, from [`dist-static/README.md`](dist-static/README.md)).

**Without a bundler**, copy the built file next to your page. As an ES module
(from [`examples/dist-usage/esm.html`](examples/dist-usage/esm.html)):

```html
<script type="module">
  import { Viewer, gltfLoader } from '../../dist/mk-viewer.js';

  const viewer = new Viewer(document.getElementById('c'), { loaders: [gltfLoader] });
</script>
```

As a classic script (from [`examples/dist-usage/umd.html`](examples/dist-usage/umd.html)):

```html
<script src="../../dist/mk-viewer.umd.cjs"></script>
<script>
  var viewer = new MKViewer.Viewer(document.getElementById('c'));
</script>
```

## Quick start

From [`examples/quickstart.ts`](examples/quickstart.ts). The canvas just needs a CSS size; the
viewer follows it.

```ts
// The minimal mk-viewer scene. In your own project: import { Viewer } from 'mk-viewer';
import { Viewer } from '../src/index';

const canvas = document.querySelector('canvas')!;
const viewer = new Viewer(canvas); // y is up; orbit / pan / zoom / pick are built in

// Geometry is created once and can be placed any number of times.
const ground = viewer.primitives.plane(24, 24);
const box = viewer.primitives.box([1, 1, 1]);
const grey = viewer.createMaterial({ color: [0.75, 0.76, 0.78] });
const orange = viewer.createMaterial({ color: [0.95, 0.55, 0.15], roughness: 0.5 });
const glass = viewer.createMaterial({ color: [0.4, 0.65, 1, 0.35] }); // alpha < 1: transparent

viewer.addMesh({ geometry: ground, material: grey });

// Column-major 4x4 matrices: scale (sx, sy, sz), then translate (x, y, z).
const place = (x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
  [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1];

for (let i = 0; i < 10; i++) {
  for (let j = 0; j < 10; j++) {
    const h = 0.5 + ((i * 7 + j * 3) % 10) / 3;
    viewer.addMesh({ geometry: box, material: orange, transform: place(i * 2 - 9, h / 2, j * 2 - 9, 1, h, 1), objectId: i * 10 + j });
  }
}
viewer.addMesh({ geometry: box, material: glass, transform: place(0, 2.5, 0, 6, 5, 6) });

viewer.fitToView();
viewer.on('pick', (hit) => console.log(hit ? `picked object ${hit.objectId}` : 'picked nothing'));
```

### Examples

`npm run dev` serves them; [`examples/index.html`](examples/index.html) lists them. Each is one HTML
page plus one TypeScript file using only the public API.

| example | shows |
| --- | --- |
| [quickstart](examples/quickstart.ts) | the scene above |
| [dynamic](examples/dynamic.ts) | meshes created, moved, recoloured and removed every frame |
| [stress](examples/stress.ts) | `?n=3000000&m=100000`: millions of instanced + unique meshes, live stats, a benchmark |
| [models](examples/models.ts) | open / drop / `?url=` several glTF, GLB, OBJ files; per-model show, hide, isolate, fit, unload |
| [interaction](examples/interaction.ts) | selection events, isolate and ghosting, colour overrides, section planes, fit to selection, host nodes in the model tree |
| [custom-loader](examples/custom-loader.ts) | a ~60-line loader plugin for a made-up format ([blox-loader.ts](examples/blox-loader.ts)) |
| [dist-usage](examples/dist-usage/) | the built library without a bundler (run `npm run build` first) |

## The scene API by task

The full, commented API is [`src/types.ts`](src/types.ts) (`ViewerApi`, `ViewerOptions`,
`ViewerEvents`). Conventions: right-handed, y up by default (`new Viewer(canvas, { up: 'z' })` for
z up), 4x4 matrices column-major (glTF layout), colours sRGB in 0..1, angles in radians. Every call
below may be made at any time, including inside your own animation loop. You never need to request a
redraw.

### Geometry

`viewer.primitives` creates box, sphere, cylinder, cone, plane, torus and extrusion geometry. Your
own geometry is a triangle list (from [stress.ts](examples/stress.ts)):

```ts
const geometry = viewer.createGeometry(boxGeometry(1 + rnd() * 4, 2 + rnd() * 20, 1 + rnd() * 4));
```

`GeometryData` is `{ positions, indices?, normals?, flatShading? }`. Without `indices` the positions
are separate triangles, and missing normals are computed (flat without indices, smooth with them).
`flatShading: true` shades every triangle with its own face normal even where indexed triangles share
corners (welded vertices), at no memory cost (the face normal is found on the GPU); the glTF loader
sets it for primitives without a `NORMAL` attribute, as glTF 2.0 requires. The data is
copied and compressed at once, so you may reuse or drop your arrays. `releaseGeometry(id)` frees it
once no mesh uses it. The raw generators (`box`, `sphere`, ... `extrusion`, `triangulate`) are also
exported if you want the arrays themselves.

### Materials

```ts
const orange = viewer.createMaterial({ color: [0.95, 0.55, 0.15], roughness: 0.5 });
const glass = viewer.createMaterial({ color: [0.4, 0.65, 1, 0.35] }); // alpha < 1: transparent
```

`updateMaterial(id, params)` changes it for every mesh that uses it; `releaseMaterial(id)` retires it.

### Meshes and bulk instancing

`addMesh({ geometry, material, transform?, objectId?, pickable?, layer? })` places a geometry and returns a `MeshId`.
To place one geometry many times, pass all matrices in one `addMeshes` call (from
[stress.ts](examples/stress.ts), which adds 3 million boxes this way):

```ts
if (N > 0) viewer.addMeshes({ geometry: viewer.primitives.box([1, 1, 1]), material: materials, transforms });
```

`transforms` holds 16 numbers per instance back to back (`Float32Array`, or `Float64Array` for
large coordinates). `material` is one id or one per instance, `objectIds` is optional. It returns the
first `MeshId`; the others follow consecutively.

`pickable: false` (on `addMesh` or `addMeshes`) draws a mesh normally but keeps it out of picking:
`pick`, `snap`, hover, click selection, the context menu and the orbit pivot ignore it. A
transparent non-pickable mesh lets the pick through to the geometry behind it, which suits
translucent helpers such as volume boxes drawn around a model:

```ts
const glass = viewer.createMaterial({ color: [0.2, 0.6, 1, 0.25] });
viewer.addMesh({ geometry: viewer.primitives.box([4, 3, 2]), material: glass, transform, pickable: false });
```

An opaque non-pickable mesh still hides what is behind it, so a pick on it resolves null. Such meshes
get no hover or selection tint (those are drawn from the pick ids). `setPickable(ids, pickable)`
changes it per object later; visibility, isolation, selection and colours leave it alone.

`layer: 'gizmo'` (on `addMesh` or `addMeshes`, default `'scene'`) puts a mesh on the gizmo layer, for
helpers such as a drag handle. Gizmo meshes are drawn after the scene in a pass of their own, always
on top of the model and not clipped by section planes, while they still hide each other by depth;
transparent materials blend over the image. `pick` (and with it hover and click) sees a gizmo mesh
before the model behind it, unless it is `pickable: false`; `snap` does not see it. They get no
tint, outline, x-ray or edges, ghosting does not fade them, and `getBounds()` / `fitToView()` /
`setStandardView()` without object ids leave them out. Move, recolour and hide them with the usual
calls (`setTransform`, `updateMaterial`, `setVisible`). The layer is fixed for the mesh's lifetime.

```ts
const blue = viewer.createMaterial({ color: [0.1, 0.4, 1, 0.6] });
const handle = viewer.addMesh({ geometry: viewer.primitives.cone(0.3, 0.6), material: blue, transform, layer: 'gizmo' });
```

### Updating and removing

From [dynamic.ts](examples/dynamic.ts), which does all of this every frame:

```ts
viewer.setTransforms(firstLink, links); // one call moves all 160 meshes (MeshIds firstLink..)
```

```ts
viewer.setTransform(pistons[k], m);
```

```ts
viewer.remove(b.mesh);
viewer.releaseGeometry(b.geometry); // freed now that no mesh uses it
```

`setMaterial(meshId, material)` reassigns a material; `getTransforms(first, count)` reads matrices
back; `clear()` removes everything.

### Object ids and per-object state

Every mesh carries an `objectId` (default: its `MeshId`), and picking, selection, visibility,
isolation and colour overrides work on objectIds. Give several meshes one objectId to make them act
as one object. From [interaction.ts](examples/interaction.ts), where a table is five meshes:

```ts
/** One object made of several meshes that share its objectId. */
function object(name: string, parts: { material: number; transform: number[]; geometry?: number }[]): number {
  const objectId = nextId++;
  names.set(objectId, name);
  for (const p of parts) viewer.addMesh({ geometry: p.geometry ?? unit, material: p.material, transform: p.transform, objectId });
  return objectId;
}
```

The per-object calls take one id, an array, or a `{ first, count }` range:

```ts
'isolate-ghost': () => viewer.isolate(sel()),
'isolate-hide': () => viewer.isolate(sel(), true),
```

```ts
viewer.setVisible(sel(), false);
```

```ts
viewer.setColor(sel(), palette[paint++ % palette.length]);
```

`setColor(ids, null)` restores the material colour, and a 4th component blends the override
(`[1, 1, 1, 0.7]` is 70 % white over the material). `getColor(id)` returns an object's override, or
null when it has none. `getColoredObjects()` lists every object with an override, whoever set it,
and `clearColors()` removes them all. `showAll()` ends isolation and shows hidden
objects. Ids for your own data should not collide with loaded models: `allocObjectIds(n)` reserves a
range no model will receive (model ids start at 2^30).

### Selection, picking and events

Click / tap selection and hover highlight are built in (`autoSelect: false` turns them off). Events
(from [interaction.ts](examples/interaction.ts)):

```ts
viewer.on('pick', (hit) => note(hit ? `pick: ${names.get(hit.objectId)} at ${hit.position.map((v) => v.toFixed(2)).join(', ')}` : 'pick: background'));
viewer.on('hover', (hit) => ($('hover').textContent = hit ? `hover: ${names.get(hit.objectId)}` : ''));
```

`select(ids)` / `getSelection()` set and read the selection, and the `selection` event reports
changes. `await viewer.pick(x, y)` picks at canvas CSS pixels yourself;
`await viewer.snap(x, y)` does the same and then moves the point to the nearest vertex or feature
edge within a screen tolerance (see [viewer plugins](#viewer-plugins-and-the-measurement-tool)).
`viewer.worldToScreen(point)` projects a world point to canvas CSS pixels; it never reads layout
(the canvas CSS size is cached on resize). For many points, `viewer.worldToScreenMany(xyz, out?)`
takes flat x, y, z triples and returns a `Float32Array` of x, y, depth, flags per point (flags:
`SCREEN_IN_FRONT` | `SCREEN_IN_VIEW`, exported from the package). Other events: `camera`,
`view` (camera or canvas size changed, inside the animation frame: for positioning overlay DOM),
`frameComplete`, `modelLoaded`, `modelUnloaded`, `loadProgress`, `pluginInstalled`,
`pluginRemoved`, `contextMenu` (see [the built-in toolbar](#built-in-toolbar-and-model-tree)),
`visibility` (`{ cause: 'setVisible' | 'isolate' | 'showAll' }`, after any visibility change,
including a model's `setVisible` / `isolate`; for UI that mirrors what is shown), `navigation`
(all navigation settings, after `setNavigation` or the `Q` / `Z` keys). `on()` returns an unsubscribe function.

### Camera

```ts
viewer.setCamera({ eye: [24, 20, 26], target: [0, 6, 0] });
```

```ts
'fit-sel': () => viewer.fitToView(sel().length ? sel() : undefined, true),
```

`fitToView(ids?, animate?)` frames objects or the whole scene, `getCamera()` returns
`{ eye, target, up, fov, orthographic }`, and `getBounds(ids?)` returns world bounds.

```ts
viewer.setProjection('orthographic');             // or 'perspective'; the framing is kept
viewer.setFieldOfView(Math.PI / 3);               // 60 degrees, the view at the orbit centre keeps its size
viewer.setStandardView('top');                    // top, bottom, front, back, left, right, iso; frames the scene
viewer.setStandardView('front', selectedIds);     // ... or the given objects
viewer.setNavigation({ zoomSpeed: 2, animationMs: 250 });
```

- `setProjection(p)` / `getProjection()` switch between `'perspective'` and `'orthographic'`. The
  orthographic view height follows the distance to the orbit centre and the field of view, so the
  image does not jump, and zooming an orthographic view works as before.
- `setFieldOfView(fov, animate?)` changes the vertical field of view (radians, in (0, PI)) and moves
  the eye along the view direction so the view at the orbit centre keeps its size: only the
  perspective changes. `setCamera({ fov })` keeps the eye instead, so the view zooms.
- `setStandardView(view, ids?, animate = true)` looks from one side and frames the given objects or
  the whole scene. Sides are relative to the world up axis: with Z up, `front` looks from -Y and
  `right` from +X; with Y up, `front` looks from +Z. `top` has the back at the top of the image;
  `iso` is the direction of the initial view (front right top).
- `getNavigation()` / `setNavigation(partial)` read and change the built-in controls' `rotateSpeed`,
  `panSpeed`, `zoomSpeed`, `moveSpeed` (multipliers, default 1, 0 turns that movement off) and
  `animationMs` (duration of animated camera moves, default 400, 0 jumps). The user changes
  `moveSpeed` with the `Q` / `Z` keys; the `navigation` event reports every change.
- `new Viewer(canvas, { fov, projection, navigation })` sets them from the start. Invalid values are
  a `RangeError`.

The **Camera** plugin (below) puts all of this in a panel.

### Section planes

Up to 6 planes. Geometry on the positive side of the normal is cut away (from
[interaction.ts](examples/interaction.ts)):

```ts
viewer.setSectionPlanes([{ normal, point }]);
```

### Environment lighting (HDR image as light source)

By default the scene is lit by a camera-attached key light plus a sky / ground hemisphere. Instead,
an HDR environment image can light it: diffuse light comes from the image's irradiance (9
spherical-harmonic coefficients), and reflections show the image itself, blurred more the rougher
the material. A little of the key light stays on top, so shapes read clearly from every side.

```ts
await viewer.setEnvironment('studio');                       // built-in preset
await viewer.setEnvironment('/hdri/workshop_2k.hdr', { intensity: 1.2, rotation: Math.PI / 2 });
await viewer.setEnvironment(file);                           // File / Blob / ArrayBuffer / Uint8Array
await viewer.setEnvironment({ width, height, data });        // linear RGB Float32Array, equirect
await viewer.setEnvironment(null);                           // back to the default lighting
viewer.getEnvironment();                                     // { name, intensity, rotation, keyLight } | null
viewer.on('environment', (info) => {});
new Viewer(canvas, { environment: 'studio', environmentOptions: { keyLight: 0.3 } });
```

- Options: `intensity` (relative brightness, default 1), `rotation` (radians about the world up axis,
  default 0), `keyLight` (0..1, share of the camera-attached key light kept, default 0.25).
- Images are equirectangular (2:1 longitude / latitude) with the sky in the top rows. The sky ends
  up overhead for both `up: 'y'` and `up: 'z'` scenes.
- Every image is auto-exposed (its average irradiance is normalised), so very different HDR files
  give a similar overall brightness and `intensity` is relative to that.
- `'studio'` is generated in code: soft overhead and side softboxes, a bright upper hemisphere and a
  darker floor, neutral grey. It is designed for BIM / CAD models: clear form shading and soft
  highlights on metal, with no colour cast.
- Only **Radiance `.hdr`** (RGBE, run-length encoded or flat) is supported as a file format. OpenEXR
  is not; convert such files to `.hdr` first. No HDR image is bundled with the library. Free CC0
  images are available from [Poly Haven](https://polyhaven.com/hdris) (download the `.hdr`
  version; 1k or 2k is plenty, since the image is resampled to 512 x 256).
- A later call replaces one that is still loading, and only the last call takes effect. A second
  call with the same source object or string only changes the options, without reloading.
- The Models panel of the built-in UI treats an opened or dropped `.hdr` file as the environment
  and shows the active one with a Clear button. `examples/models.html?env=studio` (or
  `?env=<url>`) sets one from the URL.
- Cost: the image is resampled and prepared on the CPU once per image (tens of ms for a 2k file),
  and uses about 1.4 MB of GPU memory (RGBA16F with mips). Shading adds one texture lookup and a
  short polynomial per pixel. With no environment set, the default shader runs unchanged.

### Edge display

`setEdges` draws thin dark lines along the real edges of what is on screen: creases where faces meet
at more than `creaseAngle`, silhouettes and occlusion edges, and the boundary between two touching
meshes. The diagonal of a flat quad never shows, and neither do the facets of finely tessellated
curved surfaces. Default off.

```ts
viewer.setEdges(true);                                                   // defaults
viewer.setEdges(true, { color: [0.1, 0.1, 0.1], opacity: 0.75, creaseAngle: 20 });
viewer.setEdges(false);
viewer.getEdges();                                // { color, opacity, creaseAngle } | null
new Viewer(canvas, { edges: true });              // or edges: { creaseAngle: 30 }
```

- Options: `color` (sRGB, default dark grey), `opacity` (0..1, default 0.75), `creaseAngle`
  (degrees, default 20, the same as the snapping default `edgeAngle`).
- Lines are found in screen space while the image is presented, from the depth, a face-normal and
  the id buffer, so the cost does not depend on the triangle count. Lines are about one device
  pixel wide at any pixel ratio, with a soft second pixel against staircasing. They follow the
  progressive image: a partly drawn image has lines for what is drawn so far.
- Switching edges on or off redraws the image; changing colour, opacity or angle only re-composites
  it. Selection tint applies under the lines, the selection outline over them.
- Transparent objects get lines on their nearest surface, which hides the lines of what is behind
  them. Ghosted objects get no lines. In very dense, distant views (a whole factory zoomed out)
  the lines can cover much of the image.
- Cost while on: a 2-byte-per-pixel render target (4 MB at 1920x1080) written by the scene passes,
  and about 0.2 ms more GPU time per presented frame at 1600x900 on an RTX 2000 Ada laptop GPU.
  While off, nothing extra is allocated or run. The built-in UI's Settings panel has a **Show
  edges** switch; `examples/models.html?edges=1` starts with it on, `examples/stress.html` has an
  edges checkbox.

### Selection x-ray

`setSelectionXray` draws the border of the selection on top of everything, so a selection stays
visible through the walls, floors and equipment in front of it. The line follows the silhouette of
the selected objects against everything that is not selected, hidden parts and holes included, but
not the boundaries between selected objects nor the creases and edges inside them. It is found on
a second image that holds only the selected objects. Default off, and independent of `setEdges`.

```ts
viewer.setSelectionXray(true);                                           // defaults
viewer.setSelectionXray(true, { color: [1, 0.62, 0.1], opacity: 1, width: 2 });
viewer.setSelectionXray(false);
viewer.getSelectionXray();                        // { color, opacity, width } | null
new Viewer(canvas, { selectionXray: true });      // or selectionXray: { color: [0, 1, 0] }
```

- Options: `color` (sRGB, default the selection outline colour, orange), `opacity` (0..1, default
  1), `width` (line width in CSS pixels, 1..8, default 2; the line straddles the border, half on
  each side).
- The x-ray lines replace the selection outline while they are on, so the selection has one
  border in the chosen colour; the selection tint stays and the lines are drawn over it.
- Cost while on and something is selected: an id + depth target of its own (8 bytes per pixel,
  16 MB at 1920x1080) and, whenever the view or the selection changes, one pass over the draw
  items that hold selected objects (a merged batch is drawn whole, its other objects are dropped
  in the vertex shader), plus one fullscreen pass when presenting. With nothing selected,
  or while off, nothing extra runs; switching it off frees the target. The built-in UI's Settings
  panel has a **Selected x-ray** switch; `examples/models.html?xray=1` starts with it on.

### Ghost hidden

`setGhostHidden` shows the objects hidden with `setVisible(false)` or `isolate(ids, true)` faintly,
like ghosted ones, instead of not at all, so what was hidden stays in context. Default off.

```ts
viewer.setGhostHidden(true);
viewer.getGhostHidden();                          // boolean
new Viewer(canvas, { ghostHidden: true });
```

- The visibility state is untouched: `setVisible(true)`, `showAll` and `isolate` work as before,
  and switching the mode off hides the objects again. Hidden objects stay unpickable and get no
  selection tint, outline or edge lines, like ghosted ones; the selection x-ray ignores them.
- Cost while on and something is hidden: one more blended pass over the draw items per image (the
  vertex shader drops everything that is not hidden), and the draw items whose objects are all
  hidden come back into the draw list. Nothing extra runs while off or while nothing is hidden.
  The built-in UI's Settings panel has a **Ghost hidden** switch; `examples/models.html?ghost=1`
  starts with it on.

### Stats

`viewer.stats` gives `fps`, `frameMs` (CPU), `gpuMs` (GPU time of the scene passes, when the browser
exposes timer queries), `meshes`, `triangles`, `drawItems`, `drawCalls`, `trianglesDrawn`, `progress`
(0..1 of the current image) and `gpuMemoryBytes`.

### Screenshots

`viewer.getScreenshot(width, height, options?)` renders the scene as it is now (camera, selection,
colours, edges, x-ray, section planes, environment) at `width` x `height` pixels and resolves with
the encoded image (`options.type`: `'image/png'` by default, `'image/jpeg'` or `'image/webp'`,
with `options.quality` in 0..1 for the lossy ones). The aspect ratio of the image is
`width / height`: the vertical field of view is kept, so a wider image shows more at the sides.
The image is rendered synchronously in full (nothing is dropped for the frame budget; the pixel
culling threshold applies to image pixels, so a large image shows more detail than the canvas),
then encoded by the browser; the canvas image restarts afterwards. Both sides are integers from 1
to the GPU's texture size limit (RangeError otherwise, the message names the limit); an image
costs about 16 bytes per pixel of GPU memory while it is made (4000 x 3000: 190 MB) plus the
pixels in JS. `viewer.getScreenshotPixels(width, height)` gives the same image as raw pixels
(`{ width, height, data }`, an `ImageData` layout: sRGB RGBA, rows from the top), synchronously.
The built-in **Screenshot** plugin (below) wraps this in a panel.

```ts
const blob = await viewer.getScreenshot(4000, 3000);                   // a PNG
const jpeg = await viewer.getScreenshot(1920, 1080, { type: 'image/jpeg', quality: 0.9 });
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = 'view.png';
a.click();
const { width, height, data } = viewer.getScreenshotPixels(800, 600);  // Uint8ClampedArray, width * height * 4
```

## Loading models and federation

Loader plugins are registered explicitly, so only the formats you import are bundled. From
[models.ts](examples/models.ts):

```ts
const viewer = new Viewer($<HTMLCanvasElement>('c'), {
  up: params.get('up') === 'y' ? 'y' : 'z',
  loaders: [gltfLoader, objLoader, ifcLoader], // plugins are registered explicitly; only these are bundled
});
```

```ts
function load(input: string | File, files?: File[], x = 0): LoadTask {
  const task = viewer.load(input, {
    // a multi-file .gltf dropped together with its .bin files: resolve them by name
    resolve: files ? (uri) => files.find((f) => f.name === uri.split('/').pop()) : undefined,
    // placement: column-major matrix, here a shift by x along the x axis
    transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1],
  });
```

`load()` takes a URL, `File`/`Blob`, `ArrayBuffer` or `Uint8Array` and returns a `LoadTask`: a
promise of the `Model` with `abort()` and `onProgress()`. Content appears while it loads, and the
first model is framed automatically.

**Federation:** call `load` several times. Loads run concurrently and share the frame time. Each
model gets its own objectId range, so `hit.model` / `viewer.getModelOf(objectId)` tell which model
an object belongs to. The `transform` option above places a model (composed in float64, so
georeferenced coordinates keep their precision). The models page loads a URL list side by side
(`models.html?url=a.glb,b.glb&offset=160`):

```ts
(params.get('url') ?? '').split(',').filter(Boolean).forEach((url, k) => load(url, undefined, k * offset));
```

Each `Model` (see `src/loaders/types.ts`) has `stats`, `bounds`, a metadata `hierarchy` (node names,
parents, and per-node properties through `hierarchy.properties(node, inherited)`),
`getProperties(objectId)`, a searchable property index `properties` (see
[Properties and search](#properties-and-search)), and `setVisible`, `isolate`, `fitToView`,
`setTransform`, `unload`. `model.visible` is the model-level show / hide state: false after
`setVisible(false)`; true again after `setVisible(true)`, `isolate()`, `viewer.showAll()`, or a
`viewer.isolate(ids)` / `viewer.setVisible(ids, true)` that includes any of its objects; false after
a `viewer.isolate(ids, true)` that includes none. Hiding single objects and ghosting leave it alone.
The `visibility` event fires after each change. From [models.ts](examples/models.ts):

```ts
    row.append(
      vis,
      name,
      button('fit', () => m.fitToView(true)),
      button('isolate', () => m.isolate()),
      button('unload', () => m.unload()),
    );
```

The glTF plugin reads glTF 2.0 / GLB with `EXT_mesh_gpu_instancing` and `KHR_mesh_quantization`.
Textures are ignored. `createGltfLoader(options)` sets the objectId granularity and plugs in decoders
for compressed meshes. Node properties come from node `extras`, or from the `MK_property_table` root
extension that the MK Navisworks plugin writes: the distinct `[category, property]` keys and the
distinct values listed once in the JSON, and three integer accessors in the binary chunk (per node
the start of its rows, per row a key index and a value index). It is a fraction of the size of the
same data as `extras` and is read without building an object per node; see
[docs/MK_property_table.md](docs/MK_property_table.md).

The IFC plugin reads `.ifc` files (IFC2X3, IFC4, IFC4X3) with its own STEP reader and geometry
kernel, so it adds no dependency. It is built for speed over detail:

- One objectId per product (wall, beam, bolt group…); lengths are converted to metres; IFC is Z-up.
- The tree is project / site / building / storey / elements / parts. Each node's properties hold
  `Class`, `GlobalId`, `Name`, `ObjectType`, `Tag`, `TypeName`, `Material` and the property and
  quantity sets, searchable as `Pset_WallCommon.FireRating` and so on.
- Repeated parts (IfcMappedItem) are triangulated once and drawn instanced.
- Bolts are drawn as a hexagonal head, shank and nut, all instances of one shared geometry.
- Circles get as many segments as keep them within 1 mm, at most `circleSegments`.
- Half-space clips (cut beam ends, mitres) and openings in walls are applied. Other boolean cuts
  (bolt holes, chamfers, copes) are skipped unless `solidCuts` is on.

```ts
const viewer = new Viewer(canvas, { up: 'z', loaders: [createIfcLoader({ solidCuts: true, simplifyBolts: false })] });
```

| option | default | |
| --- | --- | --- |
| `circleSegments` | 24 | most segments of a full circle |
| `simplifyBolts` | true | hexagonal head / shank / nut, one shared geometry |
| `solidCuts` | false | subtract solids in boolean differences |
| `openings` | true | cut IfcOpeningElements from their hosts |
| `spaces` | false | draw IfcSpace volumes |
| `properties` | true | read property and quantity sets |

A 16 MB Tekla Structures export (13,430 products, 10,758 bolts) loads in 1.2 s to 1.04M triangles
(desktop Chrome, NVIDIA RTX 2000 Ada).

### Properties and search

Every node of a model's hierarchy can carry properties: plain key / value pairs. The glTF plugin
takes them from the `extras` object of each node, group nodes included, or from the
`MK_property_table` extension when the file has one (MK Navisworks exports): there each node's
properties read as `{ [category]: { [property]: value } }`, exactly as the same data in `extras`
would, and are searched under the keys `Category.Property`. Exports from plant and BIM
tools (Navisworks, PCF converters) usually put the data on the groups (an isometric, a spool) and
leave the mesh leaves bare, so a lookup can include the ancestors:

```ts
const node = model.hierarchy.nodeOfObject(objectId);
model.hierarchy.properties(node);       // the node's own properties, or undefined
model.hierarchy.properties(node, true); // merged with all its ancestors', nearer nodes winning
```

Each model indexes its properties for search (`model.properties`). The index is built on the first
query; `model.properties.build()` builds it up front and returns the time it took. To see what
there is to search:

```ts
model.properties.keys();          // [{ key, count: nodes with it, distinct: values, numeric }, ...]
model.properties.values('Spool'); // the distinct values, sorted case-insensitively
viewer.propertyKeys();            // the keys of all loaded models, merged
```

A query names one `key` and selects values in one of five ways. The result holds the matching
nodes and the `objectIds` of everything below them, ascending and without duplicates:

```ts
// one value
const r = model.properties.find({ key: 'Category', equals: 'FABRICATION' });

// a range of values by prefix
model.properties.find({ key: 'Spool', startsWith: 'P-101-' });

// a regular expression (string or RegExp; not anchored, so ^ and $ pin it to the whole value)
model.properties.find({ key: 'Spool', matches: '^P-10[1-3]-.*-0[0-9]$' });

// a numeric range, inclusive (either bound may be left out; non-numeric values never match)
model.properties.find({ key: 'Weight', min: 100, max: 500 });
```

The fifth form, `in`, takes a whole list of values: a spreadsheet column of thousands of spool
names, say. It is answered in one pass, not one lookup per value, and `hits[i]` counts the nodes
that matched value `i`, so the values that were not found fall out directly:

```ts
const names: string[] = column; // e.g. 3,000 spool names pasted from Excel
const r = model.properties.find({ key: 'Spool', in: names });
const missing = names.filter((_, i) => r.hits![i] === 0);
```

`viewer.findObjects(query)` runs the same query over every loaded model and merges the results:
`objectIds` of all models together, `hits` summed over the models, and `matches` with each model's
own result. The `objectIds` go straight into the per-object calls:

```ts
const { objectIds, hits } = viewer.findObjects({ key: 'Spool', in: names });
viewer.select(objectIds);
// what a click selects: by default the clicked object; a resolver maps it to a group (its spool,
// its parent node, ...), which a plain click selects and Ctrl / Shift + click adds or removes whole
viewer.setSelectionResolver((hit) => hit.model?.properties.objectsUnder(hit.model.hierarchy.parent(hit.model.hierarchy.nodeOfObject(hit.objectId))) ?? null);
viewer.setSelectionResolver(null); // back to the object itself
viewer.isolate(objectIds);
viewer.setColor(objectIds, [1, 0.5, 0]);
viewer.fitToView(objectIds, true);
```

Results are sorted id lists, so `sortedIntersection` (AND), `sortedUnion` (OR) and
`sortedDifference` (NOT) combine them:

```ts
import { sortedDifference, sortedIntersection } from 'mk-viewer';

const fab = viewer.findObjects({ key: 'Category', equals: 'FABRICATION' }).objectIds;
const heavy = viewer.findObjects({ key: 'Weight', min: 100 }).objectIds;
viewer.select(sortedIntersection(fab, heavy)); // fabrication items weighing 100 or more
viewer.isolate(sortedDifference(fab, heavy));  // the lighter ones
```

Matching rules:

- Values are compared as trimmed text, ignoring case; `caseSensitive: true` turns case on. A
  `matches` string is compiled with the `i` flag unless `caseSensitive`; a `RegExp` keeps its own
  flags. An invalid pattern throws a `SyntaxError`.
- Numbers are matched by their text: `{ equals: 12 }` finds the stored value `12` or `'12'`.
- Node names are indexed under the key `name`: `{ key: 'name', startsWith: 'Pump' }`.
- Nested objects become dotted keys (`{ Pipe: { DN: 50 } }` is searched as `Pipe.DN`); every element
  of an array is a value of its own.
- A node matches by its *own* properties; the result is the node and its whole subtree, so a match
  on a spool group returns all the pipe pieces below it.

## Writing a loader plugin

A plugin is an object with a `name`, `extensions`, an optional `canLoad` sniffer and an async
`load(source, ctx)` that builds the model through the `LoadContext` it gets. The context records what
the plugin creates, so `unload()`, abort and failure clean up by themselves. It also converts the up
axis, applies the user's placement, hands out objectIds and stores names and properties. The
complete example is [`examples/blox-loader.ts`](examples/blox-loader.ts) (a made-up text format,
~60 lines), registered like this in [custom-loader.ts](examples/custom-loader.ts):

```ts
viewer.registerLoader(bloxLoader);
```

The core of its loop:

```ts
        const objectId = ctx.allocObjectIds(1); // scene-unique id for picking / selection
        ctx.addMesh({
          geometry: unitBox,
          material,
          objectId,
          transform: [n[3], 0, 0, 0, 0, n[4], 0, 0, 0, 0, n[5], 0, n[0], n[1], n[2], 1], // model-local
        });
        ctx.hierarchy.addNode(root, name, objectId); // name shown on pick, part of model.hierarchy
```

The contract, the detection rules and a do/don't list are in
[`src/loaders/README.md`](src/loaders/README.md).

## Viewer plugins and the measurement tool

Two kinds of plugins, not to be confused:

| | loader plugin | viewer plugin |
| --- | --- | --- |
| purpose | read a file format in `viewer.load()` | add behaviour and UI: tools, overlays, buttons |
| registered with | `loaders: [...]`, `registerLoader()` | `plugins: [...]`, `viewer.use()` |
| lifetime | one load | the viewer's lifetime |
| guide | [`src/loaders/README.md`](src/loaders/README.md) | [`docs/PLUGIN_API.md`](docs/PLUGIN_API.md) |

A viewer plugin is `{ name, install(context) }`; `install` gets the `ViewerApi` (plus a shared
overlay layer and context menu entries owned by the plugin) and returns the plugin's own API,
optionally with a `ui(ui)` hook (called when the built-in UI exists) and `dispose()`.
`viewer.removePlugin(name)` uninstalls one. Applications register plugins at startup, as
[examples/models.ts](examples/models.ts) does:

```ts
const viewer = new Viewer(canvas, {
  loaders: [gltfLoader, objLoader, ifcLoader], // loader plugins (file formats) are registered explicitly
  // viewer plugins (tools, UI): installed in this order; their toolbar buttons appear with the UI
  // colorPlugin adds "Change colour" (a submenu of named colours) and "Reset colour" to the right-click menu
  // statusPlugin adds the "Status" button: a legend of pasted Tag / Status / State / Colour rows
  // setsPlugin adds the "Sets" button: saved property searches (a key and pasted values)
  // selectionPlugin adds the "Selection" button: the selection level and Parent / Child / Leaf / Sibling
  // screenshotPlugin adds the "Screenshot" button: the view rendered at a chosen size, opened in a new tab
  // cameraPlugin adds the "Camera" button: projection, field of view, standard views, navigation speeds
  plugins: [measurePlugin({ decimals: 3 }), sectionPlugin(), colorPlugin(), statusPlugin(), setsPlugin(), selectionPlugin(), screenshotPlugin(), cameraPlugin()],
});
```

**Writing your own:** [`docs/PLUGIN_API.md`](docs/PLUGIN_API.md) describes the lifecycle, everything a
plugin can use (events, picking, snapping, tools, overlays, the context menu, colour overrides, the
built-in UI) and the rules, with the colour plugin as a worked example.

```ts
const measure = viewer.getPlugin<MeasurePlugin>('measure')!; // the plugin's own API
```

Tools take over clicks with `viewer.setTool(tool)`: clicks go to the tool instead of selecting,
double click does not zoom, camera navigation keeps working, Escape leaves. `sectionPlugin` is a
small third-party example in [examples/section-plugin.ts](examples/section-plugin.ts) written
against the public exports only.

**Measurement** (`measurePlugin`): the **Measure** toolbar button (or `measure.activate()`) turns
the tool on. Moving over the model shows a magnet marker (square: vertex, diamond: feature edge,
which is highlighted, circle: surface). Click the start point, a rubber band shows the live
distance, click the end point; the line and a label with the distance and the axis deltas stay on
screen, drawn on top of the model. Escape or a right click drops a started measurement; a second
Escape leaves the tool. The right-click menu gets **Clear measurements**. On touch, tap the two
points (the magnet is larger). Headless: `measure.add(a, b)`, `measure.measurements`,
`remove(id)`, `clear()`, `on('created', fn)`. Options: `unit`, `decimals`, `format`, `deltas`,
`snapRadius`, `edgeAngle`, `color`. Measurements are in world coordinates: they stay when models
are hidden or unloaded and do not follow `model.setTransform`.

**Colour** (`colorPlugin`): right-click an object, open **Change colour** and pick one of the named
colours (Red, Orange, Yellow, Green, Cyan, Blue, Purple, Magenta, Grey, White, each with a swatch) to
colour it (and everything else selected); **Reset colour** restores the material colour of the
selected objects, or removes every colour override (`viewer.clearColors()`, also those set by the
application) when no coloured object is selected. Headless: `apply(ids?, color?)`, `reset(ids?)`,
`colors`. Options: `colors` (your own `{ label, color }` palette; `DEFAULT_COLORS`, the library's
default colour set, is the built-in one), `color` (the default of `apply()`), `label`, `resetLabel`
(null: no reset entry), `order`,
`name`. The colours are ordinary `setColor` overrides and stay when the plugin is removed.

**Status** (`statusPlugin`): the **Status** toolbar button opens a legend of statuses and states
built from pasted rows or dropped CSV files, matched against the loaded models. One row per line:
`Tag  Status  State  Colour`, tab separated (a spreadsheet paste), else semicolon or comma
separated (a CSV file, either locale; cells may be double-quoted). The separator is detected once
for the whole text; spaces never separate columns, so a text without any separator is a list of
tags (`CMPUBB #2` stays one tag). Columns beyond the fourth are ignored, and a first line starting
with `Tag` is a header and is skipped. Only the tag is mandatory: the status defaults to `Default`, the state to the tag, the
colour to `#DDDDDD`. A `.csv`, `.tsv` or `.txt` file of such rows can be dropped on the viewer or
on the panel, or opened with the panel's **Open…** button; its rows without a status go under a
status named after the file (`Erection.csv` → `Erection`), so a file per status with one tag per
line is enough. A colour is `#rgb` / `#rrggbb` (the `#` optional, case-insensitive) or a name
(`red`, `green`, `blue`, `yellow`, `magenta`, `cyan`, `pink`, `lime`, `coral`, `gray`, `white`,
`black`, `maroon`, ...; the whole list is the exported `NAMED_COLORS`); an unknown colour gets the
default and is reported. Tags are matched against the hierarchy node names, case-insensitive (the
`key` option matches another property key instead); a tag that matches a group node matches its
whole subtree. Rows added later merge into the legend: a new status or state is created, a known
one receives the tags, a later row with a colour other than the default recolours its state, and a
tag listed under two states belongs to both (when both are coloured, the one applied later wins).
Matching is asynchronous, one state per task, so the legend shows at once with pending counts and
fills in; it runs again when a model is loaded or unloaded. In the panel: paste the rows and click
**Add**; every status is a collapsible row with a checkbox, its object count and three icons: an
arrow that selects the objects of all its states (Shift + click adds them to the selection), an eye
that shows only those objects and hides the rest, and a trash icon that removes the status (and its
colours); unfolded, it lists its states with a colour swatch and the number of
matched objects, and clicking a state selects them (Shift + click adds them to the current
selection). **Colour** colours the objects of every checked
status by state, **Isolate** shows only those same objects and hides the rest (the toolbar's
**Show all** undoes it), **Reset** removes the colours, **Fit** frames the selected objects (the
`F` key does the same anywhere over the canvas), **Clear** removes every status. Headless:
`add(text | rows, { defaultStatus? })` (returns `{ rows, invalidColors }`; nothing is matched
synchronously), `await addFile(file)`, `await resolve()`, `statuses`, `objectIdsOf(status, state?)`,
`select(status, state?, add?)` (`add`: union with the current selection), `applyColors(statuses?)`
(default: the checked ones),
`isolate(statuses?, hideOthers = true)` (same default), `resetColors(statuses?)` (default: all), `remove(status)`, `clear()`, `setChecked(status, checked)`,
`on('changed', fn)`; `parseStatusRows(text, { defaultStatus? })`, `parseColor(text)` and
`isStatusFile(name)` are exported as well. Options: `key`, `label`, `ui`
(false: no button and no panel), `name`. The colours are `setColor` overrides; removing a status or
the plugin removes them.

```ts
const status = viewer.getPlugin<StatusPlugin>('status')!;
status.add('304-SP001\tErection\tFab\tyellow\n440-SP003\tErection\tErected\t#00ff00');
await status.resolve();            // matched against every loaded model
status.select('Erection', 'Fab');  // the objects of one state
status.applyColors(['Erection']);  // colour every state of the status
```

**Sets** (`setsPlugin`): the **Sets** toolbar button opens a list of saved property searches. Choose
a property key (every key of the loaded models, `name` for the node names), type or paste the
values (one per line, a spreadsheet column, or comma / semicolon separated) and click **Add**
(Ctrl+Enter in the box does the same): the values are looked up under the key with
`viewer.findObjects`, case-insensitive, and the result becomes a row `Batch = 140` or
`Batch in 12 values` with its object count. A value that matches a group node matches its whole
subtree. Clicking a row selects its objects (Shift + click adds them to the selection); the row's
icons select, show only those objects (hiding the rest; **Show all** undoes it) or remove the set,
and values no model has are listed under the row. **Fit** frames the selection, **Clear** removes
every set. A set keeps its query, not its result: matching is asynchronous, one set per task, and
runs again when a model is loaded or unloaded. No colours are involved. Headless: `add(key, text |
values)` (returns the set or null), `await resolve()`, `sets`, `objectIdsOf(id)`,
`missingValuesOf(id)`, `select(id, add?)`, `isolate(ids?, hideOthers = true)` (default: all sets),
`remove(id)`, `clear()`, `on('changed', fn)`; `parseSetValues(text)` is exported as well. Options:
`label`, `ui` (false: no button and no panel), `name`.

```ts
const sets = viewer.getPlugin<SetsPlugin>('sets')!;
const batch = sets.add('Batch', '140')!;   // or '140\n141\n142', or ['140', 141]
await sets.resolve();                      // matched against every loaded model
sets.select(batch.id);                     // the objects whose Batch is 140
sets.missingValuesOf(batch.id);            // values no model has
```

**Selection** (`selectionPlugin`): the **Selection** toolbar button opens a small panel that manages
the selection through the model hierarchy. *Click selects* is the selection level: one button per
level, the lit one applies to the next click. A level is the clicked object itself, an ancestor a
fixed number of steps up (`up: 1` the parent, `up: Infinity` the top node just below the model
root) or the nearest ancestor carrying a property (`key: 'Spool'`; when no ancestor has it, the
object itself), and a click selects everything under that node. Ctrl / Shift + click adds the
group, or removes it when all of it was selected, and the right-click menu acts at the same level.
The defaults are Object, Parent and Top; the models example adds Spool and Iso for the PCF-derived
spool models. *Selected nodes* shows the selection as nodes, following where it came from: a click
gives its level node (the spool, at spool level), a click in the model tree the clicked rows, and
anything else (Search, Sets, Status, `viewer.select`) the topmost nodes whose subtree is entirely
selected; shown with the object and node counts and the first names. *Select* moves the
selection through the tree: **Parent** selects the parents of the selected nodes, **Child** their
children one level down (the spools of the selected isos; again: their idents), **Leaf** the
objects under them as their own nodes (the idents of a spool or of a whole iso at once: the same
objects, read as leaves) and **Sibling** all children of their parents, so a few parts become their
whole spools, and a spool its neighbours. The tree is whatever the model has; isos, spools and
idents are one example. The nodes an action produced stay
the selected nodes until the selection is changed from elsewhere. The model tree highlights these
same nodes while the plugin is installed. Headless: `levels`, `level`, `setLevel(i)`, `resolve(objectId)`, `nodes`, `parent()`,
`child()`, `leaf()`, `sibling()`, `on('changed', fn)`; `levelNode(model, node, level)` and `DEFAULT_LEVELS`
are exported as well. Options: `levels` (`{ label, up?, key? }`), `level` (the initial index),
`label`, `ui`, `name`. The plugin installs itself as the viewer's selection resolver (see
`setSelectionResolver` below) and removes itself when removed.

```ts
const viewer = new Viewer(canvas, {
  plugins: [selectionPlugin({ levels: [{ label: 'Object' }, { label: 'Spool', key: 'Spool' }, { label: 'Iso', key: 'Spools' }] })],
});
const sel = viewer.getPlugin<SelectionPlugin>('selection')!;
sel.setLevel(1);   // clicks now select whole spools
sel.parent();      // the selection grows to the parents of its selected nodes
```

**Screenshot** (`screenshotPlugin`): the **Screenshot** toolbar button opens a small panel with a
width and a height in pixels (4000 x 3000 to start with) and a **Screenshot** button that renders
the current view at that size with `viewer.getScreenshot` (see *Screenshots* above) and opens the
image in a new browser tab; the line under the button shows the progress, then the size, the file
size and the time taken, or the error (a size beyond the GPU limit, for instance). The tab is
opened on the click, before the render, so that popup blockers let it through; when the browser
blocks it anyway the panel shows an **Open screenshot** link instead. Headless: `width` and
`height` (the current size; the panel's inputs follow them), `capture(width?, height?)`
(`viewer.getScreenshot` with the plugin's type and quality, resolves with the blob) and
`open(width?, height?)` (capture, then show it in a new tab; rejects without a window). Options:
`width`, `height` (positive integers), `type` (`'image/png'` by default), `quality`, `label`, `ui`
(false: no button and no panel), `name`.

```ts
const shot = viewer.getPlugin<ScreenshotPlugin>('screenshot')!;
const blob = await shot.capture(1920, 1080);   // the encoded image, nothing opened
await shot.open();                             // the panel's size, in a new tab
```

**Camera** (`cameraPlugin`): the **Camera** toolbar button opens a panel over the camera API (see
*Camera* above): **Perspective** / **Orthographic**; a **Field of view** slider (10 to 120 degrees,
disabled while orthographic, the framing is kept); the standard views **Top**, **Front**, **Left**,
**Iso**, **Bottom**, **Back**, **Right** and **Fit**; the navigation sliders **Orbit**, **Pan**,
**Zoom** and **Walk speed** (1/4 to 4 times the default) and **Animation** (0 to 1500 ms); and
**Reset**, which restores the projection, field of view and navigation settings the viewer had when
the plugin was installed. Projection and field of view follow the `camera` event and the sliders the
`navigation` event, so changes from code and the `Q` / `Z` keys show while the panel is open. Headless: `projection`, `fovDegrees`, `defaults` and
`reset(animate?)`. Options: `minFov`, `maxFov` (the slider's range in degrees), `label`, `ui`, `name`.

```ts
const camera = viewer.getPlugin<CameraPlugin>('camera')!;
camera.projection = 'orthographic';
camera.fovDegrees = 30;   // viewer.setFieldOfView(30 * PI / 180)
camera.reset();
```

## Controls

| action | mouse / pen | touch |
| --- | --- | --- |
| orbit | left drag | one finger drag |
| pan | right or middle drag, shift + left drag | two finger drag |
| zoom | wheel (toward the cursor) | pinch (about the fingers' midpoint) |
| select | click (ctrl / shift + click toggles) | tap |
| clear selection | click on the background | tap on the background |
| zoom to object (3x its size away, becomes the orbit centre) | double click | double tap |
| hover highlight | move | (none) |

Keyboard: `W` / `S` move the camera forward / backward along the view direction, `A` / `D` shift it
left / right, `E` / `C` move it up / down along the world up axis; hold `Shift` to move four times faster.
`Q` / `Z` make this movement 10% faster / slower per press (the `moveSpeed` navigation setting, also the
Camera panel's **Walk speed**). Speed follows the zoom level (the distance to
the orbit centre). The keys are read by physical position, so they work on any keyboard layout, and
only while the pointer is over the canvas or the canvas has focus. `F` frames the selection (the whole
scene when nothing is selected), under the same condition.

Moving with the keys switches to first-person mode: a left drag then looks around from where the
camera stands instead of orbiting. Double click an object (or fit the view) to orbit again, around that object.

The canvas gets `touch-action: none`, so the page does not scroll or zoom under the viewer. Your page
should still use a viewport meta tag and keep its own controls finger-sized (see
`examples/shared.css`). `new Viewer(canvas, { controls: false })` turns the built-in controls off.

## Built-in toolbar and model tree

The viewer itself draws no UI. `createViewerUi` adds an optional overlay on the canvas: a toolbar at
the bottom centre and the panels it opens (model tree, models, properties, search, settings).

```ts
import { Viewer, createViewerUi, gltfLoader } from 'mk-viewer';

const viewer = new Viewer(canvas, { loaders: [gltfLoader] });
const ui = createViewerUi(viewer);
ui.addButton({ label: 'Top', title: 'Top view', onClick: () => { /* your action */ } });
```

- **Tree** opens the node structure of every loaded model as the file defines it, with a filter by
  node name (case-insensitive; matches are shown with the path leading to them).
- Clicking a node selects its objects, including everything below it, and zooms the camera to them
  the same way a double click on an object does. Clicking a model row frames the model.
- Shift + click (or ctrl / cmd + click) on a node adds it to the selection, or removes it when it
  is already in; the camera then frames everything selected.
- Three buttons under the filter move the highlighted nodes through the tree: the up arrow selects
  their parents, the down arrow their children and the plus all their siblings (the nodes themselves
  included; for a root node, the roots of its model). The objects under the new nodes become the
  selection and the first node is revealed; the camera stays. In a mixed selection a node without a
  parent (up) or without children (down) stays selected; a button with nothing to do is disabled. From
  code: `ui.hierarchy.selectParents()`, `selectChildren()` and `selectSiblings()`. They work with and
  without the selection plugin.
- Selecting objects on the canvas highlights their nodes and reveals the first one in the open tree.
- Each model row has an eye button on the right that shows / hides the whole model
  (`model.setVisible`); hidden models' rows are dimmed. The eye follows `model.visible`, re-read on
  the viewer's `visibility` event, so it stays in step with the Models panel, code, **Show all**
  (which shows every model again) and isolation: `model.isolate()` and an isolate that includes any
  of a model's objects show it; an isolate that hides the rest (`isolate(ids, true)`, **Hide
  unselected**) closes the eye of every model without isolated objects; ghosting (`isolate(ids)`)
  keeps eyes as they are. Hiding single objects (**Hide selected**) leaves the eye open.
  A click on the eye only toggles visibility: it does not select, frame or expand. It is a
  `<button>` with `aria-pressed` (true while shown) and the title Hide / Show, and stays usable while
  the name filter is active.
- `ui.hierarchy.addGroup(group)` adds a top-level group of your own nodes that belong to no model,
  e.g. objects you draw yourself (see [Host groups in the model tree](#host-groups-in-the-model-tree)).
  With `visible()` and `setVisible(on)` its header gets the same eye.
- **Models** opens the models panel: open files (or drop them on the canvas), follow running loads
  with a cancel button, and show / hide, fit, isolate or unload each model. `ui.models.footer` is an
  empty container for your own content, and `ui.models.showError(text)` reports a failed load.
- **Properties** opens the properties panel: the selected object's model, node name and the node's
  properties merged with those of every node above it (`hierarchy.properties(node, true)`), since
  exports such as Navisworks or PCF keep the data on the isometric and spool groups; with several
  objects selected it shows the first. Nested property objects (glTF `extras` categories, IFC
  property sets) are shown as a collapsible group header per top-level object with one row per
  property, deeper levels as dotted keys (`Sub.Prop`, as the search index names them); arrays of
  values are joined with `, `.
- **Search** opens the search panel, a search over the property index (`viewer.findObjects`): pick
  a key (the keys of all loaded models, plus `name` for node names) and a mode: **equals**, **list**
  (paste one value per line, e.g. thousands of spool names from a spreadsheet; Ctrl+Enter runs it),
  **starts with**, **regex** (a JavaScript regular expression, case-insensitive, unanchored: `^` and
  `$` pin it to the whole value) or **range** (min / max). **Find** (or Enter) reports "N of M values found, K
  objects" for a list, with the values that were not found in a collapsible list and a **Copy
  missing** button (one per line), or "K objects in N nodes" otherwise. **Select**, **Isolate**,
  **Fit**, **Colour** (with a dropdown of the default colour set, `DEFAULT_COLORS`) and **Clear colour** act on the result.
  `ui.search.find(query)` runs a search from code and shows it in the panel; `ui.search.resultIds`
  is the last result.
- **Settings** opens the settings panel: switches for **Show edges** (`setEdges`), **Selected
  x-ray** (`setSelectionXray`) and **Ghost hidden** (`setGhostHidden`), and the **X-ray colour**
  swatches (Default plus the colour plugin's default set, `DEFAULT_COLORS`) that pick the colour of
  the selected x-ray lines and turn the x-ray on. A switch turned off and on again keeps the
  options the setting had, including the chosen colour.
  The rows re-read their state when the panel opens, so settings changed from code show right.
  `ui.settings.addToggle({ label, title, get, set })` adds a switch for a setting of your own and
  `ui.settings.addColors({ label, title, colors, get, set })` a row of colour swatches (the one
  equal to `get()` is marked); both return a function that removes the row.
  `ui.settings.refresh()` re-reads every row.
- All panels are `.mkv-panel` windows: drag the header to move them, and the grip in the footer's
  corner to resize them; they stay inside the canvas. `new Panel(ui.element, { title, dock, height,
  resizable })` creates more of them for your own content.
- **Fit** frames the whole scene; **Show all** clears selection, hiding and isolation.
- A right click on the canvas (long press on touch, where the browser reports one) opens a menu
  with **Hide selected**, **Hide unselected**, **Show all**, **Properties** (opens the properties
  panel) and the entries of viewer plugins.
  The entries act on the selection, or on the object under the pointer when nothing is selected;
  a right click never changes the selection, so select first and right-click anywhere. A
  right-button drag still pans. The menu closes on a click outside it, Escape, wheel, scrolling and
  camera movement. Entries are collected by the viewer, so they exist with or without this UI:
  `viewer.addContextMenuItem({ label, onClick: (c) => ..., enabled?, visible?, order?, color? })`
  (the callbacks get the selection, the object under the pointer and the position; `color` draws
  a swatch), `{ label, items: [...] }` for a submenu that opens on hover or click, or the shorter
  `ui.addMenuItem({ label, onClick: (selection) => ... })`. To draw your own menu, handle the
  `contextMenu` event and call `req.preventDefault()`.
- `ui.addToggle({ label, onClick })` adds an on / off toolbar button whose state you set
  (`toggle.on = true`). Viewer plugins add their buttons through their `ui(ui)` hook, so they
  appear whether the UI is created before or after the plugin is installed.

Rows are virtualised, so trees with hundreds of thousands of nodes stay responsive. The styles are
injected under the `mkv-` class prefix; `ui.dispose()` removes everything.

### Host groups in the model tree

The tree can also show nodes the host provides: a group header (after the loaded models, also when
no model is loaded) with your nodes below it, each with an optional coloured badge dot. The tree
only draws them and reports clicks; it never changes the viewer's selection for them.

```ts
import type { VirtualTreeNode } from 'mk-viewer';

const listeners = new Set<() => void>();
const remove = ui.hierarchy.addGroup({
  id: 'scaffolds',
  label: 'Scaffolds',
  icon: '▦',                  // optional short text before the label
  order: 0,                   // groups sort by order; a negative order puts the group before the models
  children: (): VirtualTreeNode[] => scaffolds.map((s) => ({
    id: s.id,                 // unique in the group: expansion and highlight state follow the id
    label: s.name,
    children: s.floors.map((f) => ({
      id: `${s.id}/${f.level}`,
      label: `Floor ${f.level}`,
      badge: { color: f.ok ? '#34a853' : '#ea4335', title: f.ok ? 'released' : 'blocked' },
    })),
  })),
  onClick: (node, { additive }) => selectMyObjects(node.id, additive), // your selection, framing ...
  onDoubleClick: (node) => frameMyObject(node.id),
  onHeaderClick: () => {},
  onChanged: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
  // optional: an eye on the header (both functions, or neither)
  visible: () => scaffoldsShown,
  setVisible: (on) => showMyScaffolds(on),
});
// your data changed: call the listeners (or ui.hierarchy.refreshGroups('scaffolds'))
listeners.forEach((l) => l());
// mirror your selection in the tree; the first node is revealed (reveal: false to skip)
ui.hierarchy.setGroupSelection('scaffolds', ['s1/2']);
```

- `children()` is read when the group is added and on every refresh: `refreshGroups(id?)`, or the
  listener the tree passes to `onChanged`. Expanded nodes and highlighted nodes are kept by node id.
- A click on a node calls `onClick(node, { additive, event })` (`additive`: Shift, Ctrl or Cmd was
  held); a click on its caret only expands it. A click on the header expands / collapses the group
  and then calls `onHeaderClick`. Callback errors are logged, not thrown.
- With `visible()` and `setVisible(on)` the header gets an eye button (groups without them have
  none). A click calls `setVisible(!visible())` and re-reads `visible()`; it never expands,
  collapses or calls `onHeaderClick` / `onClick`. While `visible()` is false the header and its
  nodes are dimmed. `visible()` is re-read whenever the group refreshes (`onChanged`,
  `refreshGroups`) and on the viewer's `visibility` event, so a group that derives its state from
  viewer visibility follows **Show all** by itself; anything else that changes it, signal through
  `onChanged`. `ui.hierarchy.updateVisibility()` re-reads every eye. Errors in either callback are
  logged; a throwing `visible()` counts as shown.
- `setGroupSelection(groupId, nodeIds, { reveal })` highlights nodes like the nodes of a canvas
  selection and, with the tree open, expands to and scrolls to the first; `[]` clears them.
  `getGroupSelection(groupId)` reads them back and `revealGroupNode(groupId, nodeId)` only shows a
  node. Model nodes and virtual nodes are highlighted independently: clear yours when the viewer's
  selection takes over, if that is what you want.
- The name filter covers the group's nodes, showing the matches with the path to them.
- `addGroup` with an id already in use replaces that group in place. The function it returns (or
  `removeGroup(id)`) removes the group and unsubscribes `onChanged`.
- `examples/interaction.ts` lists the floors and tables of a building built from code this way,
  with an eye that shows / hides the whole building.

## How it stays fast

The viewer keeps no object per mesh. Scene state lives in flat typed arrays. Meshes are merged into
a few hundred **draw items**: geometry used many times is drawn instanced, and geometry used a few
times is copied into large shared buffers. Draw items in one buffer go out in one multi-draw call. A
bounding volume hierarchy over the draw items culls what is off screen or smaller than a couple of
pixels. Vertex data is compressed (16-bit positions, 2-byte normals).

Rendering is progressive and has a time budget. While the camera moves, each frame draws the
nearest and largest items first until the frame budget is spent, so the frame rate holds and small
far-away detail drops out. When the camera stops, the following frames add the rest until the image
is complete (`frameComplete`). Then the viewer stops rendering. The budget adapts to the measured GPU
and CPU time.

The budget is a minimum frame rate, `minFps`, 15 by default: a scene that the GPU can draw completely
at 15 fps or better is drawn completely on every moving frame, so nothing drops out and comes back.
Only a scene too heavy for that is cut to its most important part while moving. Raise `minFps` (up
to 60) for smoother motion at the price of detail dropping out on slower GPUs:

```ts
new Viewer(canvas, { minFps: 30 });
```

What you can do to benefit:

- **Reuse geometry.** Create a shape once and place it many times. Each extra placement then costs a
  ~100-byte per-mesh record instead of another copy of the vertices.
- **Add in bulk.** One `addMeshes` with a million matrices is far cheaper than a million `addMesh`
  calls. Meshes added in one frame are batched together anyway, but per-call overhead remains.
- **Share objectIds** for meshes that form one object, and use `{ first, count }` ranges for
  per-object calls on large sets.
- **Avoid per-frame churn of visibility, colour and isolation on huge scenes.** Each change is cheap
  to apply, but it restarts the progressive image. On a scene that takes many frames to complete you
  would only ever see the partial image. Selection and hover do not restart it.
- **Transparency costs more.** Transparent meshes are drawn in a second, blended pass. While the
  camera moves only the nearest ones that fit the budget are drawn, and an image containing them has
  to restart instead of continuing.
- Keep `pixelRatio` at its default (at most 2) on high-density screens. Fill cost grows with the
  pixel count.

## Performance

Measured with [`examples/stress.html`](examples/stress.html) (`?bench=1` or the Benchmark button;
the result is in `window.benchmark`) and the same camera path driven on the
[models](examples/models.html) page for FactoryDemo. The path is one orbit around the scene in
8 s, zooming in to 30 % of the distance half-way. The first 0.5 s is not counted.

**Conditions:** Chrome 154 headless (`--headless=new --use-angle=d3d11 --force_high_performance_gpu`),
WebGL renderer `ANGLE (NVIDIA, NVIDIA RTX 2000 Ada Generation Laptop GPU (0x000028B8) Direct3D11
vs_5_0 ps_5_0, D3D11)`, Intel Core i9-13900H, Windows 11. Canvas 1920x1080, device pixel ratio 1.
Each scene ran in a fresh browser. Headless Chrome paces `requestAnimationFrame` to 60 Hz (measured
60.5 Hz), so frame intervals can only show whether 60 fps was held, never more. The GPU and CPU
columns show the actual cost per frame against that 16.7 ms. GPU time comes from
`EXT_disjoint_timer_query_webgl2` and covers the scene passes, not the final compositing.
FactoryDemo is a 262 MB GLB (40,098 meshes, 9.46M triangles), served from localhost, so its load
time includes the transfer and parsing.

| scene | meshes / triangles | load (build) | first pixels | first complete image | frame interval while moving min / median / p95 | GPU ms median / p95 | CPU ms median / p95 | drawn while moving (median): items / calls / triangles | complete after stop | GPU memory | JS heap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stress 100k instanced + 100k unique | 200k / 2.4M | 561 ms | 741 ms | 826 ms | 16.4 / 16.7 / 16.8 | 3.1 / 6.8 | 0.2 / 0.4 | 90 / 46 / 2.07M | 16 ms | 146 MB | 221 MB |
| stress 1M instanced + 100k unique | 1.1M / 13.2M | 616 ms | 912 ms | 1.04 s | 16.3 / 16.7 / 16.8 | 4.2 / 4.6 | 0.3 / 0.5 | 237 / 193 / 4.12M | 34 ms | 314 MB | 492 MB |
| stress 3M instanced + 100k unique | 3.1M / 37.2M | 1.01 s | 1.68 s | 2.04 s | 16.4 / 16.7 / 16.8 | 3.2 / 4.4 | 0.4 / 0.8 | 176 / 134 / 2.75M | 67 ms | 514 MB | 816 MB |
| FactoryDemo.glb | 40k / 9.46M | 1.82 s | 531 ms | 1.84 s | 16.4 / 16.7 / 16.9 | 5.0 / 5.8 | 0.4 / 0.6 | 437 / 335 / 8.30M | 17 ms | 346 MB | 482 MB |
| FactoryDemo.glb loaded twice (federation) | 80k / 18.9M | 3.5 to 4.5 s | 868 ms | 4.58 s | 16.4 / 16.7 / 16.8 | 5.2 / 6.2 | 0.9 / 1.9 | 881 / 848 / 7.0M | 31 ms | 314 MB | 912 MB |

How to read it: 60 fps held in every case with the GPU at roughly a third of the frame. For the
stress scenes, "build" is the time of the JavaScript API calls that create the scene. JS heap was
read after a forced garbage collection. Two copies of FactoryDemo use less GPU memory than one: the
second copy reuses the geometry, which is then switched to instanced drawing and stored once. The
federation load time varied between 3.46 s and 4.49 s over two runs. While moving, the triangles
drawn are a subset of the scene. The rest is off screen or below 2 pixels (`cullPixelSize`). On this
GPU the frame budget almost never cut a frame short (6 of 480 frames in the 3M scene). The still
image uses a 0.5-pixel threshold.

These numbers come from one discrete laptop GPU. Integrated and mobile GPUs will be slower; the
renderer then drops more detail while moving and needs more frames to complete the image. Nothing
here was measured on a phone or tablet.

## Limitations and known issues

- **Large coordinates.** Coordinates around 1e7 (georeferenced) work: the scene is rendered relative
  to a float64 origin picked from the first mesh. Meshes far from that origin are shifted rigidly by
  float32 rounding: up to 1 mm within 1.6e4 units, 4 mm at 1e5, 31 mm at 1e6. Keep federated models
  within ~1e5 units of each other.
- **CPU memory.** The viewer keeps CPU copies of its GPU buffers (for compaction and WebGL context
  restore) plus about 160 bytes of state per mesh. For FactoryDemo that is 322 MB of the 482 MB JS
  heap. For 3 million meshes the heap is about 0.8 GB.
- **Transparent content restarts the image.** A progressive image that contains blended
  (transparent or ghosted) content cannot be continued after new content arrives, so it is redrawn
  from scratch.
- **Objects not yet drawn are not pickable.** Picking reads the GPU id buffer of the image on screen.
  While a heavy image is still being refined, small objects that are not drawn yet cannot be picked
  or hovered.
- **No textures, lines or points.** Triangles with per-material colour only. (Measurement lines are
  an HTML/SVG overlay, not rendered geometry.)
- **Snapping** works on the picked mesh only (a corner where two separate meshes meet snaps to the
  picked mesh's vertex), on the CPU copy of the quantized geometry (vertex positions are exact to
  1/65535 of the mesh's extent). Feature edges are found by matching quantized end points, so edges
  of separate meshes or of exporters' cracked tessellations are boundaries. Meshes with 50k+
  triangles get a spatial grid on their first snap (~80 ms for 1M triangles, ~15 MB, cached, 64 MB
  budget in total).
- **Environment lighting is approximate.** Reflections come from a box-filtered mip pyramid picked
  by roughness, not a GGX-prefiltered map, so blurred reflections are softer and less accurate in
  lobe shape than in an offline renderer. Diffuse light is order-2 SH (smooth, no sharp sun shadows),
  and there are no shadows or occlusion from the environment. Only Radiance `.hdr` files are read.
- **IFC geometry.** Extrusions, revolutions, swept disks (pipes), faceted and planar B-reps,
  triangulated and polygonal face sets, mapped items and CSG primitives are drawn. NURBS surfaces
  (curved faces of advanced B-reps), other sweeps along curves and B-spline curves (drawn as their
  control polygon) are not: skipped items are listed in `model.warnings`. Fillet radii of standard
  profiles are ignored. With `solidCuts`, and for openings, a subtracted solid must be an extrusion
  or convex; others are not cut. Grid placements and IFC4X3 alignment-based placements are not
  supported. Property values keep the file's units.
- **Compressed glTF.** Draco and meshopt compressed glTF files need a decoder plugged into
  `createGltfLoader({ primitiveDecoders })`. None is bundled (zero dependencies). Without one, the load
  fails with an error that names the missing extension.
- **Browser support.** WebGL2 is required, with `MAX_TEXTURE_SIZE` of at least 3072 (per-mesh data
  lives in a 3072-texel-wide texture). The constructor throws with a clear message otherwise.
  `WEBGL_multi_draw` and GPU timer queries are used when present. Tested in desktop Chrome
  (hardware and SwiftShader) with touch emulation. Safari, Firefox and real mobile devices have not
  been measured.
- The ES module build is not minified (310 kB, 89 kB gzipped); your bundler minifies it. The UMD
  build is minified (214 kB, 70 kB gzipped).

## Development

```sh
npm run dev        # Vite dev server: examples at http://localhost:5173/
npm test           # unit tests (Vitest, node)
npm run typecheck  # tsc --noEmit
npm run build      # dist/: ES module + UMD + source maps + d.ts
```

Architecture notes: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Viewer plugins:
[`docs/PLUGIN_API.md`](docs/PLUGIN_API.md). Loader plugins:
[`src/loaders/README.md`](src/loaders/README.md).

## License

MIT, see [LICENSE](LICENSE).
