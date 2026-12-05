# ExhibitBeam

ExhibitBeam is a browser workbench for aligning projection artwork on a flat exhibition wall. The built-in Orbits sample opens with two overlapping projectors and a stand that masks part of the west projector.

## Run

Use Node.js 22 or later. The app and the core tests have zero package dependencies.

```sh
npm start
npm test
```

Open http://127.0.0.1:4173. The optional `npm run test:browser` uses a locally installed Chromium browser. Set `CHROMIUM_BIN` if your executable has a different name or path. The browser test uses an isolated, temporary browser profile.

## Calibrate

1. Select a projector, then drag its four corner handles on the wall. Each corner has a numeric alternative in Control points. A move that would turn the projector inside out or cross the wall boundary is rejected. Escape cancels a drag. Undo and Redo apply to valid calibration edits.
2. Add an occlusion to the selected projector or select its existing occlusion under Control points. Drag the vertices so the polygon follows the obstruction. Select Combined or Selected only to compare the two projections and identify the overlap. Bring the opposite edges into overlap using the corner controls and adjust their blend percentages.
3. Replace the sample art with a local PNG, JPEG or WebP, at most 4096 pixels per side. The app stretches the full artwork to the wall. Imported images remain in browser memory.
4. Use Export projector PNG to download the selected device's real rectangular raster at the width and height shown in Device setup. Change the selected projector to export its raster. Save calibration writes a version 1 JSON document containing the wall, projector dimensions, corners, blend, and occlusions. Reopen it and select the artwork again to recreate the setup.

### Swap in a standby projector

When an on-site projector fails, select it in the Projectors list, pick the standby unit under **Standby projector** in Device setup, and choose **Hand over to standby**. The handover is a single undoable edit:

- The failed projector stays in the calibration list but is switched off (`Include in projection` cleared), so it renders opaque black and emits no light. One Undo restores the exact pre-failover setup.
- The standby projector keeps its own four corners and native raster dimensions, so its exported PNG still matches its physical device.
- The standby takes over the failed projector's edge fades and wall-space occlusions. Its own existing occlusion is retained; where either polygon applies, its pixels are blacked out. Duplicate occlusion ids are renamed automatically, and the handover is refused if the combined set would exceed 16 occlusions.

Because the change is stored in the same version 1 document, saving and reopening makes the rehearsal playback and both projectors' exported PNGs reflect the swap without any extra step.

Calibration uses a planar projective transform. The preview samples at wall pixel centers and adds enabled contributions, with display channels clamped to 255. Edge percentage is relative to the device raster extent along that axis. Each own mask blacks out the affected device pixels and each disabled device outputs opaque black. The device raster samples at its own pixel centers. Guides are an editor layer. This model works with RGB sample values and makes no claim about light or projector response in a room.

## Prepare a run

- **Check wall coverage** reviews uncovered, obscured, low and high weight areas using the same geometry as the working preview. Drag a region for a local summary or export the grid. **Compare calibrations** compares an earlier setup with the current one and shows how the wall output changes where the pixel grids agree.
- **Create test pattern** generates a lattice, step wedge, color bars or flat field. Inspect the source, wall and actual device raster before choosing it as the active artwork.
- **Lay out wall marks** places a grid of marks in physical wall coordinates, shows which projectors can see each mark, and exports a diagram and a location table for the crew.
- **Installation checks** records inspection at each enabled projector and keeps a local copy tied to that calibration. The checklist can be saved as JSON, CSV or printable HTML.
- **Rehearse playback** sequences the combined wall, individual projector, native device output and blackout. Adjust the cue order and durations, inspect a cue by time, and export a cue sheet with rendered previews.

Build a local container with `docker build -t exhibitbeam .`. Run `docker run --rm -p 127.0.0.1:4173:4173 exhibitbeam` to open it from the host. Run the core tests with `docker run --rm --network none exhibitbeam npm test`.

