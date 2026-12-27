/* Makii Project World UI3D.
 * Loads Earth.glb only when the Project World modal opens.
 * Three.js is loaded from the pinned CDN import map in index.html; the model and map texture are local.
 */
const host = document.getElementById('earthThreeHost');
const fallback = document.getElementById('earthGlobe');
const statusEl = document.getElementById('globe3DStatus');
const labelEl = document.getElementById('earth3DLabel');
const loaderEl = document.getElementById('makiLoader');
const loaderTitleEl = document.getElementById('makiLoaderTitle');
const loaderStatusEl = document.getElementById('makiLoaderStatus');
const loaderPercentEl = document.getElementById('makiLoaderPercent');
const loaderContinueEl = document.getElementById('makiLoaderContinue');
const sceneRoot = host ? host.closest('.globe-scene') : null;
const ASSET_BASE = new URL('./earth/', import.meta.url);
const ATMOSPHERE_BASE = new URL('./atmosphere/', import.meta.url);
const SUN_BASE = new URL('./sun/', import.meta.url);

let THREE = null;
let renderer = null;
let scene = null;
let camera = null;
let targetCameraPosition = null;
let cameraLookTarget = null;
let targetCameraLookTarget = null;
let closeZoomFocusPoint = null;
let closeZoomFocusNormal = null;
let closeZoomFocusUp = null;
// Selecting a project also gets the same gentle front-facing camera framing
// as the final zoom stage. This is independent from the globe's yaw/pitch input.
let projectSelectionCameraFocus = null;
let pendingProjectCameraFocusItem = null;
let cameraFocusBlendProgress = 0;
let cameraHomePosition = null;
let cameraHomeLookTarget = null;
let cameraHomeOffset = null;
let cameraHomeUp = null;
let targetCameraUp = null;
// The camera stays at its original frontal pose. Globe navigation uses two
// geographic axes only: unlimited longitude (yaw) and latitude (pitch) bounded
// by the North and South Poles. Roll is deliberately never introduced.
let globeYawAngle = 0;
let globePitchAngle = 0;
let globeHomeQuaternion = null;
let globeOrientationTween = null;
let pivot = null;
let markerGroup = null;
let markerRing = null;
let projectMarkerLayer = null;
let projectMarkerMeshes = [];
let projectMarkerTransitions = [];
let projectLocations = [];
let projectMarkerZoomTier = -1;
let lastProjectMarkerVisibilityUpdate = 0;
let earthRadius = 2.05;
let initialized = false;
let initializing = null;
let failed = false;
let isOpen = false;
// A visible project hologram locks all Earth navigation until that card closes.
// The scripted focus tween that reveals the selected country is allowed to finish.
let projectorCardLocked = false;
let frameId = 0;
let lastFrameTime = 0;
let reducedMotion = false;
let pendingTarget = null;
let sunGroup = null;
let sunMaterial = null;
let sunMaskTexture = null;
let sunMaskFallback = null;
let solarRayMaterial = null;
let solarRayGroup = null;
let sunLight = null;
let baseEarthTexture = null;
let highlightedEarthTexture = null;
let earthMaterial = null;
let earthHologramUniforms = null;
// Admin-0 country polygons are supplied by the portfolio's shared GeoJSON loader.
// The same feature collection drives country detection and the world border overlay.
let countryBoundaryFeatures = [];
let countryBoundarySource = null;
let activeCountryFeature = null;
let fallbackSpaceSky = null;
let spaceTexture = null;
let spaceTextureFallback = null;
let spaceEnvironmentGroup = null;
let spaceShellMaterials = [];
let spaceStars = null;
let sunGlowHomePosition = null;
let sunLightHomePosition = null;
let solarRayHomePosition = null;
let solarRayTarget = null;
let solarEntryMotion = null;
let viewWidth = 1;
let viewHeight = 1;
let loaderDismissed = false;
const LOADER_SEQUENCE_MS = 7200;
let loaderStartedAt = 0;
let loaderFrameReady = false;
let activePointers = new Map();
let dragPointerId = null;
let lastDragPoint = null;
let lastPinchDistance = 0;
// Independent momentum for the two permitted geographic movements.
// Longitude can wrap through 360 degrees; latitude stops exactly at either pole.
let globeYawVelocity = 0;
let globePitchVelocity = 0;
let lastPointerMoveTime = 0;
const GLOBE_MAX_ANGULAR_VELOCITY = 7.5;
const GLOBE_DRAG_VELOCITY_BLEND = 0.72;
const GLOBE_INERTIA_FRICTION = 0.9;
const GLOBE_INERTIA_STOP_SPEED = 0.006;
const GLOBE_PITCH_LIMIT = Math.PI / 2;
// Wii-style zoom stops: space overview, wide globe, home view, regional and close.
// Wheel/pinch remain continuous between these stops.
const GLOBE_ZOOM_LEVELS = [13.5, 10.4, 7.7, 6.0, 4.85];
const GLOBE_ZOOM_MIN = GLOBE_ZOOM_LEVELS[GLOBE_ZOOM_LEVELS.length - 1];
const GLOBE_ZOOM_MAX = GLOBE_ZOOM_LEVELS[0];
// Only the final zoom push reframes the surface point under the zoom focus.
// The camera shifts locally toward that visible patch; it never jumps to the
// opposite hemisphere and does not alter the globe's navigation orientation.
const GLOBE_FRONT_ZOOM_START = 6.0;

function showLoader() {
  if (!loaderEl) return;
  loaderDismissed = false;
  loaderStartedAt = performance.now();
  loaderFrameReady = false;
  loaderEl.hidden = false;
  loaderEl.classList.remove('is-leaving', 'is-error');
  if (loaderTitleEl) loaderTitleEl.textContent = 'INICIALIZANDO GLOBE MODE';
  if (loaderStatusEl) loaderStatusEl.textContent = 'Preparando entorno 3D…';
  if (loaderPercentEl) loaderPercentEl.textContent = 'PLEASE WAIT';
  if (loaderContinueEl) loaderContinueEl.hidden = true;
}

function hideLoader() {
  if (!loaderEl || loaderDismissed) return;
  // Let the complete daylight-to-space / human-to-hologram sequence finish,
  // even when the 3D assets are already cached and render almost instantly.
  loaderFrameReady = true;
  if (!failed && loaderStartedAt && performance.now() - loaderStartedAt < LOADER_SEQUENCE_MS) return;
  loaderDismissed = true;
  loaderEl.classList.add('is-leaving');
}

function setLoaderError() {
  if (!loaderEl) return;
  loaderEl.classList.add('is-error');
  if (loaderTitleEl) loaderTitleEl.textContent = 'NO SE PUDO INICIAR EL GLOBO';
  if (loaderStatusEl) loaderStatusEl.textContent = 'Se abrirá la vista de respaldo.';
  if (loaderPercentEl) loaderPercentEl.textContent = 'FALLBACK MODE';
  if (loaderContinueEl) loaderContinueEl.hidden = false;
}

if (loaderContinueEl) loaderContinueEl.addEventListener('click', hideLoader);

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function setFallbackVisible(visible) {
  if (fallback) fallback.classList.toggle('is-hidden', !visible);
  if (host) host.classList.toggle('is-ready', !visible && initialized);
  if (sceneRoot) sceneRoot.classList.toggle('ui3d-ready', !visible && initialized);
}


function loadSpaceTexture() {
  return new Promise(resolve => {
    const loader = new THREE.TextureLoader();
    loader.load(
      new URL('./space/VRNetwork_Base_Emm.png', import.meta.url).href,
      texture => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = Math.min(renderer ? renderer.capabilities.getMaxAnisotropy() : 1, 8);
        spaceTexture = texture;
        resolve(texture);
      },
      undefined,
      error => {
        console.warn('[Makii UI3D] VRNetwork_Base_Emm.png no se pudo cargar; se usará el fondo espacial procedural.', error);
        resolve(null);
      }
    );
  });
}

function getSpaceTextureSampler() {
  if (spaceTexture) return spaceTexture;
  if (!spaceTextureFallback) {
    spaceTextureFallback = new THREE.DataTexture(new Uint8Array([2, 5, 12, 255]), 1, 1, THREE.RGBAFormat);
    spaceTextureFallback.colorSpace = THREE.SRGBColorSpace;
    spaceTextureFallback.needsUpdate = true;
  }
  return spaceTextureFallback;
}

function loadSunMaskTexture() {
  return new Promise(resolve => {
    const loader = new THREE.TextureLoader();
    loader.load(
      new URL('./sun/Sun.png', import.meta.url).href,
      texture => {
        // Sun.png is an alpha mask, not a color photograph.
        texture.colorSpace = THREE.NoColorSpace;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        sunMaskTexture = texture;
        resolve(texture);
      },
      undefined,
      error => {
        console.warn('[Makii UI3D] Sun.png no se pudo cargar; se usará un núcleo luminoso procedural.', error);
        resolve(null);
      }
    );
  });
}

function getSunMaskSampler() {
  if (sunMaskTexture) return sunMaskTexture;
  if (!sunMaskFallback) {
    // Opaque 1x1 mask: the shader's Gaussian still creates a soft point source.
    sunMaskFallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    sunMaskFallback.needsUpdate = true;
  }
  return sunMaskFallback;
}

/* The uploaded 2:1 equirectangular image is sampled by view direction on both shells,
 * so the imported atmosphere dome and the procedural sphere share one continuous sky. */
function makeSpaceShellMaterial(side) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSpaceTexture: { value: getSpaceTextureSampler() },
      uHasSpaceTexture: { value: spaceTexture ? 1.0 : 0.0 },
      uTime: { value: 0 }
    },
    side: side === undefined ? THREE.BackSide : side,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vDirection = normalize(worldPosition.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSpaceTexture;
      uniform float uHasSpaceTexture;
      uniform float uTime;
      varying vec3 vDirection;
      const float PI = 3.14159265358979323846;
      void main() {
        vec3 d = normalize(vDirection);
        // Slowly rotate the sky texture around the camera: stars drift continuously,
        // as if the viewer were moving through the surrounding star field. Keep the
        // local solar bloom below locked in place so the light source does not wander.
        float driftAngle = uTime * 0.0034;
        float driftCos = cos(driftAngle);
        float driftSin = sin(driftAngle);
        vec3 skyD = normalize(vec3(d.x * driftCos - d.z * driftSin, d.y, d.x * driftSin + d.z * driftCos));
        float vertical = 0.5 + 0.5 * skyD.y;
        float waveA = sin(skyD.x * 7.1 + skyD.z * 3.8 + skyD.y * 2.2);
        float waveB = cos(skyD.z * 8.4 - skyD.y * 4.7 + skyD.x * 2.8);
        float waveC = sin((skyD.x - skyD.z) * 13.0 + skyD.y * 5.5);
        float clouds = smoothstep(-0.25, 0.88, waveA * 0.56 + waveB * 0.36 + waveC * 0.18);
        float haze = 0.5 + 0.5 * sin(skyD.x * 5.4 + skyD.z * 4.1) * cos(skyD.y * 6.2 - skyD.z * 3.3);
        vec3 deep = vec3(0.0035, 0.008, 0.022);
        vec3 high = vec3(0.009, 0.027, 0.060);
        vec3 proceduralColor = mix(deep, high, smoothstep(0.02, 0.98, vertical));
        proceduralColor += vec3(0.004, 0.018, 0.040) * (0.22 + haze * 0.30);
        proceduralColor += vec3(0.006, 0.026, 0.064) * clouds * (0.28 + haze * 0.26);

        // The supplied image is an equirectangular space map (1536x768). Mapping from
        // direction rather than each model's UVs avoids seams between the dome and sky shell.
        float longitude = atan(skyD.z, skyD.x) / (2.0 * PI) + 0.5;
        float latitude = asin(clamp(skyD.y, -1.0, 1.0)) / PI + 0.5;
        vec2 spaceUv = vec2(fract(longitude), clamp(latitude, 0.001, 0.999));
        vec3 mappedColor = texture2D(uSpaceTexture, spaceUv).rgb;
        // Bright pinpoints in the supplied star texture twinkle very gently rather than
        // flickering the entire nebula. The motion remains continuous and seam-free.
        float brightStar = smoothstep(0.025, 0.16, max(mappedColor.r, max(mappedColor.g, mappedColor.b)));
        float twinkle = 0.986 + 0.014 * (0.5 + 0.5 * sin(uTime * 0.72 + skyD.x * 151.0 + skyD.y * 97.0 + skyD.z * 83.0));
        mappedColor *= mix(1.0, twinkle, brightStar);
        vec3 color = mix(proceduralColor, mappedColor * 1.08, uHasSpaceTexture);

        // A subtle upper-left warm haze remains layered over the uploaded texture,
        // keeping the existing Earth illumination without rendering a visible Sun graphic.
        vec3 solarDirection = normalize(vec3(-0.70, 0.28, 0.66));
        float solarAlignment = max(dot(d, solarDirection), 0.0);
        float solarBloom = pow(solarAlignment, 1.75) * 0.31;
        float solarCore = pow(solarAlignment, 5.5) * 0.22;
        color += vec3(0.11, 0.055, 0.025) * solarBloom * 2.6;
        color += vec3(0.20, 0.095, 0.035) * solarCore * 2.0;
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
  spaceShellMaterials.push(material);
  return material;
}

function makeSpaceEnvironment() {
  const skyGeometry = new THREE.SphereGeometry(55, 48, 32);
  const sky = new THREE.Mesh(skyGeometry, makeSpaceShellMaterial(THREE.BackSide));
  // Keep the procedural sky as a full-canvas underlay; it fills any gaps in the imported dome.
  sky.renderOrder = -110;
  scene.add(sky);

  const starCount = 240;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  let seed = 81357;
  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < starCount; i++) {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const radius = 47;
    positions[i * 3] = Math.cos(angle) * ring * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(angle) * ring * radius;
    const cool = random();
    colors[i * 3] = 0.66 + cool * 0.34;
    colors[i * 3 + 1] = 0.80 + cool * 0.20;
    colors[i * 3 + 2] = 0.94 + cool * 0.06;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
    size: 0.82,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  stars.renderOrder = -90;
  spaceStars = stars;
  scene.add(stars);
  return sky;
}

function addSpaceEnvironmentModel(gltf) {
  if (!gltf || !scene) return false;
  const model = gltf.scene;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z) || 1;
  model.position.sub(center);

  /* The source GLB is a ~20,000-unit inward-facing dome. Scale it to a 112-unit shell,
     not to Earth's radius, so the camera stays inside it and it fills every edge of the view. */
  spaceEnvironmentGroup = new THREE.Group();
  spaceEnvironmentGroup.scale.setScalar(112 / largest);
  // Raise the dome so its horizon/edge sits above the Project World viewport.
  // The camera remains safely inside this oversized shell.
  spaceEnvironmentGroup.position.set(0, 2.25, 0);
  spaceEnvironmentGroup.add(model);
  model.traverse(object => {
    if (!object.isMesh) return;
    // DoubleSide prevents gaps if the exported skinned dome has inconsistent winding.
    object.material = makeSpaceShellMaterial(THREE.DoubleSide);
    object.renderOrder = -100;
    object.frustumCulled = false;
    object.castShadow = false;
    object.receiveShadow = false;
  });
  scene.add(spaceEnvironmentGroup);
  return true;
}

