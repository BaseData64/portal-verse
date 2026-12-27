# Holographic TV signal update

The Earth shader now adds a strong, animated analog-TV interference pass at the final material-color stage (before tone mapping).

Visible layers:
- Dense horizontal scanlines moving across the globe.
- A finer secondary raster.
- Broad vertical-moving interference bands.
- Intermittent segmented horizontal signal tears.
- Fast, subtle monochrome static flicker.

All patterns use the Earth UV coordinates and shader time uniform. They wrap with the Earth mesh and do not alter navigation, camera transforms, zoom, or project interactions.
