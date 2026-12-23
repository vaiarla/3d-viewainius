# Open engineering tools to offer

Free programs that run on the user's own computer. They are not part of 3D Viewainius: the user decides, installs and accepts their terms.
Licences and installs were looked up on 2026-12-23. They change: read the tool's current licence and install page before you install it.
"Tried" means it has run and its result was shown in this app. The others are known from their documentation only: say so.

| The model is | Offer | Tool | Licence and limits | Install |
|---|---|---|---|---|
| a room, enclosure, heater, server rack | airflow and temperature | [OpenFOAM](https://www.openfoam.com) (tried) | GPL | Mac: `brew install gerlero/openfoam/openfoam`; Windows: see its site |
| the same, on a strong graphics card | faster airflow | [FluidX3D](https://github.com/ProjectPhysX/FluidX3D) | **Personal use, education and public research only. No commercial use, also no paid work for a client; no military use.** Results from a changed version may be published only together with its source, and a simulation is set up by changing the source | built from source, needs OpenCL |
| a house, flat, office | daylight per room | [Radiance](https://github.com/LBNL-ETA/Radiance/releases) (tried) | open, commercial use allowed | zip or installer from its releases |
| a room with lamps, a workplace, a garden or facade light | lux on the desk or floor from the real fixture | [Radiance](https://github.com/LBNL-ETA/Radiance/releases) (tried) with the fixture's own light file | open, commercial use allowed | as above |
| a house, office | heating and cooling over a year | [EnergyPlus](https://github.com/NatLabRockies/EnergyPlus/releases) | open, own licence | installer from its releases |
| a shelf, frame, deck, truss | bending and load, first estimate | [Pynite](https://github.com/JWock82/Pynite) (tried) | MIT | Python: `PyNiteFEA` |
| a structure in an earthquake, or that yields | advanced structural behaviour | [OpenSees](https://github.com/OpenSees/OpenSees) | **Companies: internal use only. Not inside a product that is sold without the University of California's permission** | Python: `openseespy` |
| a solid bracket or machine part | stress, first estimate | [CalculiX](https://www.calculix.de) with [Gmsh](https://gmsh.info) for the mesh | GPL | conda-forge `calculix`; Python: `gmsh` |
| a pipe run, pump, duct | pressure loss | [fluids](https://github.com/CalebBell/fluids) | MIT | Python: `fluids` |
| a heating, gas or water network | flow and pressure in each pipe | [pandapipes](https://github.com/e2nIEE/pandapipes), [WNTR](https://github.com/USEPA/WNTR) (water supply) | BSD | Python: `pandapipes`, `wntr` |
| a power distribution network | loads and voltage drop | [pandapower](https://github.com/e2nIEE/pandapower) | BSD | Python: `pandapower` |
| a roof with solar panels | yield over a year | [pvlib](https://github.com/pvlib/pvlib-python) | BSD | Python: `pvlib` |
| a living room, studio, hall | echo and reverberation | [pyroomacoustics](https://github.com/LCAV/pyroomacoustics) | MIT | Python: `pyroomacoustics` |
| a mechanism, linkage, robot | movement with contact and forces | [MuJoCo](https://github.com/google-deepmind/mujoco) | Apache | Python: `mujoco` |
| a building with escape routes | fire and smoke, for study only | [FDS](https://github.com/firemodels/fds/releases) | free, by NIST | installer from its releases |
| furniture from boards or sheets | cutting plan | [rectpack](https://github.com/secnot/rectpack) | Apache | Python: `rectpack` |
| a part to print | does it slice, time, material | [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer), [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) | AGPL | Mac: `brew install --cask prusaslicer` or `orcaslicer`; Windows: installer |
| a part for a workshop or another CAD program | exact STEP file | [build123d](https://github.com/build123d/build123d) | Apache | Python: `build123d` |
| a building for an architect | BIM (IFC) file | [IfcOpenShell](https://github.com/IfcOpenShell/IfcOpenShell) | LGPL | Python: `ifcopenshell` |

| a finished room, house or product to show or sell | a realistic picture, or a short film | [Blender](https://www.blender.org) with Cycles (tried) | GPL; the pictures belong to the user, also for commercial use | Python: `bpy` (about 250 MB, needs the exact Python version it names), or the Blender app |
| the same, with much glass or many lamps | exact light, slower | [LuxCoreRender](https://github.com/LuxCoreRender/LuxCore), [Mitsuba 3](https://github.com/mitsuba-renderer/mitsuba3) | Apache; BSD | Python: `pyluxcore`, `mitsuba` |

The list is a start, not a limit: for another need, look for an open tool and check its licence the same way.

## Before you install

Tell the user in a few lines: what the tool is, where it comes from, its size, how long the calculation takes, and **every limit of its licence**.
When the licence limits commercial use, ask whether the project is personal or for work, and name the tool without that limit when there is one (OpenFOAM for FluidX3D).
The choice is the user's. Install only after a yes, and only from the tool's own site, its package, or the install named above.

Python tools: keep them out of the system's Python. `uv run --python 3.13 --with <package> python script.py` needs nothing else. Without `uv`, use a virtual environment.
A Mac's own Python is often too old and quietly gives an old version of the tool; the very newest Python can lack ready packages and then builds for minutes.

## Light fixtures

Ask for the fixture's photometric file: `.ies`, or `.ldt` (EULUMDAT, common in Europe). It is on the manufacturer's product page. A file for another fixture gives another room.
- `ies2rad -dm -t default -o lamp fixture.ies` makes the lamp for Radiance in metres, shining down (-z); place it with `xform -t x y z`. It reads `.ies` only: turn `.ldt` into `.ies` first (Python `eulumdat-py`, MIT, reads it; not tried).
- `rtrace -I` gives red, green, blue: lux = 179 × (0.265 R + 0.67 G + 0.065 B). `-ab 0` is the lamp alone, `-ab 5` with the light from walls and ceiling.
- Check: straight below one lamp, alone, lux = candela / distance². The room's average is total lumen × utilisation factor / floor area, with a factor of about 0.4 to 0.8 in ordinary rooms; above 1 only in large, pale rooms with lamps that shine straight down.
- State the wall, ceiling and floor reflectance you assumed, and that lamps lose light with age and dust: standards count that in with a maintenance factor.

## Realistic pictures

1. Open the model, show what the picture needs (walls at full height, doors, layers), then call `export_glb`. Read `left_out` in the answer. Copy the file to a temporary folder outside the workspace.
   A section cut is not in the file: for an open view from above, use the model's own control for low walls or hide the roof's layer.
2. Tried: `uv run --python 3.13 --with bpy==5.3.1 python render.py`. The script starts from `read_factory_settings(use_empty=True)`, imports the GLB, adds sun, sky, ground and camera, and renders with Cycles.
   Blender has z up: a point (x, y, z) of the model is (x, -z, y) there.
3. Turn the graphics chip on in the Cycles preferences: `compute_device_type` `METAL` on a Mac, `OPTIX`, `CUDA`, `HIP` or `ONEAPI` elsewhere, then `scene.cycles.device = 'GPU'`. The first run prepares the chip and can take minutes; run it in the background.
4. **Draft first:** 40 % size, about 50 samples, denoise on: seconds. Look at it, correct it, and only then make the large one (200 to 300 samples).
   What went wrong in drafts: a room far too dark (raise `view_settings.exposure` by 2 to 3), pale colours (the file has them as the app shows them; darken the materials' base colours when the user wants them richer), the camera inside a cabinet (black area), a plant or slats in front of the view.
5. A room needs a ceiling, or the sky lights it from above. The ground goes where the building meets it, not at the foot of its piles.
6. A picture shows no more detail than the model has: boxes stay boxes. Say so before a long render, and offer to refine what is in view.
7. Say what you added (sky, sun, grass) and that the sun is not the real one for the address, unless you calculated it. A picture shows the look, not the amount of light: for lux or daylight use Radiance.

Save the picture where the user wants it, else in `projects/<id>/renders/`.

## Calculate, then prove it

- Calculate in a temporary folder outside the workspace: the app rebuilds the open model whenever a file in its folder changes, so a running simulation there would rebuild it all the time.
  Then copy the scripts and the small final result into `projects/<id>/analysis/`, so that the user can repeat it.
- **Always check a second way** before you show a number: a hand formula, an energy or force balance, or a finer mesh. Say what you compared.
  It finds real mistakes: a shelf came out 200 times too stiff because two stiffness values were swapped, and nothing else looked wrong.
- Write into `notes` of `project.json`: tool and version, date, what you assumed (materials, weather, what you left out, such as furniture), the result, the check.
- Say "first estimate". Never call a structure, an electrical or gas installation, a pressure vessel or an escape route safe or approved: a qualified person decides that.

## Show it in the model

Export a small file (`analysis/result.json`, or a binary grid), load it in `model.js` with `await fetch(url('analysis/result.json'))`, and draw it in its own layer group:
`layer('daylight', 'Daylight at desk height', { group: 'Daylight simulation' })`. Coloured tiles or slices, arrows for flow, a bent shape for load.
Give the colours a scale with units (`info` legend or labels). When a movement is drawn larger than it is, write by how much.