function loadGLTF(loader, url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

function makeSunMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 1.0 },
      uSunMask: { value: getSunMaskSampler() },
      uHasSunMask: { value: sunMaskTexture ? 1.0 : 0.0 }
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uReveal;
      uniform sampler2D uSunMask;
      uniform float uHasSunMask;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r2 = dot(p, p);
        float maskAlpha = texture2D(uSunMask, vUv).a;
        float mask = mix(1.0, smoothstep(0.02, 0.94, maskAlpha), uHasSunMask);

        // The supplied alpha mask shapes only the hot center; the surrounding bloom is procedural.
        // This produces an intense optical source without a hard, cartoon-like solar disc.
        float core = exp(-r2 * 310.0) * mask;
        float hotHalo = exp(-r2 * 17.0);
        float broadGlow = exp(-r2 * 2.5);
        float wideVeil = exp(-r2 * 0.78);
        float edgeFade = 1.0 - smoothstep(0.78, 1.85, r2);
        float pulse = 0.986 + 0.014 * sin(uTime * 0.55);
        float energy = (core * 2.3 + hotHalo * 0.31 + broadGlow * 0.115 + wideVeil * 0.024) * edgeFade * pulse * uReveal;

        vec3 warmEdge = vec3(1.0, 0.61, 0.34);
        vec3 warmCore = vec3(1.0, 0.98, 0.90);
        vec3 color = mix(warmEdge, warmCore, clamp(core * 1.2 + hotHalo * 0.62, 0.0, 1.0));
        gl_FragColor = vec4(color * 1.65, clamp(energy, 0.0, 1.0));
      }
    `
  });
}

/* A ray-marched volume inside a 3D box, shaped into a tapered cone.
 * The visible light is integrated through the volume at each fragment; it is not a flat streak plane. */
function makeVolumetricSolarRayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCameraLocal: { value: new THREE.Vector3(0, 0, 4) },
      uTime: { value: 0 },
      uIntensity: { value: 0.34 }
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      varying vec3 vLocalPosition;
      void main() {
        vLocalPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCameraLocal;
      uniform float uTime;
      uniform float uIntensity;
      varying vec3 vLocalPosition;

      float densityAt(vec3 p) {
        float axial = clamp(p.y + 0.5, 0.0, 1.0);
        // Tapered light volume: a narrow source expands softly toward the Earth.
        float radius = mix(0.012, 0.47, pow(axial, 0.78));
        float radial = length(p.xz);
        float radialFade = 1.0 - smoothstep(radius * 0.24, radius, radial);
        float startFade = smoothstep(0.0, 0.11, axial);
        float endFade = 1.0 - smoothstep(0.83, 1.0, axial) * 0.62;

        // Low-amplitude moving density variation suggests scattered light in an actual volume,
        // instead of separate graphic rays or sharp bands.
        float structureA = sin(p.y * 39.0 + p.x * 8.0 + uTime * 0.28);
        float structureB = cos(p.y * 27.0 - p.z * 10.0 - uTime * 0.19);
        float wisps = 0.84 + 0.09 * structureA + 0.07 * structureB;
        return radialFade * startFade * endFade * max(wisps, 0.56);
      }

      void main() {
        vec3 rayDirection = normalize(vLocalPosition - uCameraLocal);
        // Avoid divide-by-zero when a camera ray is almost axis-aligned.
        vec3 safeDirection = vec3(
          abs(rayDirection.x) < 0.0001 ? (rayDirection.x < 0.0 ? -0.0001 : 0.0001) : rayDirection.x,
          abs(rayDirection.y) < 0.0001 ? (rayDirection.y < 0.0 ? -0.0001 : 0.0001) : rayDirection.y,
          abs(rayDirection.z) < 0.0001 ? (rayDirection.z < 0.0 ? -0.0001 : 0.0001) : rayDirection.z
        );
        vec3 ta = (vec3(-0.5) - uCameraLocal) / safeDirection;
        vec3 tb = (vec3( 0.5) - uCameraLocal) / safeDirection;
        vec3 tMin = min(ta, tb);
        vec3 tMax = max(ta, tb);
        float tNear = max(max(tMin.x, tMin.y), tMin.z);
        float tFar = min(min(tMax.x, tMax.y), tMax.z);
        float rayStart = max(tNear, 0.0);
        float rayLength = tFar - rayStart;
        if (rayLength <= 0.001) discard;

        const int STEPS = 28;
        float stepLength = rayLength / float(STEPS);
        float integratedDensity = 0.0;
        for (int i = 0; i < STEPS; i++) {
          float t = rayStart + (float(i) + 0.5) * stepLength;
          vec3 samplePosition = uCameraLocal + rayDirection * t;
          integratedDensity += densityAt(samplePosition) * stepLength * 0.76;
        }

        float scattering = clamp(integratedDensity * uIntensity, 0.0, 0.62);
        if (scattering < 0.006) discard;
        vec3 lightColor = vec3(1.0, 0.72, 0.43);
        // Additive blending makes the scattered light accumulate naturally over the dark sky.
        gl_FragColor = vec4(lightColor * 1.65, scattering * 0.76);
      }
    `
  });
}

function updateVolumetricSolarRayTransform(source, target) {
  if (!solarRayGroup || !source || !target) return;
  const direction = new THREE.Vector3().subVectors(target, source);
  const length = direction.length();
  if (length < 0.001) return;
  solarRayGroup.position.copy(source).add(target).multiplyScalar(0.5);
  solarRayGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  const width = Math.min(3.1, Math.max(1.45, length * 0.68));
  solarRayGroup.scale.set(width, length, width);
  solarRayGroup.updateMatrixWorld(true);
}

function addSolarObjects(gltf) {
  // A very bright, compact source sits outside the Earth's upper-left limb.
  const lightPosition = new THREE.Vector3(-6.0, 3.25, 4.15);
  const glowPosition = new THREE.Vector3(-3.55, 1.55, -1.25);
  const targetPoint = new THREE.Vector3(-1.78, -0.08, 1.05);
  solarRayTarget = targetPoint.clone();

  sunGlowHomePosition = glowPosition.clone();
  sunLightHomePosition = lightPosition.clone();

  if (sunLight) {
    sunLight.position.copy(lightPosition);
    sunLight.target.position.copy(pivot ? pivot.position : new THREE.Vector3(0, -0.55, 0));
    sunLight.target.updateMatrixWorld(true);
  }

  let glowModel = null;
  if (gltf) {
    glowModel = gltf.scene;
    glowModel.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(glowModel);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const largest = Math.max(size.x, size.y, size.z) || 1;
    glowModel.position.sub(center);
    sunMaterial = makeSunMaterial();
    glowModel.traverse(object => {
      if (!object.isMesh) return;
      object.material = sunMaterial;
      object.renderOrder = -80;
      object.frustumCulled = false;
      object.castShadow = false;
      object.receiveShadow = false;
    });
    sunGroup = new THREE.Group();
    sunGroup.scale.setScalar(8.6 / largest);
    sunGroup.position.copy(glowPosition);
    sunGroup.quaternion.copy(camera.quaternion);
    sunGroup.renderOrder = -80;
    sunGroup.add(glowModel);
    scene.add(sunGroup);
  } else {
    sunMaterial = makeSunMaterial();
    sunGroup = new THREE.Group();
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 8.6), sunMaterial);
    glow.renderOrder = -80;
    sunGroup.position.copy(glowPosition);
    sunGroup.quaternion.copy(camera.quaternion);
    sunGroup.add(glow);
    scene.add(sunGroup);
    console.warn('[Makii UI3D] Sun.glb no se cargó; se usa un resplandor procedural.');
  }

  // Real 3D volumetric scattering, ray-marched inside a cone-shaped volume.
  // Unlike the former shader planes, this has depth, a tapered volume, density variation,
  // and proper scene depth testing so the Earth naturally occludes the beam where appropriate.
  solarRayGroup = new THREE.Group();
  solarRayMaterial = makeVolumetricSolarRayMaterial();
  const volume = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), solarRayMaterial);
  volume.name = 'SolarVolumetricScattering';
  volume.renderOrder = 1;
  volume.frustumCulled = false;
  volume.castShadow = false;
  volume.receiveShadow = false;
  solarRayGroup.add(volume);
  scene.add(solarRayGroup);
  updateVolumetricSolarRayTransform(glowPosition, targetPoint);

  // Keep the source bloom and volumetric scattering visible; Sun.png controls the hot core.
  sunGroup.visible = true;
  solarRayGroup.visible = true;
}

function setSolarMotionOffset(xOffset, yOffset) {
  xOffset = Number.isFinite(xOffset) ? xOffset : 0;
  yOffset = Number.isFinite(yOffset) ? yOffset : 0;

  const glowNow = sunGlowHomePosition
    ? new THREE.Vector3(sunGlowHomePosition.x + xOffset, sunGlowHomePosition.y + yOffset, sunGlowHomePosition.z)
    : null;
  if (sunGroup && glowNow) sunGroup.position.copy(glowNow);

  if (sunLight && sunLightHomePosition) {
    sunLight.position.set(
      sunLightHomePosition.x + xOffset * 0.82,
      sunLightHomePosition.y + yOffset * 0.82,
      sunLightHomePosition.z
    );
    if (pivot && sunLight.target) {
      sunLight.target.position.copy(pivot.position);
      sunLight.target.updateMatrixWorld(true);
    }
  }

  if (solarRayGroup && glowNow && solarRayTarget) {
    updateVolumetricSolarRayTransform(glowNow, solarRayTarget);
  }
}

function triggerSolarEntryMotion() {
  solarEntryMotion = null;
  if (reducedMotion) {
    setSolarMotionOffset(0, 0);
    if (sunMaterial && sunMaterial.uniforms.uReveal) sunMaterial.uniforms.uReveal.value = 1.0;
    if (solarRayMaterial && solarRayMaterial.uniforms.uIntensity) solarRayMaterial.uniforms.uIntensity.value = 0.34;
    return;
  }

  // The light source enters from above-left, glides to its familiar resting place,
  // and makes a tiny overshoot before settling. The star field continues moving behind it.
  solarEntryMotion = {
    started: performance.now(),
    duration: 1850,
    fromX: -2.25,
    fromY: 1.62,
    overX: 0.13,
    overY: -0.07
  };
  setSolarMotionOffset(solarEntryMotion.fromX, solarEntryMotion.fromY);
  if (sunMaterial && sunMaterial.uniforms.uReveal) sunMaterial.uniforms.uReveal.value = 0.012;
  if (solarRayMaterial && solarRayMaterial.uniforms.uIntensity) solarRayMaterial.uniforms.uIntensity.value = 0.0;
}

