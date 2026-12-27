# Holographic Earth.glb material — classic LIVE REACTION treatment

The Earth model keeps its original GLB geometry and equirectangular map. `world3d.js` adds the holographic finish to the existing material with Three.js `MeshStandardMaterial.onBeforeCompile`.

The visual treatment deliberately matches the older LIVE REACTION silhouette overlay:
- A constant, evenly spaced horizontal raster: bright ice-cyan line, softer cyan line, faint line, then a dark gap.
- One narrow scan beam travels smoothly over the globe. Its position moves, but its brightness does not pulse.
- A restrained cyan Fresnel edge and geographic guide grid preserve the holographic projection look.
- No TV static, signal tearing, rolling interference bands, random glitches, rhythmic brightness pulses, or color flicker.

The raster is generated in Earth UV space, so it remains attached to the surface while the globe rotates. The existing map stays in use for diffuse/emissive color and country highlighting. The patch does not modify the Earth geometry, camera, zoom, navigation, pole limits, project markers, selection flow, or projector-card lock.
