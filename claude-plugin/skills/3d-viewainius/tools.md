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