function updateSolarEntryMotion(now) {
  if (!solarEntryMotion) return;
  const motion = solarEntryMotion;
  const progress = Math.min(1, Math.max(0, (now - motion.started) / motion.duration));
  let xOffset;
  let yOffset;
  if (progress < 0.82) {
    const t = progress / 0.82;
    const eased = 1 - Math.pow(1 - t, 3);
    xOffset = motion.fromX + (motion.overX - motion.fromX) * eased;
    yOffset = motion.fromY + (motion.overY - motion.fromY) * eased;
  } else {
    const t = (progress - 0.82) / 0.18;
    const eased = t * t * (3 - 2 * t);
    xOffset = motion.overX * (1 - eased);
    yOffset = motion.overY * (1 - eased);
  }

  // Bring the core up quickly, with a gentle warm glow; ray scattering grows in behind it.
  const revealT = Math.min(1, progress / 0.68);
  const reveal = revealT * revealT * (3 - 2 * revealT);
  if (sunMaterial && sunMaterial.uniforms.uReveal) sunMaterial.uniforms.uReveal.value = 0.012 + reveal * 0.988;
  if (solarRayMaterial && solarRayMaterial.uniforms.uIntensity) solarRayMaterial.uniforms.uIntensity.value = 0.34 * Math.min(1, reveal * 1.18);

  setSolarMotionOffset(xOffset, yOffset);
  if (progress >= 1) {
    setSolarMotionOffset(0, 0);
    if (sunMaterial && sunMaterial.uniforms.uReveal) sunMaterial.uniforms.uReveal.value = 1.0;
    if (solarRayMaterial && solarRayMaterial.uniforms.uIntensity) solarRayMaterial.uniforms.uIntensity.value = 0.34;
    solarEntryMotion = null;
  }
}

function latLonVector(latitude, longitude, radius) {
  const lat = THREE.MathUtils.degToRad(latitude);
  const lon = THREE.MathUtils.degToRad(longitude);
  // Earth.glb's UV seam is rotated 180° from the usual longitude axis.
  // This orientation keeps the marker/grid aligned with earth-map.png's equirectangular map.
  return new THREE.Vector3(
    -Math.cos(lat) * Math.cos(lon),
    Math.sin(lat),
    Math.cos(lat) * Math.sin(lon)
  ).multiplyScalar(radius);
}

function makeEarthTexture() {
  return new Promise((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.load(new URL('earth-map.png', ASSET_BASE).href, texture => {
      // Match the Earth.glb UV orientation; the previous working correction uses vertical flip.
      // The highlighted CanvasTexture below must use the same orientation.
      texture.flipY = true;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
      texture.needsUpdate = true;
      baseEarthTexture = texture;
      resolve(texture);
    }, undefined, reject);
  });
}

/**
 * Adds a live holographic projection treatment to the actual Earth.glb surface.
 * The original equirectangular map remains the albedo/emissive source; this shader
 * contributes view-dependent rim light, a restrained geographic grid, and a high-contrast
 * analog-TV interference pass: traveling scanlines, rolling bands, signal tears and static.
 * It does not touch the globe's navigation or camera.
 */
function installHolographicEarthShader(material) {
  earthHologramUniforms = {
    // Time moves only the scan beam's position. The hologram's brightness and raster
    // remain constant, matching the older LIVE REACTION projection treatment.
    uMakiiHoloTime: { value: 0 },
    uMakiiHoloIntensity: { value: 1.0 }
  };

  material.onBeforeCompile = shader => {
    shader.uniforms.uMakiiHoloTime = earthHologramUniforms.uMakiiHoloTime;
    shader.uniforms.uMakiiHoloIntensity = earthHologramUniforms.uMakiiHoloIntensity;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec2 vMakiiHoloUv;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_UV
        vMakiiHoloUv = vUv;
      #else
        vMakiiHoloUv = vec2(0.0);
      #endif`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uMakiiHoloTime;
      uniform float uMakiiHoloIntensity;
      varying vec2 vMakiiHoloUv;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>

      // Classic LIVE REACTION hologram: stable raster lines, no brightness pulsing,
      // TV noise, random glitches, or rolling interference bands.
      float makiiHoloFacing = max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
      float makiiHoloRim = pow(1.0 - makiiHoloFacing, 2.35);

      // A restrained geographic guide grid remains fixed to the Earth's UV surface.
      float makiiHoloLonCell = fract(vMakiiHoloUv.x * 36.0);
      float makiiHoloLatCell = fract(vMakiiHoloUv.y * 18.0);
      float makiiHoloLonLine = 1.0 - smoothstep(0.008, 0.024, min(makiiHoloLonCell, 1.0 - makiiHoloLonCell));
      float makiiHoloLatLine = 1.0 - smoothstep(0.008, 0.024, min(makiiHoloLatCell, 1.0 - makiiHoloLatCell));
      float makiiHoloGrid = max(makiiHoloLonLine, makiiHoloLatLine);

      // Keep the original terrain recognisable, with a constant cool projection tint.
      diffuseColor.rgb *= vec3(0.84, 1.025, 1.12);
      vec3 makiiHoloCyan = vec3(0.015, 0.42, 0.68);
      float makiiHoloBaseGlow = 0.10 + makiiHoloRim * 0.82 + makiiHoloGrid * 0.16;
      totalEmissiveRadiance += makiiHoloCyan * makiiHoloBaseGlow * uMakiiHoloIntensity;`
    );

    // Recreate the old LIVE REACTION overlay at the final material output:
    // evenly spaced horizontal raster lines plus one clean, continuously travelling scan beam.
    // The line pattern is constant; only the beam's vertical position moves.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `      // ===== CLASSIC LIVE REACTION HOLOGRAM RASTER =====
      vec2 makiiClassicUv = vMakiiHoloUv;
      float makiiClassicLineSlot = fract(makiiClassicUv.y * 256.0);

      // Four-part repeating line cycle, mirroring the old silhouette overlay:
      // dark gap, bright ice line, softer cyan line, and a faint trailing line.
      float makiiClassicBrightLine = 1.0 - smoothstep(0.075, 0.19, abs(makiiClassicLineSlot - 0.375));
      float makiiClassicSoftLine = 1.0 - smoothstep(0.075, 0.19, abs(makiiClassicLineSlot - 0.625));
      float makiiClassicFaintLine = 1.0 - smoothstep(0.075, 0.19, abs(makiiClassicLineSlot - 0.875));
      float makiiClassicRaster = makiiClassicBrightLine * 0.54
        + makiiClassicSoftLine * 0.25 + makiiClassicFaintLine * 0.08;

      // One narrow horizontal projection beam travels smoothly across the entire surface.
      // There is no pulse or flicker: its position changes, but its brightness stays constant.
      float makiiClassicSweepPhase = fract(makiiClassicUv.y - uMakiiHoloTime * 0.055);
      float makiiClassicSweepDistance = abs(makiiClassicSweepPhase - 0.5);
      float makiiClassicSweep = 1.0 - smoothstep(0.009, 0.023, makiiClassicSweepDistance);
      float makiiClassicSweepTrail = exp(-pow((makiiClassicSweepPhase - 0.455) * 42.0, 2.0));

      vec3 makiiClassicBase = gl_FragColor.rgb;
      vec3 makiiClassicCyan = vec3(0.055, 0.48, 0.72);
      vec3 makiiClassicIce = vec3(0.46, 0.88, 1.0);

      // Subtly darken the spaces between raster lines, then paint the fixed luminous lines.
      gl_FragColor.rgb = makiiClassicBase * (1.0 - makiiClassicBrightLine * 0.035);
      gl_FragColor.rgb += makiiClassicCyan * makiiClassicRaster * 0.62 * uMakiiHoloIntensity;
      gl_FragColor.rgb += makiiClassicCyan * makiiClassicSweepTrail * 0.15 * uMakiiHoloIntensity;
      gl_FragColor.rgb += makiiClassicIce * makiiClassicSweep * 0.48 * uMakiiHoloIntensity;

      #include <tonemapping_fragment>`
    );

    material.userData.makiiHologramShader = shader;
  };
  material.customProgramCacheKey = () => 'makii-earth-classic-live-reaction-hologram-v4';
}

function makeLatLongGrid(radius) {
  const group = new THREE.Group();
  const material = new THREE.LineBasicMaterial({ color: 0x73e8ff, transparent: true, opacity: 0.16, depthWrite: false });
  function addCurve(points) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 3;
    group.add(line);
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const points = [];
    for (let lon = -180; lon <= 180; lon += 3) points.push(latLonVector(lat, lon, radius));
    addCurve(points);
  }
  for (let lon = -180; lon < 180; lon += 15) {
    const points = [];
    for (let lat = -87; lat <= 87; lat += 3) points.push(latLonVector(lat, lon, radius));
    addCurve(points);
  }
  return group;
}

function makeAtmosphere(radius) {
  const geometry = new THREE.SphereGeometry(radius, 48, 32);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float facing = max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
        float glow = pow(1.0 - facing, 3.0);
        float alpha = glow * 0.42;
        vec3 color = vec3(0.12, 0.55, 1.0);
        gl_FragColor = vec4(color, alpha);
      }
    `
  });
  const atmosphere = new THREE.Mesh(geometry, material);
  atmosphere.renderOrder = 4;
  return atmosphere;
}

function traceCountryRing(context, ring, width, height, offsetX) {
  if (!ring || ring.length < 4) return;
  let previousX = null;
  ring.forEach((coordinate, index) => {
    let x = ((Number(coordinate[0]) + 180) / 360) * width;
    const y = ((90 - Number(coordinate[1])) / 180) * height;
    if (previousX !== null) {
      while (x - previousX > width / 2) x -= width;
      while (x - previousX < -width / 2) x += width;
    }
    if (index === 0) context.moveTo(x + offsetX, y);
    else context.lineTo(x + offsetX, y);
    previousX = x;
  });
  context.closePath();
}

function drawWorldCountryBorders(context, features, width, height) {
  if (!Array.isArray(features) || !features.length) return;

  // Draw every country's exterior ring onto the equirectangular Earth map.
  // Canvas UVs match the same longitude/latitude projection used by the selected-country fill.
  context.save();
  context.lineJoin = 'round';
  context.lineCap = 'round';

  // A soft under-stroke gives the boundaries a restrained holographic halo.
  context.strokeStyle = 'rgba(45, 190, 255, 0.34)';
  context.lineWidth = 2.7;
  context.shadowColor = 'rgba(38, 190, 255, 0.72)';
  context.shadowBlur = 4.2;
  features.forEach(feature => {
    if (!feature || !feature.geometry) return;
    const geometry = feature.geometry;
    let polygons = [];
    if (geometry.type === 'Polygon') polygons = [geometry.coordinates];
    else if (geometry.type === 'MultiPolygon') polygons = geometry.coordinates;
    else return;

    polygons.forEach(polygon => {
      // The first ring is the country's exterior boundary. Inner rings are usually lakes
      // or water holes, so they are intentionally excluded from the political border layer.
      const outerRing = polygon && polygon[0];
      if (!outerRing || outerRing.length < 4) return;
      [-width, 0, width].forEach(offsetX => {
        context.beginPath();
        traceCountryRing(context, outerRing, width, height, offsetX);
        context.stroke();
      });
    });
  });

  // Crisp cyan core over the halo keeps borders legible at both overview and regional zoom.
  context.shadowBlur = 0;
  context.strokeStyle = 'rgba(126, 231, 255, 0.82)';
  context.lineWidth = 0.95;
  features.forEach(feature => {
    if (!feature || !feature.geometry) return;
    const geometry = feature.geometry;
    let polygons = [];
    if (geometry.type === 'Polygon') polygons = [geometry.coordinates];
    else if (geometry.type === 'MultiPolygon') polygons = geometry.coordinates;
    else return;

    polygons.forEach(polygon => {
      const outerRing = polygon && polygon[0];
      if (!outerRing || outerRing.length < 4) return;
      [-width, 0, width].forEach(offsetX => {
        context.beginPath();
        traceCountryRing(context, outerRing, width, height, offsetX);
        context.stroke();
      });
    });
  });
  context.restore();
}

function drawCountryHighlight(context, feature, width, height) {
  if (!feature || !feature.geometry) return;
  const geometry = feature.geometry;
  let polygons = [];
  if (geometry.type === 'Polygon') polygons = [geometry.coordinates];
  else if (geometry.type === 'MultiPolygon') polygons = geometry.coordinates;
  else return;

  context.fillStyle = 'rgba(40, 190, 242, 0.24)';
  context.strokeStyle = 'rgba(160, 245, 255, 1)';
  context.lineWidth = 3.0;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.shadowColor = 'rgba(50, 205, 255, 0.85)';
  context.shadowBlur = 13;

  polygons.forEach(polygon => {
    // Repeat the outline at the texture seam so countries near ±180° remain connected.
    [-width, 0, width].forEach(offsetX => {
      context.beginPath();
      polygon.forEach(ring => traceCountryRing(context, ring, width, height, offsetX));
      try { context.fill('evenodd'); } catch (error) { context.fill(); }
      context.stroke();
    });
  });
  context.shadowBlur = 0;
}

function applyCountryTexture(feature) {
  if (!earthMaterial || !baseEarthTexture || !baseEarthTexture.image) return;
  activeCountryFeature = feature || null;

  // If no GeoJSON has been loaded and no country is selected, use the original map directly.
  if (!countryBoundaryFeatures.length && !activeCountryFeature) {
    earthMaterial.map = baseEarthTexture;
    earthMaterial.emissiveMap = baseEarthTexture;
    earthMaterial.needsUpdate = true;
    if (highlightedEarthTexture) highlightedEarthTexture.dispose();
    highlightedEarthTexture = null;
    return;
  }

  const image = baseEarthTexture.image;
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width || 2048;
  canvas.height = image.naturalHeight || image.height || 1024;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  // First render political borders for the entire world, then place the selected
  // country's translucent fill and brighter outline above the shared border layer.
  drawWorldCountryBorders(context, countryBoundaryFeatures, canvas.width, canvas.height);
  if (activeCountryFeature) drawCountryHighlight(context, activeCountryFeature, canvas.width, canvas.height);

  const nextTexture = new THREE.CanvasTexture(canvas);
  nextTexture.colorSpace = THREE.SRGBColorSpace;
  // Keep country highlights aligned with the vertically corrected base Earth texture.
  nextTexture.flipY = true;
  nextTexture.wrapS = THREE.RepeatWrapping;
  nextTexture.wrapT = THREE.ClampToEdgeWrapping;
  nextTexture.minFilter = THREE.LinearMipmapLinearFilter;
  nextTexture.magFilter = THREE.LinearFilter;
  nextTexture.generateMipmaps = true;
  nextTexture.anisotropy = Math.min(renderer ? renderer.capabilities.getMaxAnisotropy() : 1, 8);
  nextTexture.needsUpdate = true;

  if (highlightedEarthTexture) highlightedEarthTexture.dispose();
  highlightedEarthTexture = nextTexture;
  earthMaterial.map = nextTexture;
  earthMaterial.emissiveMap = nextTexture;
  earthMaterial.needsUpdate = true;
}

function makeMarker(latitude, longitude) {
  if (markerGroup) pivot.remove(markerGroup);
  markerGroup = new THREE.Group();
  setMarkerLocation(latitude, longitude);

  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xffca78, toneMapped: false })
  );
  dot.position.z = 0.018;
  markerGroup.add(dot);

  markerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.085, 0.009, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc56e, transparent: true, opacity: 0.95, toneMapped: false })
  );
  markerRing.position.z = 0.025;
  markerGroup.add(markerRing);

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.0035, 5, 32),
    new THREE.MeshBasicMaterial({ color: 0x5adfff, transparent: true, opacity: 0.66, toneMapped: false })
  );
  outerRing.position.z = 0.027;
  markerGroup.add(outerRing);
  markerGroup.visible = false;
  pivot.add(markerGroup);
}

// Keep the selected-project pin attached to its geographic coordinate on the
// Earth pivot. The pin rotates together with the planet during navigation.
function setMarkerLocation(latitude, longitude) {
  if (!markerGroup || !pivot || !THREE || !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) return;
  const point = latLonVector(Number(latitude), Number(longitude), earthRadius * 1.018);
  const normal = point.clone().normalize();
  markerGroup.position.copy(point);
  markerGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
}

// Install the complete world boundary collection once it has loaded. This redraws
// only the Earth map texture; the sphere, camera, project markers and navigation remain untouched.
function setCountryBoundaries(features) {
  // The shared loader returns the same feature-array reference for every caller.
  // Skip duplicate filtering and, most importantly, duplicate full-texture redraws.
  if (features === countryBoundarySource) return;
  countryBoundarySource = features;
  countryBoundaryFeatures = Array.isArray(features)
    ? features.filter(feature => feature && feature.geometry && feature.geometry.coordinates)
    : [];
  // Updating cached GeoJSON while the modal is closed is cheap. The texture is
  // rendered on the next onOpen() instead of blocking the page behind a hidden globe.
  if (isOpen && earthMaterial && baseEarthTexture && baseEarthTexture.image) {
    applyCountryTexture(activeCountryFeature);
  }
}

// Update country metadata after an async boundary lookup without re-aiming the
// Earth. The user may already have rotated the planet while the lookup completed.
function updateTargetCountry(item) {
  if (!item || !isOpen) return;
  if (labelEl) labelEl.textContent = item.marker || 'PROJECT LOCATION';
  applyCountryTexture(item.countryFeature || null);
}

// Floating paper markers inspired by the Wii News Channel Globe View.
// Each sheet is anchored to a real latitude/longitude on the Earth pivot,
// floats slightly above the surface and is only interactive while visible.
function makePaperMarkerTexture(count, projectIndex, shortTitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 196;
  const context = canvas.getContext('2d');
  if (!context) return null;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.shadowColor = 'rgba(0, 0, 0, 0.30)';
  context.shadowBlur = 10;
  context.shadowOffsetY = 5;
  context.fillStyle = '#fbfeff';
  context.beginPath();
  context.moveTo(25, 10);
  context.lineTo(111, 10);
  context.lineTo(137, 36);
  context.lineTo(137, 180);
  context.quadraticCurveTo(137, 186, 131, 186);
  context.lineTo(25, 186);
  context.quadraticCurveTo(19, 186, 19, 180);
  context.lineTo(19, 16);
  context.quadraticCurveTo(19, 10, 25, 10);
  context.closePath();
  context.fill();
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
  context.strokeStyle = '#84cfe9';
  context.lineWidth = 3;
  context.stroke();

  // Folded upper-right corner: the familiar paper/news marker silhouette.
  context.fillStyle = '#dff6ff';
  context.beginPath();
  context.moveTo(111, 10);
  context.lineTo(137, 36);
  context.lineTo(117, 36);
  context.quadraticCurveTo(111, 36, 111, 30);
  context.closePath();
  context.fill();
  context.strokeStyle = '#9edcf0';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(111, 10);
  context.lineTo(111, 30);
  context.quadraticCurveTo(111, 36, 117, 36);
  context.lineTo(137, 36);
  context.stroke();

  // Small project number makes each sheet identifiable without a heavy label.
  context.fillStyle = '#d9f2fb';
  context.fillRect(32, 51, 92, 26);
  context.fillStyle = '#287f9f';
  context.font = 'bold 15px Arial, sans-serif';
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillText(count > 1 ? 'PROJECTS' : 'PROJECT', 39, 64);

  context.fillStyle = '#2b86a7';
  context.fillRect(32, 91, 89, 5);
  context.fillStyle = '#a9d9e9';
  context.fillRect(32, 108, 91, 4);
  context.fillRect(32, 122, 77, 4);
  context.fillRect(32, 136, 84, 4);

  if (count > 1) {
    context.fillStyle = '#147fa6';
    context.beginPath();
    context.arc(112, 157, 19, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    context.font = 'bold 21px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(count), 112, 158);
  } else if (projectIndex) {
    context.fillStyle = '#147fa6';
    context.beginPath();
    context.arc(111, 158, 17, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    context.font = 'bold 15px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(projectIndex).padStart(2, '0'), 111, 159);
  }

  if (shortTitle) {
    context.fillStyle = '#5b8190';
    context.font = 'bold 10px Arial, sans-serif';
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(String(shortTitle).slice(0, 13).toUpperCase(), 32, 171);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function getCameraTargetDistance() {
  if (!camera || !cameraLookTarget) return 7.7;
  const position = targetCameraPosition || camera.position;
  const lookTarget = targetCameraLookTarget || cameraLookTarget;
  // During the final surface-focused zoom, the look target moves from the
  // Earth's center onto its surface. Add back the blended radius so zoom stops,
  // marker tiers and wheel sensitivity still use the original globe distance.
  return position.distanceTo(lookTarget) + (earthRadius * cameraFocusBlendProgress);
}

function getProjectMarkerZoomTier(distance) {
  if (distance >= 11.5) return 0;
  if (distance >= 8.5) return 1;
  if (distance >= 6.5) return 2;
  return 3;
}

function buildProjectMarkerClusters(tier) {
  if (!projectLocations.length || !pivot || !THREE) return [];
  const points = projectLocations.map(item => ({
    item,
    direction: latLonVector(Number(item.lat), Number(item.lon), 1).normalize()
  }));
  const angleByTier = [28, 18, 9, 0][tier] || 0;
  const thresholdDot = Math.cos(THREE.MathUtils.degToRad(angleByTier));
  const clusters = [];
  const remaining = new Set(points.map((_, index) => index));

  while (remaining.size) {
    const firstIndex = remaining.values().next().value;
    remaining.delete(firstIndex);
    const members = [points[firstIndex]];
    let center = members[0].direction.clone();
    let changed = true;
    while (changed && angleByTier > 0) {
      changed = false;
      for (const candidateIndex of Array.from(remaining)) {
        const candidate = points[candidateIndex];
        if (center.clone().normalize().dot(candidate.direction) >= thresholdDot) {
          members.push(candidate);
          remaining.delete(candidateIndex);
          center.add(candidate.direction);
          changed = true;
        }
      }
    }
    center.normalize();
    clusters.push({ members, direction: center });
  }
  return clusters;
}

function rebuildProjectMarkers(force) {
  if (!pivot || !THREE) return;
  const tier = getProjectMarkerZoomTier(getCameraTargetDistance());
  if (!force && tier === projectMarkerZoomTier && projectMarkerLayer) return;
  projectMarkerZoomTier = tier;

  // Carry previous base positions forward so groups smoothly split into sheets.
  const previousPositions = new Map();
  if (projectMarkerLayer) {
    projectMarkerLayer.children.forEach(oldMarker => {
      const ids = oldMarker.userData.projectIds || [];
      const oldPosition = oldMarker.userData.basePosition || oldMarker.position;
      ids.forEach(id => previousPositions.set(id, oldPosition.clone()));
    });
    pivot.remove(projectMarkerLayer);
    projectMarkerLayer.traverse(object => {
      if (object.isMesh) {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          if (object.material.map) object.material.map.dispose();
          object.material.dispose();
        }
      }
    });
  }

  projectMarkerLayer = new THREE.Group();
  projectMarkerLayer.name = 'Wii News Channel style floating project papers';
  projectMarkerMeshes = [];
  projectMarkerTransitions = [];
  const clusters = buildProjectMarkerClusters(tier);
  const floatHeight = Math.max(0.12, earthRadius * 0.065);

  clusters.forEach((cluster, clusterIndex) => {
    const count = cluster.members.length;
    const marker = new THREE.Group();
    const normal = cluster.direction.clone().normalize();
    const markerRadius = earthRadius + floatHeight;
    const destination = normal.clone().multiplyScalar(markerRadius);
    const ids = cluster.members.map(member => String(member.item.id));
    const oldPositions = ids.map(id => previousPositions.get(id)).filter(Boolean);
    let source = destination.clone();
    if (oldPositions.length) {
      source.set(0, 0, 0);
      oldPositions.forEach(position => source.add(position));
      source.divideScalar(oldPositions.length);
      if (source.lengthSq() > 0.0001) source.normalize().multiplyScalar(markerRadius);
      else source.copy(destination);
    }

    marker.position.copy(source);
    marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    marker.userData.projectIds = ids;
    marker.userData.basePosition = source.clone();
    marker.userData.normal = normal.clone();
    marker.userData.floatPhase = clusterIndex * 1.71 + (ids.length ? ids[0].length * 0.37 : 0);
    marker.userData.floatHeight = floatHeight;

    // A tiny locator ring and stem connect the floating paper to its country.
    const anchor = new THREE.Mesh(
      new THREE.RingGeometry(0.045, 0.064, 20),
      new THREE.MeshBasicMaterial({ color: 0x83d9f5, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
    );
    anchor.position.z = -floatHeight + 0.012;
    marker.add(anchor);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.006, floatHeight * 0.82, 5),
      new THREE.MeshBasicMaterial({ color: 0x9de7ff, transparent: true, opacity: 0.68, depthWrite: false, toneMapped: false })
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = -floatHeight * 0.48;
    marker.add(stem);

    // Multiple sheets create a physical paper stack when several projects share a region.
    if (count > 1) {
      [-1, 1].forEach((direction, index) => {
        const backPage = new THREE.Mesh(
          new THREE.PlaneGeometry(0.255, 0.315),
          new THREE.MeshBasicMaterial({ color: 0xe8f8ff, transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
        );
        backPage.position.set(direction * 0.026, index === 0 ? 0.018 : -0.018, 0.012 + index * 0.008);
        backPage.rotation.z = direction * 0.075;
        marker.add(backPage);
      });
    }

    const primaryItem = cluster.members[0].item;
    const projectIndex = primaryItem.index || primaryItem.number || '';
    const shortTitle = count > 1 ? '' : (primaryItem.shortTitle || primaryItem.title || 'PROJECT');
    const texture = makePaperMarkerTexture(count, projectIndex, shortTitle);
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.255, 0.315),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.035, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
    );
    paper.position.z = 0.028;
    paper.rotation.z = 0.025;
    paper.userData.projectIds = ids;
    paper.userData.isPickable = false;
    marker.userData.paperMesh = paper;
    marker.add(paper);
    projectMarkerMeshes.push(paper);
    projectMarkerLayer.add(marker);

    if (source.distanceToSquared(destination) > 0.0004) {
      projectMarkerTransitions.push({
        marker,
        from: source.clone(),
        to: destination.clone(),
        started: performance.now(),
        duration: 520
      });
    }
  });

  pivot.add(projectMarkerLayer);
  updateProjectMarkerScale();
  lastProjectMarkerVisibilityUpdate = 0;
}

function updateProjectMarkerTransitions(now) {
  if (!projectMarkerTransitions.length) return;
  projectMarkerTransitions = projectMarkerTransitions.filter(transition => {
    const progress = Math.min(1, (now - transition.started) / transition.duration);
    const eased = progress * progress * (3 - 2 * progress);
    const position = transition.from.clone().lerp(transition.to, eased);
    if (position.lengthSq() > 0.0001) position.normalize().multiplyScalar(earthRadius + Math.max(0.12, earthRadius * 0.065));
    transition.marker.userData.basePosition.copy(position);
    transition.marker.userData.normal.copy(position).normalize();
    transition.marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), transition.marker.userData.normal);
    if (progress >= 1) {
      transition.marker.userData.basePosition.copy(transition.to);
      transition.marker.userData.normal.copy(transition.to).normalize();
      return false;
    }
    return true;
  });
}

function updateProjectMarkerScale() {
  if (!projectMarkerLayer || !camera || !pivot) return;
  const distance = camera.position.distanceTo(pivot.position);
  // Keep the sheets readable without turning them into huge screen-space buttons.
  const scale = THREE.MathUtils.clamp(distance / 8.2, 0.74, 1.34);
  projectMarkerLayer.children.forEach(marker => marker.scale.setScalar(scale));
}

function updateProjectMarkerVisibility(now, force) {
  if (!projectMarkerLayer || !camera || !pivot || !THREE) return;
  // Two checks per tenth of a second are sufficient for project markers and lighter on low-end GPUs.
  if (!force && now - lastProjectMarkerVisibilityUpdate < 65) return;
  lastProjectMarkerVisibilityUpdate = now;

  camera.updateMatrixWorld(true);
  pivot.updateMatrixWorld(true);
  const cameraPosition = new THREE.Vector3();
  const globeCenter = new THREE.Vector3();
  camera.getWorldPosition(cameraPosition);
  pivot.getWorldPosition(globeCenter);
  const projected = new THREE.Vector3();
  const markerWorld = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const toCamera = new THREE.Vector3();
  const rayDirection = new THREE.Vector3();
  const originFromCenter = new THREE.Vector3();
  const occlusionRadius = earthRadius * 0.985;

  projectMarkerLayer.children.forEach(marker => {
    marker.getWorldPosition(markerWorld);
    radial.copy(markerWorld).sub(globeCenter).normalize();
    toCamera.copy(cameraPosition).sub(markerWorld);
    const markerDistance = toCamera.length();
    if (markerDistance <= 0.0001) {
      marker.visible = false;
      if (marker.userData.paperMesh) marker.userData.paperMesh.userData.isPickable = false;
      return;
    }
    const facing = radial.dot(toCamera.multiplyScalar(1 / markerDistance));
    projected.copy(markerWorld).project(camera);
    const insideFrustum = projected.z >= -1 && projected.z <= 1 &&
      Math.abs(projected.x) <= 1.04 && Math.abs(projected.y) <= 1.04;

    // Test the camera-to-paper segment against the Earth sphere. A paper on the far
    // hemisphere is hidden even though the raycaster only contains paper meshes.
    rayDirection.copy(markerWorld).sub(cameraPosition).normalize();
    originFromCenter.copy(cameraPosition).sub(globeCenter);
    const b = originFromCenter.dot(rayDirection);
    const c = originFromCenter.lengthSq() - occlusionRadius * occlusionRadius;
    const discriminant = b * b - c;
    let blockedByEarth = false;
    if (discriminant >= 0) {
      const hitDistance = -b - Math.sqrt(discriminant);
      blockedByEarth = hitDistance > 0.015 && hitDistance < markerDistance - 0.035;
    }

    const visible = facing > 0.075 && insideFrustum && !blockedByEarth;
    marker.visible = visible;
    if (marker.userData.paperMesh) {
      marker.userData.paperMesh.userData.isPickable = visible;
      marker.userData.paperMesh.visible = visible;
    }
  });
}

function updateProjectMarkerFloat(now) {
  if (!projectMarkerLayer) return;
  const time = now * 0.001;
  projectMarkerLayer.children.forEach(marker => {
    const base = marker.userData.basePosition;
    const normal = marker.userData.normal;
    if (!base || !normal) return;
    const phase = marker.userData.floatPhase || 0;
    const bob = Math.sin(time * 1.55 + phase) * 0.026;
    marker.position.copy(base).addScaledVector(normal, bob);
    if (marker.userData.paperMesh) {
      marker.userData.paperMesh.rotation.z = 0.025 + Math.sin(time * 1.1 + phase) * 0.018;
    }
  });
}

function getProjectScreenPosition(projectId) {
  if (!projectMarkerLayer || !camera || !host || !THREE || !projectId) return null;
  camera.updateMatrixWorld(true);
  pivot.updateMatrixWorld(true);
  const marker = projectMarkerLayer.children.find(item => (item.userData.projectIds || []).includes(String(projectId)));
  if (!marker || !marker.visible) return null;
  const worldPosition = new THREE.Vector3();
  marker.getWorldPosition(worldPosition);
  const projected = worldPosition.clone().project(camera);
  if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1.1 || Math.abs(projected.y) > 1.1) return null;
  const rect = host.getBoundingClientRect();
  return { x: (projected.x * 0.5 + 0.5) * rect.width, y: (-projected.y * 0.5 + 0.5) * rect.height, visible: true };
}

function setProjectLocations(locations) {
  projectLocations = Array.isArray(locations)
    ? locations.filter(item => item && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)) && item.id)
    : [];
  if (initialized && pivot) rebuildProjectMarkers(true);
}

function pickProjectMarker(clientX, clientY, canvas) {
  if (!renderer || !camera || !projectMarkerMeshes.length || !THREE) return;
  // Re-evaluate against the exact current camera/globe pose before accepting a click.
  updateProjectMarkerVisibility(performance.now(), true);
  camera.updateMatrixWorld(true);
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const pointer = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(pointer, camera);
  const selectableMeshes = projectMarkerMeshes.filter(mesh => mesh.visible && mesh.userData.isPickable);
  if (!selectableMeshes.length) return;
  const intersections = raycaster.intersectObjects(selectableMeshes, false);
  if (!intersections.length) return;
  const ids = intersections[0].object.userData.projectIds || [];
  if (ids.length) {
    window.dispatchEvent(new CustomEvent('makii:project-marker-select', { detail: { projectIds: ids } }));
  }
}

function getCameraSurfaceFocusFrame() {
  if (!camera || !pivot || !THREE) {
    return {
      east: new THREE.Vector3(1, 0, 0),
      north: new THREE.Vector3(0, 1, 0),
      normal: new THREE.Vector3(0, 0, 1)
    };
  }

  // The camera composition is intentionally elevated. Use the exact center
  // screen ray / Earth-sphere intersection as the geographic target, rather
  // than aiming at an arbitrary world axis or the center of the model bounds.
  camera.updateMatrixWorld(true);
  pivot.updateMatrixWorld(true);

  const cameraOrigin = new THREE.Vector3();
  const cameraDirection = new THREE.Vector3();
  const sphereCenter = new THREE.Vector3();
  camera.getWorldPosition(cameraOrigin);
  camera.getWorldDirection(cameraDirection).normalize();
  pivot.getWorldPosition(sphereCenter);

  const originFromCenter = cameraOrigin.sub(sphereCenter);
  const b = originFromCenter.dot(cameraDirection);
  const c = originFromCenter.lengthSq() - (earthRadius * earthRadius);
  const discriminant = (b * b) - c;
  if (discriminant < 0) return null;

  const root = Math.sqrt(discriminant);
  let distance = -b - root;
  if (distance <= 0) distance = -b + root;
  if (distance <= 0) return null;

  const targetNormal = originFromCenter
    .addScaledVector(cameraDirection, distance)
    .normalize();

  // Build the destination frame in the pivot parent's local coordinates.
  // Its north vector is the camera's actual screen-up projected onto the
  // tangent plane. This removes the arbitrary roll left by shortest-arc
  // vector alignment, especially when selecting countries on the far side.
  const parentWorldQuaternion = new THREE.Quaternion();
  if (pivot.parent) pivot.parent.getWorldQuaternion(parentWorldQuaternion);
  const worldToParent = parentWorldQuaternion.invert();
  targetNormal.applyQuaternion(worldToParent).normalize();

  const cameraScreenUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  cameraScreenUp.applyQuaternion(worldToParent).normalize();
  const targetNorth = cameraScreenUp
    .addScaledVector(targetNormal, -cameraScreenUp.dot(targetNormal));

  if (targetNorth.lengthSq() < 1e-8) {
    const cameraScreenRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    cameraScreenRight.applyQuaternion(worldToParent).normalize();
    targetNorth.crossVectors(targetNormal, cameraScreenRight).normalize();
  } else {
    targetNorth.normalize();
  }

  const targetEast = new THREE.Vector3().crossVectors(targetNorth, targetNormal).normalize();
  targetNorth.crossVectors(targetNormal, targetEast).normalize();

  return { east: targetEast, north: targetNorth, normal: targetNormal };
}

function getGeographicTangentFrame(latitude, longitude) {
  // This basis follows the UV layout of Earth.glb + earth-map.png:
  // u=(longitude+180)/360, v=(90-latitude)/180. The sign convention is
  // deliberately shared by paper markers, country aiming and the lat/long grid.
  const lat = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(Number(latitude), -89.9999, 89.9999));
  const lon = THREE.MathUtils.degToRad(Number(longitude));
  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);

  const normal = new THREE.Vector3(-cosLat * cosLon, sinLat, cosLat * sinLon).normalize();
  const east = new THREE.Vector3(sinLon, 0, cosLon).normalize();
  const north = new THREE.Vector3(sinLat * cosLon, cosLat, -sinLat * sinLon).normalize();
  return { east, north, normal };
}

function aimAt(latitude, longitude) {
  if (!pivot || !THREE || !globeHomeQuaternion) return;
  const sourceFrame = getGeographicTangentFrame(latitude, longitude);
  const targetFrame = getCameraSurfaceFocusFrame();
  if (!targetFrame) return;

  // Solve the selected surface normal using only the two supported axes.
  // First yaw brings its horizontal component toward the camera; then pitch
  // brings its latitude onto the camera's slightly elevated center-screen ray.
  const source = sourceFrame.normal.clone().applyQuaternion(globeHomeQuaternion).normalize();
  const target = targetFrame.normal.clone().normalize();
  const horizontalLength = Math.hypot(source.x, source.z);
  const toYaw = horizontalLength > 1e-7
    ? Math.atan2(-source.x, source.z)
    : globeYawAngle;
  const afterYawZ = Math.max(1e-7, horizontalLength);
  const sourceYZAngle = Math.atan2(afterYawZ, source.y);
  const targetYZAngle = Math.atan2(target.z, target.y);
  const toPitch = THREE.MathUtils.clamp(targetYZAngle - sourceYZAngle, -GLOBE_PITCH_LIMIT, GLOBE_PITCH_LIMIT);
  // Use the nearest equivalent longitude so focusing a project never makes an
  // unnecessary full revolution if the user has already spun the globe.
  const nearestYaw = toYaw + Math.round((globeYawAngle - toYaw) / (Math.PI * 2)) * Math.PI * 2;

  globeOrientationTween = {
    fromYaw: globeYawAngle,
    fromPitch: globePitchAngle,
    toYaw: nearestYaw,
    toPitch,
    started: performance.now(),
    duration: 1150
  };
  clearRotationMomentum();
}

function updateLabel() {
  if (!labelEl || !renderer || !camera || !markerGroup || !markerGroup.visible) {
    if (labelEl) labelEl.classList.remove('is-visible');
    return;
  }
  const worldPosition = new THREE.Vector3();
  markerGroup.getWorldPosition(worldPosition);
  const cameraPosition = new THREE.Vector3();
  camera.getWorldPosition(cameraPosition);
  const surfaceNormal = worldPosition.clone().sub(pivot.position).normalize();
  const toCamera = cameraPosition.sub(worldPosition).normalize();
  const projected = worldPosition.clone().project(camera);
  if (surfaceNormal.dot(toCamera) < 0.12 || projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1.05 || Math.abs(projected.y) > 1.05) {
    labelEl.classList.remove('is-visible');
    return;
  }
  labelEl.style.left = ((projected.x * 0.5 + 0.5) * viewWidth) + 'px';
  labelEl.style.top = ((-projected.y * 0.5 + 0.5) * viewHeight) + 'px';
  labelEl.classList.add('is-visible');
}

function resize() {
  if (!renderer || !host || !camera) return;
  const width = Math.max(1, host.clientWidth);
  const height = Math.max(1, host.clientHeight);
  viewWidth = width;
  viewHeight = height;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function pointerDistance(first, second) {
  const dx = first.x - second.x;
  const dy = first.y - second.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function clearRotationMomentum() {
  globeYawVelocity = 0;
  globePitchVelocity = 0;
}

function setProjectorCardLocked(locked) {
  const nextLocked = !!locked;
  if (projectorCardLocked === nextLocked) return;
  projectorCardLocked = nextLocked;

  if (nextLocked) {
    // Discard any drag/pinch already in progress so closing the card cannot
    // resume a stale pointer gesture or fling the Earth unexpectedly.
    activePointers.clear();
    dragPointerId = null;
    lastDragPoint = null;
    lastPinchDistance = 0;
    lastPointerMoveTime = 0;
    clearRotationMomentum();
    if (renderer && renderer.domElement) renderer.domElement.style.cursor = 'default';
  } else {
    // Unlock without resetting yaw, pitch, zoom, or the selected project.
    if (renderer && renderer.domElement) renderer.domElement.style.cursor = 'grab';
  }
}

// Resolve the surface patch that the user is zooming toward. Pointer-based
// zoom uses the exact ray beneath the cursor; button/keyboard zoom falls back
// to a selected project marker or the center of the current view.
function getZoomFocusSurface(clientX, clientY) {
  if (!camera || !pivot || !THREE || !renderer || !renderer.domElement) return null;
  camera.updateMatrixWorld(true);
  pivot.updateMatrixWorld(true);

  const globeCenter = pivot.getWorldPosition(new THREE.Vector3());
  const canvas = renderer.domElement;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  let hitPoint = null;
  const hasPointer = Number.isFinite(Number(clientX)) && Number.isFinite(Number(clientY));

  // A selected marker is the most useful focus for discrete zoom buttons.
  if (!hasPointer && markerGroup && markerGroup.visible) {
    const markerPosition = markerGroup.getWorldPosition(new THREE.Vector3());
    const markerNormal = markerPosition.sub(globeCenter).normalize();
    hitPoint = globeCenter.clone().addScaledVector(markerNormal, earthRadius);
  }

  function intersectAt(x, y) {
    const pointer = new THREE.Vector2(
      ((x - rect.left) / rect.width) * 2 - 1,
      -((y - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectSphere(
      new THREE.Sphere(globeCenter, earthRadius),
      new THREE.Vector3()
    );
  }

  if (!hitPoint && hasPointer) hitPoint = intersectAt(Number(clientX), Number(clientY));
  // If the pointer is outside the globe silhouette, use the screen center so
  // the last zoom stage still reframes the visible front surface naturally.
  if (!hitPoint) hitPoint = intersectAt(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5);
  if (!hitPoint) return null;

  const worldNormal = hitPoint.clone().sub(globeCenter).normalize();
  const pivotWorldQuaternion = pivot.getWorldQuaternion(new THREE.Quaternion());
  const worldToPivot = pivotWorldQuaternion.clone().invert();
  const localNormal = worldNormal.clone().applyQuaternion(worldToPivot).normalize();

  // Keep geographic north at the top of the close view. At the exact poles,
  // north is undefined, so use the local X tangent as a stable fallback.
  let localNorth = new THREE.Vector3(0, 1, 0)
    .addScaledVector(localNormal, -localNormal.y);
  if (localNorth.lengthSq() < 1e-8) {
    localNorth.set(1, 0, 0).addScaledVector(localNormal, -localNormal.x);
  }
  localNorth.normalize();
  const worldNorth = localNorth.applyQuaternion(pivotWorldQuaternion).normalize();

  return {
    point: hitPoint.clone(),
    normal: worldNormal,
    north: worldNorth
  };
}

// Keep the original camera composition at ordinary zoom levels. Only during
// the final push do we shift the camera toward the exact visible surface patch
// being zoomed, placing that patch in the center and facing it head-on. This
// does not rotate the Earth, orbit to its far side, or change drag controls.
function syncFixedCameraPosition(distance, now) {
  if (!camera || !THREE || !cameraLookTarget || !targetCameraLookTarget || !cameraHomeLookTarget || !cameraHomeOffset || !targetCameraPosition || !cameraHomeUp || !targetCameraUp) return;
  const safeDistance = Math.max(0.001, Number(distance) || getCameraTargetDistance());
  const timestamp = Number.isFinite(Number(now)) ? Number(now) : performance.now();
  const zoomProgress = THREE.MathUtils.clamp(
    (GLOBE_FRONT_ZOOM_START - safeDistance) / (GLOBE_FRONT_ZOOM_START - GLOBE_ZOOM_MIN),
    0,
    1
  );
  const zoomEase = zoomProgress * zoomProgress * (3 - 2 * zoomProgress);

  // A selected project takes priority over a transient pointer-zoom target.
  // It starts only after the Earth has completed its existing geographic aim,
  // so the camera moves toward the correct country on the visible hemisphere.
  let focusPoint = closeZoomFocusPoint;
  let focusNormal = closeZoomFocusNormal;
  let focusUp = closeZoomFocusUp;
  let easedProgress = focusPoint ? zoomEase : 0;
  if (projectSelectionCameraFocus) {
    const rawSelectionProgress = THREE.MathUtils.clamp(
      (timestamp - projectSelectionCameraFocus.started) / projectSelectionCameraFocus.duration,
      0,
      1
    );
    easedProgress = rawSelectionProgress * rawSelectionProgress * (3 - 2 * rawSelectionProgress);
    focusPoint = projectSelectionCameraFocus.point;
    focusNormal = projectSelectionCameraFocus.normal;
    focusUp = projectSelectionCameraFocus.up;
  }

  cameraFocusBlendProgress = focusPoint && focusNormal && focusUp ? easedProgress : 0;

  if (easedProgress > 0 && focusPoint && focusNormal && focusUp) {
    // Move the look target onto the exact selected/zoomed surface location.
    // Preserve the same camera-to-globe distance, so this is a reframing, not
    // an extra zoom or a trip to another side of the Earth.
    targetCameraLookTarget.copy(cameraHomeLookTarget).lerp(focusPoint, easedProgress);

    const homeDirection = cameraHomeOffset.clone().normalize();
    const viewDirection = homeDirection.lerp(focusNormal, easedProgress).normalize();
    const viewDistance = Math.max(0.08, safeDistance - (earthRadius * easedProgress));
    targetCameraPosition.copy(targetCameraLookTarget).addScaledVector(viewDirection, viewDistance);

    // Keep geographic north upright while the camera turns toward the country.
    const upRotation = new THREE.Quaternion().setFromUnitVectors(
      cameraHomeUp.clone().normalize(),
      focusUp.clone().normalize()
    );
    const partialUpRotation = new THREE.Quaternion().slerpQuaternions(
      new THREE.Quaternion(),
      upRotation,
      easedProgress
    );
    targetCameraUp.copy(cameraHomeUp).applyQuaternion(partialUpRotation).normalize();
  } else {
    cameraFocusBlendProgress = 0;
    targetCameraLookTarget.copy(cameraHomeLookTarget);
    targetCameraPosition.copy(cameraHomeLookTarget).add(cameraHomeOffset.clone().setLength(safeDistance));
    targetCameraUp.copy(cameraHomeUp);
  }
}

// Projected Earth radius in CSS pixels. Drag angles scale with the visible
// globe, keeping the same hand-to-globe response at different zoom levels.
function getProjectedGlobeRadius(canvas) {
  if (!THREE || !canvas || !camera || !pivot) return 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return 1;
  camera.updateMatrixWorld(true);
  pivot.updateMatrixWorld(true);
  const globeCenter = pivot.getWorldPosition(new THREE.Vector3());
  const cameraPosition = camera.getWorldPosition(new THREE.Vector3());
  const distance = Math.max(0.001, cameraPosition.distanceTo(globeCenter));
  const fovRadians = THREE.MathUtils.degToRad(camera.fov);
  return Math.max(1, (earthRadius / distance) * (rect.height / (2 * Math.tan(fovRadians * 0.5))));
}

function setGlobeOrientation(nextYaw, nextPitch) {
  if (!THREE || !pivot || !globeHomeQuaternion || !Number.isFinite(nextYaw) || !Number.isFinite(nextPitch)) {
    return { yawDelta: 0, pitchDelta: 0, pitchBlocked: false };
  }
  const previousYaw = globeYawAngle;
  const previousPitch = globePitchAngle;
  globeYawAngle = nextYaw;
  globePitchAngle = THREE.MathUtils.clamp(nextPitch, -GLOBE_PITCH_LIMIT, GLOBE_PITCH_LIMIT);

  // Compose only yaw and pitch. Pitch is applied in the camera's fixed
  // horizontal plane; this keeps the north/south travel stable at every yaw.
  // There is intentionally no third (roll) axis.
  const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), globeYawAngle);
  const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), globePitchAngle);
  pivot.quaternion.copy(pitch).multiply(yaw).multiply(globeHomeQuaternion).normalize();

  const pitchDelta = globePitchAngle - previousPitch;
  return {
    yawDelta: globeYawAngle - previousYaw,
    pitchDelta,
    pitchBlocked: Math.abs((nextPitch - previousPitch) - pitchDelta) > 1e-8
  };
}

function rotateGlobeBy(yawDelta, pitchDelta) {
  if (!Number.isFinite(yawDelta) || !Number.isFinite(pitchDelta) || !pivot) {
    return { yawDelta: 0, pitchDelta: 0, pitchBlocked: false };
  }
  return setGlobeOrientation(globeYawAngle + yawDelta, globePitchAngle + pitchDelta);
}

function clampVelocity(value) {
  return THREE.MathUtils.clamp(value, -GLOBE_MAX_ANGULAR_VELOCITY, GLOBE_MAX_ANGULAR_VELOCITY);
}

function applyGlobeDrag(deltaX, deltaY, sampleDelta, canvas) {
  if (!pivot || !THREE || !canvas || !Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
  if (Math.abs(deltaX) < 0.01 && Math.abs(deltaY) < 0.01) return;
  const radius = getProjectedGlobeRadius(canvas);
  // One projected radius corresponds to 90 degrees. A vertical drag can
  // travel the full 180-degree arc from one pole to the other, but cannot pass
  // either endpoint. Horizontal longitude remains continuously rotatable.
  const radiansPerPixel = (Math.PI / 2) / radius;
  const requestedYaw = deltaX * radiansPerPixel;
  const requestedPitch = deltaY * radiansPerPixel;
  const applied = rotateGlobeBy(requestedYaw, requestedPitch);

  if (sampleDelta > 0) {
    const sampledYawSpeed = clampVelocity(applied.yawDelta / sampleDelta);
    const sampledPitchSpeed = clampVelocity(applied.pitchDelta / sampleDelta);
    globeYawVelocity += (sampledYawSpeed - globeYawVelocity) * GLOBE_DRAG_VELOCITY_BLEND;
    if (applied.pitchBlocked) {
      // Do not store momentum pushing farther into a pole. Longitude remains
      // independent, so a diagonal drag can still spin along the equator.
      globePitchVelocity = 0;
    } else {
      globePitchVelocity += (sampledPitchSpeed - globePitchVelocity) * GLOBE_DRAG_VELOCITY_BLEND;
    }
  }
}

function focusGlobeControls() {
  const canvas = renderer && renderer.domElement
    ? renderer.domElement
    : (host ? host.querySelector('canvas') : null);
  if (!isOpen || !canvas) return;
  try {
    canvas.focus({ preventScroll: true });
  } catch (_) {
    canvas.focus();
  }
  canvas.style.cursor = 'grab';
}

function enableGlobeControls(canvas) {
  if (!canvas) return;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Globo 3D interactivo. Arrastra horizontalmente para explorar los 360 grados de longitud y verticalmente para recorrer los 180 grados entre el Polo Norte y el Polo Sur. La cámara permanece fija; no hay giro lateral del modelo. Usa la rueda o pellizca para zoom.');
  canvas.title = 'Arrastra horizontalmente para girar 360° · Arrastra verticalmente entre los polos (180°) · Sin roll · Cámara fija · Rueda o pellizco para zoom';
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  let pointerClickCandidate = null;

  canvas.addEventListener('pointerdown', event => {
    if (!isOpen || projectorCardLocked || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    if (canvas.focus) { try { canvas.focus({ preventScroll: true }); } catch (_) { canvas.focus(); } }
    try { canvas.setPointerCapture(event.pointerId); } catch (_) {}

    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activePointers.size === 1) {
      pointerClickCandidate = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    } else {
      pointerClickCandidate = null;
    }
    // Direct manipulation takes over if the visitor grabs the Earth during
    // an automatic project-focus or reset transition. A real drag also releases
    // the selected-country camera framing, returning to the original composition.
    if (globeOrientationTween) globeOrientationTween = null;
    pendingProjectCameraFocusItem = null;
    clearRotationMomentum();
    lastPointerMoveTime = performance.now();

    if (activePointers.size === 1) {
      dragPointerId = event.pointerId;
      lastDragPoint = { x: event.clientX, y: event.clientY };
      canvas.style.cursor = 'grabbing';
    } else if (activePointers.size === 2) {
      // Pinch gestures control zoom only; they must not rotate or fling the globe.
      dragPointerId = null;
      lastDragPoint = null;
      const points = Array.from(activePointers.values());
      lastPinchDistance = pointerDistance(points[0], points[1]);
    }
  });

  canvas.addEventListener('pointermove', event => {
    if (projectorCardLocked || !activePointers.has(event.pointerId) || !isOpen) return;
    event.preventDefault();
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointers.size >= 2) {
      const points = Array.from(activePointers.values());
      const distance = pointerDistance(points[0], points[1]);
      if (lastPinchDistance > 0) zoomBy((lastPinchDistance - distance) * 0.005, (points[0].x + points[1].x) * 0.5, (points[0].y + points[1].y) * 0.5);
      lastPinchDistance = distance;
      lastPointerMoveTime = performance.now();
      return;
    }

    if (event.pointerId !== dragPointerId || !pivot) return;
    if (pointerClickCandidate && pointerClickCandidate.id === event.pointerId && Math.hypot(event.clientX - pointerClickCandidate.x, event.clientY - pointerClickCandidate.y) > 6) {
      pointerClickCandidate.moved = true;
      if (projectSelectionCameraFocus) clearProjectSelectionCameraFocus(true);
    }
    const moveTime = performance.now();
    const rawSampleDelta = lastPointerMoveTime ? (moveTime - lastPointerMoveTime) / 1000 : 1 / 60;
    // A pause while the pointer is held still should not turn the previous flick
    // into a delayed launch when the visitor finally releases the button.
    if (rawSampleDelta > 0.12) clearRotationMomentum();
    const sampleDelta = THREE.MathUtils.clamp(rawSampleDelta, 1 / 240, 0.06);
    lastPointerMoveTime = moveTime;

    // Independent geographic controls: horizontal movement changes longitude;
    // vertical movement changes latitude and is clamped only at the two poles.
    if (lastDragPoint) {
      applyGlobeDrag(event.clientX - lastDragPoint.x, event.clientY - lastDragPoint.y, sampleDelta, canvas);
    }
    lastDragPoint = { x: event.clientX, y: event.clientY };
  });

  function finishPointer(event) {
    if (!activePointers.has(event.pointerId)) return;
    if (event.type === 'pointerup' && pointerClickCandidate && pointerClickCandidate.id === event.pointerId && !pointerClickCandidate.moved && activePointers.size === 1) {
      pickProjectMarker(event.clientX, event.clientY, canvas);
    }
    if (pointerClickCandidate && pointerClickCandidate.id === event.pointerId) pointerClickCandidate = null;
    activePointers.delete(event.pointerId);
    if (activePointers.size === 1) {
      const remaining = activePointers.entries().next().value;
      dragPointerId = remaining[0];
      lastDragPoint = { x: remaining[1].x, y: remaining[1].y };
      lastPointerMoveTime = performance.now();
      // Coming out of a two-finger pinch should not fling or rotate the globe.
      clearRotationMomentum();
      lastPinchDistance = 0;
      canvas.style.cursor = 'grabbing';
    } else if (activePointers.size === 0) {
      dragPointerId = null;
      lastDragPoint = null;
      lastPinchDistance = 0;
      // A normal release keeps momentum; cancellations and long holds do not.
      if (event.type !== 'pointerup' || performance.now() - lastPointerMoveTime > 0.12 * 1000) {
        clearRotationMomentum();
      }
      lastPointerMoveTime = 0;
      canvas.style.cursor = 'grab';
    }
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);
  canvas.addEventListener('lostpointercapture', finishPointer);

  canvas.addEventListener('wheel', event => {
    if (!isOpen) return;
    event.preventDefault();
    if (projectorCardLocked) return;
    const multiplier = event.deltaMode === 1 ? 16 : (event.deltaMode === 2 ? viewHeight : 1);
    zoomBy(event.deltaY * multiplier * 0.0032, event.clientX, event.clientY);
  }, { passive: false });

  canvas.addEventListener('keydown', event => {
    if (!isOpen) return;
    if (projectorCardLocked) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'].includes(event.key)) {
        event.preventDefault();
      }
      return;
    }
    const rotationStep = 0.085;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      globeOrientationTween = null;
      pendingProjectCameraFocusItem = null;
      clearProjectSelectionCameraFocus(true);
      clearRotationMomentum();
      if (!pivot) return;
      if (event.key === 'ArrowLeft') rotateGlobeBy(-rotationStep, 0);
      if (event.key === 'ArrowRight') rotateGlobeBy(rotationStep, 0);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      // Up/down move between the North and South Pole, stopping at each end.
      event.preventDefault();
      pendingProjectCameraFocusItem = null;
      clearProjectSelectionCameraFocus(true);
      rotateGlobeBy(0, event.key === 'ArrowUp' ? -rotationStep : rotationStep);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      stepZoom(-1);
    } else if (event.key === '-') {
      event.preventDefault();
      stepZoom(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      resetView();
    }
  });
}

function animate(now) {
  if (!isOpen || !renderer || !scene || !camera) return;
  frameId = window.requestAnimationFrame(animate);
  const delta = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.05) : 0.016;
  lastFrameTime = now;

  if (globeOrientationTween && pivot) {
    const progress = Math.min(1, (now - globeOrientationTween.started) / globeOrientationTween.duration);
    const eased = progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    setGlobeOrientation(
      THREE.MathUtils.lerp(globeOrientationTween.fromYaw, globeOrientationTween.toYaw, eased),
      THREE.MathUtils.lerp(globeOrientationTween.fromPitch, globeOrientationTween.toPitch, eased)
    );
    clearRotationMomentum();
    if (progress >= 1) {
      setGlobeOrientation(globeOrientationTween.toYaw, globeOrientationTween.toPitch);
      globeOrientationTween = null;
      if (pendingProjectCameraFocusItem) {
        const selectedItem = pendingProjectCameraFocusItem;
        pendingProjectCameraFocusItem = null;
        beginProjectSelectionCameraFocus(selectedItem);
      }
    }
  } else if (!projectorCardLocked && activePointers.size === 0 && (Math.abs(globeYawVelocity) > GLOBE_INERTIA_STOP_SPEED || Math.abs(globePitchVelocity) > GLOBE_INERTIA_STOP_SPEED)) {
    const requestedPitch = globePitchVelocity * delta;
    const applied = rotateGlobeBy(globeYawVelocity * delta, requestedPitch);
    if (applied.pitchBlocked) globePitchVelocity = 0;
    globeYawVelocity *= Math.exp(-GLOBE_INERTIA_FRICTION * delta);
    globePitchVelocity *= Math.exp(-GLOBE_INERTIA_FRICTION * delta);
    if (Math.abs(globeYawVelocity) < GLOBE_INERTIA_STOP_SPEED && Math.abs(globePitchVelocity) < GLOBE_INERTIA_STOP_SPEED) {
      clearRotationMomentum();
    }
  }

  if (projectSelectionCameraFocus) {
    syncFixedCameraPosition(projectSelectionCameraFocus.distance, now);
  }

  // Camera motion is normally a straight dolly. Only during the final zoom
  // push does its position, look target and up direction ease toward the
  // geographic surface patch captured beneath the zoom gesture.
  if (camera && targetCameraPosition && cameraLookTarget && targetCameraLookTarget) {
    const cameraEase = 1 - Math.exp(-delta * 7.5);
    camera.position.lerp(targetCameraPosition, cameraEase);
    cameraLookTarget.lerp(targetCameraLookTarget, cameraEase);
    if (targetCameraUp && camera.up.lengthSq() > 1e-8) {
      const currentUp = camera.up.clone().normalize();
      const upStep = new THREE.Quaternion().setFromUnitVectors(
        currentUp,
        targetCameraUp.clone().normalize()
      );
      const easedUpStep = new THREE.Quaternion().slerpQuaternions(
        new THREE.Quaternion(),
        upStep,
        cameraEase
      );
      camera.up.copy(currentUp.applyQuaternion(easedUpStep).normalize());
    }
    camera.lookAt(cameraLookTarget);
    camera.updateMatrixWorld(true);
  }

  updateSolarEntryMotion(now);
  const elapsed = now / 1000;
  if (earthHologramUniforms) {
    // Respect reduced-motion while keeping the holographic material fully visible.
    earthHologramUniforms.uMakiiHoloTime.value = reducedMotion ? 0 : elapsed;
  }
  for (let i = 0; i < spaceShellMaterials.length; i++) {
    const material = spaceShellMaterials[i];
    if (material && material.uniforms && material.uniforms.uTime) material.uniforms.uTime.value = elapsed;
  }
  if (spaceStars) {
    // A tiny parallax layer reinforces the slow texture drift without turning into a star tunnel.
    spaceStars.rotation.y += delta * 0.0034;
    spaceStars.rotation.x = Math.sin(elapsed * 0.035) * 0.0025;
  }
  if (sunMaterial && sunMaterial.uniforms && sunMaterial.uniforms.uTime) sunMaterial.uniforms.uTime.value = elapsed;
  if (sunGroup && camera) sunGroup.quaternion.copy(camera.quaternion);
  if (solarRayMaterial && solarRayGroup && camera) {
    solarRayGroup.updateMatrixWorld(true);
    solarRayMaterial.uniforms.uTime.value = now / 1000;
    solarRayMaterial.uniforms.uCameraLocal.value.copy(solarRayGroup.worldToLocal(camera.position.clone()));
  }

  if (markerRing) {
    const pulse = 1 + Math.sin(now * 0.004) * 0.11;
    markerRing.scale.setScalar(pulse);
    markerRing.material.opacity = 0.72 + (Math.sin(now * 0.004) + 1) * 0.12;
  }
  if (projectMarkerLayer) {
    const nextMarkerTier = getProjectMarkerZoomTier(getCameraTargetDistance());
    if (nextMarkerTier !== projectMarkerZoomTier) rebuildProjectMarkers(false);
    updateProjectMarkerTransitions(now);
    updateProjectMarkerFloat(now);
    updateProjectMarkerScale();
    updateProjectMarkerVisibility(now, false);
  }
  renderer.render(scene, camera);
  if (initialized) hideLoader();
  updateLabel();
}

function startAnimation() {
  if (frameId) window.cancelAnimationFrame(frameId);
  lastFrameTime = 0;
  frameId = window.requestAnimationFrame(animate);
}

function stopAnimation() {
  if (frameId) window.cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrameTime = 0;
}

async function initialize3D() {
  const [threeModule, loaderModule] = await Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js')
  ]);
  THREE = threeModule;
  const GLTFLoader = loaderModule.GLTFLoader;
  reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const spaceTexturePromise = loadSpaceTexture();
  const sunMaskPromise = loadSunMaskTexture();

  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setClearColor(0x000000, 0);
  host.insertBefore(renderer.domElement, labelEl);
  enableGlobeControls(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 150);
  // A wider view keeps the planet rising from the lower frame while the 3D sky fills the top.
  camera.position.set(0, 0.8, 7.7);
  cameraLookTarget = new THREE.Vector3(0, 0.8, 0);
  targetCameraLookTarget = cameraLookTarget.clone();
  camera.up.set(0, 1, 0);
  camera.lookAt(cameraLookTarget);
  // Keep the exact initial camera pose and viewing angle. Globe movement stays
  // independent; only the final zoom stage may reframe a surface focus point.
  cameraHomePosition = camera.position.clone();
  cameraHomeLookTarget = cameraLookTarget.clone();
  cameraHomeOffset = cameraHomePosition.clone().sub(cameraHomeLookTarget);
  cameraHomeUp = camera.up.clone();
  targetCameraUp = cameraHomeUp.clone();
  targetCameraPosition = camera.position.clone();
  closeZoomFocusPoint = null;
  closeZoomFocusNormal = null;
  closeZoomFocusUp = null;
  cameraFocusBlendProgress = 0;
  globeYawAngle = 0;
  globePitchAngle = 0;
  globeOrientationTween = null;
  clearRotationMomentum();
  spaceTexture = await spaceTexturePromise;
  sunMaskTexture = await sunMaskPromise;
  fallbackSpaceSky = makeSpaceEnvironment();

  // Low blue fill keeps the night side readable; the stronger warm directional light shapes a clear day/night boundary.
  scene.add(new THREE.AmbientLight(0x1d3150, 0.24));
  sunLight = new THREE.DirectionalLight(0xffd3a0, 3.65);
  sunLight.position.set(-6.0, 3.25, 4.15);
  sunLight.target.position.set(0, -0.55, 0);
  scene.add(sunLight);
  scene.add(sunLight.target);
  const rimLight = new THREE.PointLight(0x168fda, 8.5, 13, 2);
  rimLight.position.set(3, -1.4, -2);
  scene.add(rimLight);

  const loader = new GLTFLoader();
  const [texture, gltf, atmosphereGltf, sunGltf] = await Promise.all([
    makeEarthTexture(),
    loadGLTF(loader, new URL('Earth.glb', ASSET_BASE).href),
    loadGLTF(loader, new URL('atmostphere.glb', ATMOSPHERE_BASE).href).catch(error => {
      console.warn('[Makii UI3D] atmostphere.glb no se pudo cargar; se conservará el espacio procedural.', error);
      return null;
    }),
    loadGLTF(loader, new URL('Sun.glb', SUN_BASE).href).catch(error => {
      console.warn('[Makii UI3D] Sun.glb no se pudo cargar; se usará un resplandor procedural.', error);
      return null;
    })
  ]);

  const model = gltf.scene;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z);
  const scale = 4.1 / largest;
  earthRadius = (largest * scale) / 2;
  model.position.sub(center);
  const normalizedModel = new THREE.Group();
  normalizedModel.scale.setScalar(scale);
  normalizedModel.add(model);

  earthMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    color: 0xffffff,
    emissive: new THREE.Color(0x007da8),
    emissiveMap: texture,
    emissiveIntensity: 0.19,
    roughness: 0.58,
    metalness: 0.18
  });
  installHolographicEarthShader(earthMaterial);
  model.traverse(object => {
    if (object.isMesh) {
      object.material = earthMaterial;
      object.castShadow = false;
      object.receiveShadow = false;
      object.frustumCulled = false;
    }
  });

  if (atmosphereGltf) {
    // Keep the procedural shell underneath the GLB; it guarantees that the full viewport
    // remains filled if the imported dome has an opening or a clipped horizon.
    addSpaceEnvironmentModel(atmosphereGltf);
  }

  pivot = new THREE.Group();
  pivot.position.set(0, -0.55, 0);
  scene.add(pivot);
  globeHomeQuaternion = pivot.quaternion.clone();
  globeYawAngle = 0;
  globePitchAngle = 0;
  clearRotationMomentum();
  pivot.updateMatrixWorld(true);
  pivot.add(normalizedModel);
  pivot.add(makeLatLongGrid(earthRadius * 1.006));
  pivot.add(makeAtmosphere(earthRadius * 1.045));
  makeMarker(0, 0);
  addSolarObjects(sunGltf);
  if (projectLocations.length) rebuildProjectMarkers(true);

  initialized = true;
  failed = false;
  if (loaderTitleEl) loaderTitleEl.textContent = 'SISTEMA HOLOGRÁFICO LISTO';
  if (loaderStatusEl) loaderStatusEl.textContent = 'Sincronizando escena y primera imagen…';
  if (loaderPercentEl) loaderPercentEl.textContent = '100%';
  setFallbackVisible(false);
  setStatus('● UI3D ONLINE');
  resize();
  if (reducedMotion) setStatus('● UI3D READY');
}

function handleFailure(error) {
  failed = true;
  initialized = false;
  setLoaderError();
  setFallbackVisible(true);
  setStatus('● VISTA DE RESPALDO');
  if (renderer) {
    try { renderer.dispose(); } catch (_) {}
    if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }
  renderer = null;
  console.error('[Makii UI3D] No se pudo cargar Three.js o Earth.glb. Se conserva la esfera de respaldo.', error);
}

function onOpen() {
  isOpen = true;
  if (!initialized && !failed) showLoader();
  if (failed) { setLoaderError(); return; }
  if (!initializing && !initialized) {
    setStatus('● CARGANDO UI3D');
    if (loaderStatusEl) loaderStatusEl.textContent = 'Descargando motor y recursos del planeta…';
    initializing = initialize3D().catch(handleFailure);
  }
  if (initialized) {
    resize();
    clearRotationMomentum();
    if (markerGroup) markerGroup.visible = false;
    if (labelEl) labelEl.classList.remove('is-visible');
    applyCountryTexture(null);
    triggerSolarEntryMotion();
    startAnimation();
  } else if (initializing) {
    initializing.then(() => {
      if (!isOpen || !initialized) return;
      resize();
      if (pendingTarget) {
        const savedTarget = pendingTarget;
        pendingTarget = null;
        rotateTo(savedTarget);
      } else {
        if (markerGroup) markerGroup.visible = false;
        if (labelEl) labelEl.classList.remove('is-visible');
        applyCountryTexture(null);
      }
      triggerSolarEntryMotion();
      startAnimation();
    });
  }
}

function onClose() {
  setProjectorCardLocked(false);
  isOpen = false;
  activePointers.clear();
  dragPointerId = null;
  lastDragPoint = null;
  lastPointerMoveTime = 0;
  lastPinchDistance = 0;
  clearRotationMomentum();
  if (renderer && renderer.domElement) renderer.domElement.style.cursor = 'grab';
  // Stop the WebGL loop before doing any other teardown work. The Earth texture
  // may contain hundreds of thousands of GeoJSON points; rebuilding it here was
  // synchronous and could freeze the page precisely when the Home icon was used.
  stopAnimation();
  globeOrientationTween = null;
  pendingTarget = null;
  solarEntryMotion = null;
  activeCountryFeature = null;
  if (markerGroup) markerGroup.visible = false;
  if (labelEl) labelEl.classList.remove('is-visible');
  // Keep the current texture cached while the modal is hidden. onOpen() clears
  // the selected-country highlight when Globe Mode is entered again.
}

function getProjectSelectionCameraFrame(item) {
  if (!item || !pivot || !markerGroup || !camera || !THREE) return null;
  pivot.updateMatrixWorld(true);
  markerGroup.updateMatrixWorld(true);

  const globeCenter = pivot.getWorldPosition(new THREE.Vector3());
  const markerPosition = markerGroup.getWorldPosition(new THREE.Vector3());
  const normal = markerPosition.clone().sub(globeCenter).normalize();
  if (normal.lengthSq() < 1e-8) return null;
  // Aim at the actual Earth surface rather than the slightly elevated pin base.
  const surfacePoint = globeCenter.clone().addScaledVector(normal, earthRadius);

  const pivotWorldQuaternion = new THREE.Quaternion();
  pivot.getWorldQuaternion(pivotWorldQuaternion);
  const geographicFrame = getGeographicTangentFrame(Number(item.lat), Number(item.lon));
  const up = geographicFrame.north.applyQuaternion(pivotWorldQuaternion).normalize();
  up.addScaledVector(normal, -up.dot(normal));
  if (up.lengthSq() < 1e-8) {
    camera.updateMatrixWorld(true);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    up.addScaledVector(normal, -up.dot(normal));
  }
  if (up.lengthSq() < 1e-8) up.set(0, 1, 0).addScaledVector(normal, -normal.y);
  up.normalize();

  return { point: surfacePoint, normal, up };
}

function beginProjectSelectionCameraFocus(item) {
  if (!camera || !cameraHomeOffset || !THREE) return;
  const frame = getProjectSelectionCameraFrame(item);
  if (!frame) return;

  const currentDistance = getCameraTargetDistance();
  // Project selection replaces a previous pointer-zoom focus. The camera
  // keeps the visitor's current zoom level while reframing to the selected job.
  closeZoomFocusPoint = null;
  closeZoomFocusNormal = null;
  closeZoomFocusUp = null;
  projectSelectionCameraFocus = {
    point: frame.point,
    normal: frame.normal,
    up: frame.up,
    started: performance.now(),
    duration: 900,
    distance: currentDistance
  };
  syncFixedCameraPosition(currentDistance, performance.now());
}

function clearProjectSelectionCameraFocus(restoreHome) {
  if (!projectSelectionCameraFocus) return;
  const currentDistance = getCameraTargetDistance();
  projectSelectionCameraFocus = null;
  if (restoreHome && camera) syncFixedCameraPosition(currentDistance);
}

function rotateTo(item) {
  if (!item || !Number.isFinite(Number(item.lat)) || !Number.isFinite(Number(item.lon))) return;
  pendingTarget = item;
  if (labelEl) labelEl.textContent = item.marker || 'PROJECT LOCATION';
  if (!initialized || !pivot) return;
  pendingTarget = null;

  // Cancel any previous country framing, smoothly returning to the normal
  // camera composition before the newly selected project takes over.
  const currentDistance = getCameraTargetDistance();
  projectSelectionCameraFocus = null;
  pendingProjectCameraFocusItem = null;
  closeZoomFocusPoint = null;
  closeZoomFocusNormal = null;
  closeZoomFocusUp = null;
  cameraFocusBlendProgress = 0;
  syncFixedCameraPosition(currentDistance);

  setMarkerLocation(Number(item.lat), Number(item.lon));
  applyCountryTexture(item.countryFeature || null);
  markerGroup.visible = true;
  clearRotationMomentum();
  pendingProjectCameraFocusItem = item;
  aimAt(Number(item.lat), Number(item.lon));
  if (!globeOrientationTween) {
    const selectedItem = pendingProjectCameraFocusItem;
    pendingProjectCameraFocusItem = null;
    beginProjectSelectionCameraFocus(selectedItem);
  }
  setStatus(item.countryFeature ? '● PAÍS DETECTADO' : '● UBICACIÓN DEL PROYECTO');
}

function clearTarget() {
  if (projectorCardLocked) return;
  pendingTarget = null;
  pendingProjectCameraFocusItem = null;
  globeOrientationTween = null;
  clearProjectSelectionCameraFocus(true);
  if (markerGroup) markerGroup.visible = false;
  if (labelEl) labelEl.classList.remove('is-visible');
  applyCountryTexture(null);
}

function zoomToDistance(nextDistance, focusClientX, focusClientY) {
  if (!camera || !THREE || !cameraLookTarget || !cameraHomeOffset) return;
  const clampedDistance = THREE.MathUtils.clamp(Number(nextDistance), GLOBE_ZOOM_MIN, GLOBE_ZOOM_MAX);
  const hasPointerFocus = Number.isFinite(Number(focusClientX)) && Number.isFinite(Number(focusClientY));
  if (hasPointerFocus && projectSelectionCameraFocus) {
    projectSelectionCameraFocus = null;
    cameraFocusBlendProgress = 0;
  } else if (projectSelectionCameraFocus) {
    projectSelectionCameraFocus.distance = clampedDistance;
  }

  if (clampedDistance < GLOBE_FRONT_ZOOM_START && !projectSelectionCameraFocus) {
    if (!closeZoomFocusPoint) {
      const focus = getZoomFocusSurface(focusClientX, focusClientY);
      if (focus) {
        closeZoomFocusPoint = focus.point;
        closeZoomFocusNormal = focus.normal;
        closeZoomFocusUp = focus.north;
      }
    }
  } else if (!projectSelectionCameraFocus) {
    closeZoomFocusPoint = null;
    closeZoomFocusNormal = null;
    closeZoomFocusUp = null;
    cameraFocusBlendProgress = 0;
  }

  syncFixedCameraPosition(clampedDistance);
}

function zoomBy(amount, focusClientX, focusClientY) {
  if (projectorCardLocked) return;
  if (!Number.isFinite(Number(amount)) || !camera || !THREE || !cameraLookTarget) return;
  // Wheel and pinch zoom focus the exact geographic patch beneath the gesture.
  zoomToDistance(getCameraTargetDistance() + Number(amount), focusClientX, focusClientY);
}

function stepZoom(direction) {
  if (projectorCardLocked) return;
  if (!camera || !THREE || !cameraLookTarget) return;
  const currentDistance = getCameraTargetDistance();
  const epsilon = 0.12;
  let nextDistance = null;
  if (Number(direction) < 0) {
    for (let i = 0; i < GLOBE_ZOOM_LEVELS.length; i++) {
      if (GLOBE_ZOOM_LEVELS[i] < currentDistance - epsilon) {
        nextDistance = GLOBE_ZOOM_LEVELS[i];
        break;
      }
    }
  } else {
    for (let i = GLOBE_ZOOM_LEVELS.length - 1; i >= 0; i--) {
      if (GLOBE_ZOOM_LEVELS[i] > currentDistance + epsilon) {
        nextDistance = GLOBE_ZOOM_LEVELS[i];
        break;
      }
    }
  }
  if (nextDistance === null) nextDistance = Number(direction) < 0 ? GLOBE_ZOOM_MIN : GLOBE_ZOOM_MAX;
  zoomToDistance(nextDistance);
}

function resetView() {
  if (projectorCardLocked) return;
  if (!camera || !THREE || !cameraHomeOffset || !cameraLookTarget || !pivot) return;
  pendingProjectCameraFocusItem = null;
  projectSelectionCameraFocus = null;
  const homeYaw = Math.round(globeYawAngle / (Math.PI * 2)) * Math.PI * 2;
  globeOrientationTween = {
    fromYaw: globeYawAngle,
    fromPitch: globePitchAngle,
    toYaw: homeYaw,
    toPitch: 0,
    started: performance.now(),
    duration: 900
  };
  clearRotationMomentum();
  closeZoomFocusPoint = null;
  closeZoomFocusNormal = null;
  closeZoomFocusUp = null;
  cameraFocusBlendProgress = 0;
  // Return to the original distance and original camera composition.
  syncFixedCameraPosition(cameraHomeOffset.length());
}

window.MakiiEarth3D = { onOpen, onClose, rotateTo, updateTargetCountry, setCountryBoundaries, clearTarget, zoomBy, stepZoom, setProjectLocations, getProjectScreenPosition, resetView, setProjectorCardLocked, isProjectorCardLocked: () => projectorCardLocked, focusControls: focusGlobeControls };
window.addEventListener('resize', resize);
