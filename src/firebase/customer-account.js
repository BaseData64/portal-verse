import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, sendPasswordResetEmail, sendEmailVerification, reload,
  updateProfile, setPersistence, browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, collection, query, where, getDocs,
  setDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import {
  getStorage, ref as storageRef, uploadBytesResumable, getBlob
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js";
import { firebaseConfig, firebaseConfigured } from "./firebase-config.js";
import { stripePublishableKey } from "./payment-config.js";

const $ = (selector, root = document) => root.querySelector(selector);
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_AVATAR_SOURCE_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_OUTPUT_BYTES = 120 * 1024;
const AVATAR_OUTPUT_SIZE = 256;
const DEFAULT_AVATAR_URL = "assets/sprites/profile-smile.png";
const ALLOWED_EXTENSIONS = new Set(["zip", "rar", "7z", "pdf", "png", "jpg", "jpeg", "webp", "gif", "mp4", "webm", "html", "css", "js", "txt"]);
let auth = null;
let db = null;
let storage = null;
let functions = null;
let currentUser = null;
let isAdmin = false;
let refreshSequence = 0;
let stripeInstance = null;
let stripeElements = null;
let stripeCardNumberElement = null;
let stripeCardExpiryElement = null;
let stripeCardCvcElement = null;
let selectedCardBrand = "";
let currentCardBrand = "unknown";
let cardNumberComplete = false;
let cardExpiryComplete = false;
let cardCvcComplete = false;
let avatarCropImage = null;
let avatarCropObjectUrl = null;
let avatarCropState = { baseScale: 1, scale: 1, zoom: 1, left: 0, top: 0, stageSize: 0, dragging: false, pointerId: null, pointerX: 0, pointerY: 0, startLeft: 0, startTop: 0 };
let avatarUploading = false;
let avatarDataUrl = null;
let avatarLoadSequence = 0;
let lastKnownTotalExp = 0;
let verificationCooldownTimer = null;
let verificationCooldownUntil = 0;
let verificationCheckInFlight = false;
let lastAutoVerificationCheck = 0;

function setText(selector, value) {
  const node = $(selector);
  if (node) node.textContent = value;
}
function setStatus(selector, message, isError = false) {
  const node = $(selector);
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-error", !!isError);
  node.classList.toggle("is-success", !isError && !!message);
}
function withTimeout(promise, milliseconds, message) {
  let timeoutId;
  const timeout = new Promise((resolve, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error(message)), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}
function setAccountStatus(message, isError = false) {
  // The large account-status strip was removed from the profile layout.
  // Keep concise feedback through the existing toast without exposing raw
  // internal callable labels such as "internal [0]" in the interface.
  if (!message) return;
  const cleanMessage = String(message).trim();
  if (!cleanMessage) return;
  if (/^internal(?:\s*\[\d+\])?$/i.test(cleanMessage)) {
    console.warn("[Makii Profile] Internal account service response:", cleanMessage);
    return;
  }
  notify(cleanMessage);
}
function updateEmailVerificationUI(user = currentUser) {
  const signedIn = !!user;
  const verified = signedIn && user.emailVerified === true;
  const notice = $("#profileVerifyNotice");
  const addWorkButton = $("#profileAddWorkButton");
  const badge = $("#profileGmailVerificationBadge");
  const badgeText = $("#profileGmailVerificationBadgeText");
  const bannerArt = $("#profileGmailStatusBannerArt");
  const gmailCard = $("#profileGmailVerificationCard");
  const copy = $("#profileVerifyCopy");
  const checkButton = $("#profileCheckVerification");
  const resendButton = $("#profileResendVerification");

  // Keep the Gmail tile visible for signed-in users so the verified badge
  // remains visible after Firebase confirms the account email.
  if (notice) {
    notice.hidden = !signedIn;
    notice.classList.toggle("is-verified", !!verified);
  }
  if (gmailCard) {
    gmailCard.classList.toggle("is-connected", !!verified);
    gmailCard.classList.toggle("is-not-connected", !verified);
    gmailCard.setAttribute(
      "aria-label",
      verified
        ? "Gmail: connected. El correo de tu cuenta está verificado. Abrir Gmail"
        : "Gmail: not connected. El correo de tu cuenta todavía no está verificado. Abrir Gmail"
    );
  }
  if (badge) {
    badge.setAttribute("aria-label", verified ? "Connected: correo verificado" : "Not connected: correo pendiente de verificación");
    badge.setAttribute("data-connection-state", verified ? "connected" : "not-connected");
  }
  if (badgeText) badgeText.textContent = verified ? "connected" : "not connected";
  if (bannerArt) {
    const nextBanner = verified
      ? "assets/verification/gmail-connected-banner.png"
      : "assets/verification/gmail-not-connected-banner.png";
    if (!bannerArt.getAttribute("src") || !bannerArt.getAttribute("src").endsWith(nextBanner)) {
      bannerArt.setAttribute("src", nextBanner);
    }
  }
  if (copy) {
    copy.textContent = verified
      ? "Tu correo está verificado. Ya puedes enviar trabajos y recibir EXP."
      : "Confirma tu dirección de correo para habilitar el envío de trabajos y recibir EXP. Revisa también Promociones y Spam.";
  }
  if (checkButton) checkButton.hidden = !signedIn || !!verified;
  if (resendButton) resendButton.hidden = !signedIn || !!verified;
  if (addWorkButton) addWorkButton.disabled = !verified;
  setText("#profileDashboardVerification", !signedIn ? "ESTADO DE CUENTA" : verified ? "CORREO VERIFICADO" : "CORREO SIN VERIFICAR");
  return verified;
}

function stopVerificationCooldown() {
  if (verificationCooldownTimer) window.clearInterval(verificationCooldownTimer);
  verificationCooldownTimer = null;
  verificationCooldownUntil = 0;
  const button = $("#profileResendVerification");
  if (button) {
    button.disabled = false;
    button.textContent = "Reenviar correo";
  }
}

function startVerificationCooldown(seconds = 60) {
  const button = $("#profileResendVerification");
  if (!button) return;
  if (verificationCooldownTimer) window.clearInterval(verificationCooldownTimer);
  verificationCooldownUntil = Date.now() + seconds * 1000;
  const updateLabel = () => {
    const remaining = Math.max(0, Math.ceil((verificationCooldownUntil - Date.now()) / 1000));
    if (remaining <= 0) {
      stopVerificationCooldown();
      return;
    }
    button.disabled = true;
    button.textContent = `Reenviar en ${remaining} s`;
  };
  updateLabel();
  verificationCooldownTimer = window.setInterval(updateLabel, 1000);
}

async function refreshEmailVerificationStatus({ silent = false, notifyOnVerified = false } = {}) {
  const user = auth && auth.currentUser;
  if (!user) {
    updateEmailVerificationUI(null);
    if (!silent) setAccountStatus("Inicia sesión para comprobar tu correo.", true);
    return false;
  }
  if (verificationCheckInFlight) return !!(currentUser && currentUser.emailVerified);

  verificationCheckInFlight = true;
  try {
    await withTimeout(
      reload(user),
      12000,
      "No pudimos actualizar el estado del correo. Comprueba tu conexión e inténtalo de nuevo."
    );
    currentUser = auth.currentUser || user;
    const verified = currentUser.emailVerified === true;

    if (verified) {
      await withTimeout(
        currentUser.getIdToken(true),
        12000,
        "El correo ya aparece verificado, pero no pudimos actualizar tu sesión. Vuelve a intentarlo."
      );
      currentUser = auth.currentUser || currentUser;
      stopVerificationCooldown();
      updateEmailVerificationUI(currentUser);
      renderAccountIdentity(currentUser);
      setAccountStatus("Tu correo ya está verificado. Ahora puedes enviar trabajos y recibir EXP.");
      if (notifyOnVerified) notify("¡Correo confirmado! Ya puedes enviar trabajos.");
      return true;
    }

    updateEmailVerificationUI(currentUser);
    if (!silent) setAccountStatus("Todavía no aparece como verificado. Abre el enlace que enviamos a tu correo y vuelve a comprobarlo.", true);
    return false;
  } catch (error) {
    if (!silent) setAccountStatus(errorMessage(error), true);
    console.warn("[Makii Auth] No se pudo actualizar el estado de verificación.", {
      code: error && error.code || null,
      message: error && error.message || String(error)
    });
    return false;
  } finally {
    verificationCheckInFlight = false;
  }
}

async function resendVerificationEmail() {
  const user = auth && auth.currentUser;
  if (!user) throw new Error("Inicia sesión nuevamente para reenviar el correo.");
  if (verificationCooldownUntil > Date.now()) return;

  await withTimeout(
    reload(user),
    12000,
    "No pudimos comprobar tu sesión. Revisa tu conexión e inténtalo de nuevo."
  );
  currentUser = auth.currentUser || user;
  if (currentUser.emailVerified) {
    updateEmailVerificationUI(currentUser);
    setAccountStatus("Tu correo ya está verificado. No necesitas solicitar otro enlace.");
    return;
  }

  auth.languageCode = "es";
  await sendEmailVerification(currentUser);
  startVerificationCooldown(60);
  updateEmailVerificationUI(currentUser);
  setAccountStatus(`Enviamos un nuevo enlace a ${currentUser.email || "tu correo"}. Revisa Recibidos, Promociones y Spam.`);
}

function checkVerificationWhenReturning() {
  if (!currentUser || currentUser.emailVerified || verificationCheckInFlight) return;
  if (Date.now() - lastAutoVerificationCheck < 8000) return;
  lastAutoVerificationCheck = Date.now();
  refreshEmailVerificationStatus({ silent: true, notifyOnVerified: true });
}
function notify(message) {
  const toast = $("#toast");
  if (toast) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(notify.timer);
    notify.timer = window.setTimeout(() => toast.classList.remove("show"), 3200);
  }
}
function errorMessage(error) {
  const code = String(error && error.code || "");
  const rawMessage = String(error && error.message || "");
  const normalizedCode = code.toLowerCase();
  const normalizedMessage = rawMessage.toLowerCase();

  // This is a project/API-key configuration problem, not a bad password or
  // a failed account form. Give the owner a useful next step without exposing
  // the API key in the UI.
  if (
    normalizedCode.includes("api-key-not-valid") ||
    normalizedCode === "auth/invalid-api-key" ||
    normalizedMessage.includes("api key not valid")
  ) {
    return "Firebase está rechazando la API key de portal-verse. Revisa Google Cloud > APIs y servicios > Credenciales: confirma que la clave web siga activa, pertenezca a portal-verse y permita Firebase Authentication API. Si la clave fue eliminada, vuelve a obtener la configuración de la app web desde Firebase Console.";
  }

  const messages = {
    "auth/email-already-in-use": "Ese correo ya tiene una cuenta. Inicia sesión.",
    "auth/invalid-email": "El correo electrónico no es válido.",
    "auth/weak-password": "Usa una contraseña de al menos 8 caracteres.",
    "auth/operation-not-allowed": "El registro por correo y contraseña todavía no está habilitado en Firebase Authentication.",
    "auth/network-request-failed": "No se pudo conectar con Firebase. Revisa tu conexión e inténtalo de nuevo.",
    "auth/too-many-requests": "Firebase limitó temporalmente los envíos. Espera un momento antes de solicitar otro correo.",
    "auth/missing-continue-uri": "Falta configurar la dirección de retorno para el correo de verificación.",
    "auth/invalid-continue-uri": "La dirección de retorno del correo no es válida. Revisa los dominios autorizados en Firebase Authentication.",
    "auth/unauthorized-continue-uri": "El dominio de retorno no está autorizado en Firebase Authentication.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/user-disabled": "Esta cuenta está deshabilitada. Contacta a Makii.",
    "permission-denied": "Firebase rechazó la operación por las reglas de seguridad.",
    "functions/unauthenticated": "Tu sesión expiró. Inicia sesión nuevamente.",
    "functions/permission-denied": "Esta acción requiere permisos de administrador.",
    "functions/not-found": "No está publicada la función necesaria para preparar tu perfil. Despliega las Cloud Functions del proyecto.",
    "functions/unavailable": "El servicio de cuentas no está disponible en este momento. Inténtalo de nuevo.",
    "storage/unauthorized": "No tienes permiso para subir o descargar este archivo. Revisa que las reglas de Storage estén desplegadas y permitan la operación.",
    "storage/bucket-not-found": "Firebase no encontró el bucket de Storage. Comprueba que esté creado y que storageBucket coincida exactamente con el nombre mostrado en Firebase Console.",
    "storage/no-default-bucket": "La configuración web no contiene un bucket de Storage.",
    "storage/project-not-found": "Firebase no encontró el proyecto asociado al bucket de Storage.",
    "storage/quota-exceeded": "Firebase Storage no está disponible por el plan o la cuota del proyecto. Revisa el plan Blaze y la facturación asociada.",
    "storage/unknown": "Firebase Storage devolvió un error genérico. Abre la consola del navegador (F12 > Consola) y busca el diagnóstico [Makii Profile] para ver la respuesta original del servidor."
  };
  return messages[code] || (error && error.message) || "Ocurrió un error inesperado.";
}
function logStorageFailure(context, error) {
  const customData = error && error.customData ? error.customData : null;
  const serverResponse = (customData && customData.serverResponse) || (error && error.serverResponse) || null;
  console.error("[Makii Profile] " + context, {
    code: error && error.code || null,
    message: error && error.message || null,
    status: error && (error.status || error.status_) || null,
    serverResponse,
    customData,
    configuredBucket: firebaseConfig.storageBucket || null
  });
}
function formatDate(value) {
  const date = value && typeof value.toDate === "function" ? value.toDate() : value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "Fecha pendiente";
  return new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" }).format(date);
}
function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}
function extensionOf(name) {
  const match = String(name || "").toLowerCase().match(/\.([a-z0-9]{1,6})$/);
  return match ? match[1] : "file";
}
function safeStorageName(name) {
  return String(name || "work-file").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "").slice(-100).toLowerCase() || "work-file";
}
function getLevelProgress(totalExp) {
  let remaining = Math.max(0, Number(totalExp) || 0);
  let level = 1;
  let requirement = 100;
  while (level < 10 && remaining >= requirement) {
    remaining -= requirement;
    level += 1;
    requirement *= 2;
  }
  if (level >= 10) return { level: 10, progressExp: 0, nextRequirement: 0, percent: 100, remaining: 0, unlocked: true };
  return {
    level,
    progressExp: remaining,
    nextRequirement: requirement,
    percent: Math.min(100, Math.round((remaining / requirement) * 100)),
    remaining: Math.max(0, requirement - remaining),
    unlocked: false
  };
}
function publishRewardsState(signedIn, totalExp = 0, loading = false) {
  const safeTotalExp = Math.max(0, Number(totalExp) || 0);
  const progress = getLevelProgress(safeTotalExp);
  window.dispatchEvent(new CustomEvent("makii:rewards-updated", {
    detail: {
      signedIn: !!signedIn,
      loading: !!loading,
      totalExp: safeTotalExp,
      level: progress.level,
      percent: progress.percent,
      remaining: progress.remaining,
      discountUnlocked: progress.unlocked
    }
  }));
}

function makeIcon(symbol) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#" + symbol);
  svg.appendChild(use);
  return svg;
}
function openAuthMode(mode) {
  const login = mode === "login";
  $("#profileLoginForm").hidden = !login;
  $("#profileRegisterForm").hidden = login;
  document.querySelectorAll("[data-auth-mode]").forEach(button => {
    const active = button.dataset.authMode === mode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  setStatus("#profileAuthStatus", "");
}
function setPresenceLabel(label) {
  const node = $("#profilePresence");
  if (!node) return;
  const dot = document.createElement("i");
  node.replaceChildren(dot, document.createTextNode(" " + label));
}
function setAvatarImages(user) {
  const legacyPhotoURL = user && user.photoURL ? user.photoURL : null;
  const photoURL = avatarDataUrl || legacyPhotoURL || DEFAULT_AVATAR_URL;
  const hasCustomPhoto = !!(avatarDataUrl || legacyPhotoURL);
  const displayName = user && (user.displayName || user.email) || "la cuenta";
  ["#profileHeroAvatar", "#profileSidebarAvatar"].forEach(selector => {
    const image = $(selector);
    if (!image) return;
    const frame = image.closest(".profile-avatar-frame, .profile-member-avatar");
    image.onerror = () => {
      image.onerror = null;
      image.src = DEFAULT_AVATAR_URL;
      if (frame) frame.classList.remove("has-custom-avatar");
    };
    image.src = photoURL;
    image.alt = hasCustomPhoto ? "Foto de perfil de " + displayName : "Avatar de cuenta";
    if (frame) frame.classList.toggle("has-custom-avatar", hasCustomPhoto);
  });
  const removeButton = $("#profileRemoveAvatarButton");
  if (removeButton) removeButton.hidden = !hasCustomPhoto;
}
function clearAvatarEditor() {
  const editor = $("#profileAvatarEditor");
  const wasOpen = !!(editor && !editor.classList.contains("hidden"));
  if (editor) editor.classList.add("hidden");
  if (avatarCropObjectUrl) URL.revokeObjectURL(avatarCropObjectUrl);
  avatarCropObjectUrl = null;
  avatarCropImage = null;
  avatarCropState = { baseScale: 1, scale: 1, zoom: 1, left: 0, top: 0, stageSize: 0, dragging: false, pointerId: null, pointerX: 0, pointerY: 0, startLeft: 0, startTop: 0 };
  const image = $("#profileAvatarCropImage");
  if (image) image.removeAttribute("src");
  const input = $("#profileAvatarFileInput");
  if (input) input.value = "";
  const progress = $("#profileAvatarUploadProgress");
  const progressBar = $("#profileAvatarUploadProgressBar");
  if (progress) progress.hidden = true;
  if (progressBar) progressBar.style.width = "0%";
  const status = $("#profileAvatarUploadStatus");
  if (status) status.textContent = "";
  const saveButton = $("#profileAvatarSaveButton");
  if (saveButton) { saveButton.disabled = false; saveButton.textContent = "Guardar foto"; }
  if (editor) editor.classList.remove("is-uploading");
  avatarUploading = false;
  if (wasOpen) {
    const trigger = $("#profileChangeAvatarButton");
    if (trigger) trigger.focus();
  }
}
function clampAvatarCrop() {
  const stage = $("#profileAvatarCropStage");
  const image = $("#profileAvatarCropImage");
  if (!stage || !image || !avatarCropImage) return;
  const size = stage.clientWidth;
  if (!size) return;
  avatarCropState.stageSize = size;
  const renderedWidth = avatarCropImage.naturalWidth * avatarCropState.scale;
  const renderedHeight = avatarCropImage.naturalHeight * avatarCropState.scale;
  avatarCropState.left = Math.min(0, Math.max(size - renderedWidth, avatarCropState.left));
  avatarCropState.top = Math.min(0, Math.max(size - renderedHeight, avatarCropState.top));
  image.style.width = renderedWidth + "px";
  image.style.height = renderedHeight + "px";
  image.style.left = avatarCropState.left + "px";
  image.style.top = avatarCropState.top + "px";
}
function layoutAvatarCrop(resetPosition = false) {
  const stage = $("#profileAvatarCropStage");
  if (!stage || !avatarCropImage) return;
  const size = stage.clientWidth;
  if (!size) return;
  const oldSize = avatarCropState.stageSize || size;
  const centerX = (oldSize / 2 - avatarCropState.left) / (avatarCropState.scale || 1);
  const centerY = (oldSize / 2 - avatarCropState.top) / (avatarCropState.scale || 1);
  avatarCropState.baseScale = Math.max(size / avatarCropImage.naturalWidth, size / avatarCropImage.naturalHeight);
  avatarCropState.scale = avatarCropState.baseScale * avatarCropState.zoom;
  if (resetPosition || !oldSize) {
    avatarCropState.left = (size - avatarCropImage.naturalWidth * avatarCropState.scale) / 2;
    avatarCropState.top = (size - avatarCropImage.naturalHeight * avatarCropState.scale) / 2;
  } else {
    avatarCropState.left = size / 2 - centerX * avatarCropState.scale;
    avatarCropState.top = size / 2 - centerY * avatarCropState.scale;
  }
  clampAvatarCrop();
}
function openAvatarEditorFor(file) {
  if (!file || !currentUser) return;
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type || "")) {
    notify("Elige una imagen JPG, PNG o WebP.");
    return;
  }
  if (file.size < 1 || file.size > MAX_AVATAR_SOURCE_BYTES) {
    notify("La imagen debe pesar entre 1 byte y 5 MB.");
    return;
  }
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    if (image.naturalWidth < 1 || image.naturalHeight < 1 || image.naturalWidth > 12000 || image.naturalHeight > 12000 || image.naturalWidth * image.naturalHeight > 40000000) {
      URL.revokeObjectURL(objectUrl);
      notify("La resolución de esa imagen es demasiado grande.");
      return;
    }
    if (avatarCropObjectUrl) URL.revokeObjectURL(avatarCropObjectUrl);
    avatarCropObjectUrl = objectUrl;
    avatarCropImage = image;
    avatarCropState = { baseScale: 1, scale: 1, zoom: 1, left: 0, top: 0, stageSize: 0, dragging: false, pointerId: null, pointerX: 0, pointerY: 0, startLeft: 0, startTop: 0 };
    const preview = $("#profileAvatarCropImage");
    preview.src = objectUrl;
    $("#profileAvatarZoom").value = "1";
    $("#profileAvatarEditor").classList.remove("hidden");
    requestAnimationFrame(() => layoutAvatarCrop(true));
    const saveButton = $("#profileAvatarSaveButton");
    if (saveButton) saveButton.focus();
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    notify("No se pudo abrir esa imagen. Prueba con otro archivo.");
  };
  image.src = objectUrl;
}
function setAvatarZoom(value) {
  if (!avatarCropImage) return;
  const oldScale = avatarCropState.scale;
  const size = avatarCropState.stageSize;
  const centerX = (size / 2 - avatarCropState.left) / oldScale;
  const centerY = (size / 2 - avatarCropState.top) / oldScale;
  avatarCropState.zoom = Math.min(3, Math.max(1, Number(value) || 1));
  avatarCropState.scale = avatarCropState.baseScale * avatarCropState.zoom;
  avatarCropState.left = size / 2 - centerX * avatarCropState.scale;
  avatarCropState.top = size / 2 - centerY * avatarCropState.scale;
  clampAvatarCrop();
}
function canvasToWebpBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) reject(new Error("No se pudo optimizar la imagen. Prueba con otro archivo."));
      else resolve(blob);
    }, "image/webp", quality);
  });
}
async function cropAvatarToBlob() {
  const stage = $("#profileAvatarCropStage");
  if (!stage || !avatarCropImage || !avatarCropState.scale) throw new Error("Selecciona una imagen para continuar.");
  const stageSize = stage.clientWidth;
  const sourceSize = stageSize / avatarCropState.scale;
  const sourceX = Math.max(0, -avatarCropState.left / avatarCropState.scale);
  const sourceY = Math.max(0, -avatarCropState.top / avatarCropState.scale);
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_OUTPUT_SIZE;
  canvas.height = AVATAR_OUTPUT_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Este navegador no pudo preparar la imagen.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(avatarCropImage, sourceX, sourceY, sourceSize, sourceSize, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);

  // Keep the encoded string comfortably below Firestore's 1 MiB document limit.
  // A 120 KiB WebP becomes roughly 160 KiB when Base64-encoded.
  for (const quality of [0.86, 0.78, 0.70, 0.62, 0.54, 0.46]) {
    const blob = await canvasToWebpBlob(canvas, quality);
    if (blob.size <= MAX_AVATAR_OUTPUT_BYTES) return blob;
  }
  throw new Error("No se pudo comprimir la foto por debajo de 120 KB. Prueba con una imagen más sencilla.");
}
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("No se pudo preparar la imagen para guardarla."));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen optimizada."));
    reader.readAsDataURL(blob);
  });
}
async function loadAvatarPhoto(user) {
  if (!user || !db) return;
  const sequence = ++avatarLoadSequence;
  setStatus("#profileAvatarStatus", "");
  try {
    const avatarSnapshot = await withTimeout(
      getDoc(doc(db, "userAvatars", user.uid)),
      12000,
      "La carga de tu foto está tardando más de lo normal. Se mantuvo el avatar predeterminado; vuelve a abrir el perfil cuando tengas conexión estable."
    );
    if (sequence !== avatarLoadSequence || !currentUser || currentUser.uid !== user.uid) return;
    const savedData = avatarSnapshot.exists() ? avatarSnapshot.data() : null;
    const dataUrl = savedData && typeof savedData.imageDataUrl === "string" ? savedData.imageDataUrl : null;
    avatarDataUrl = dataUrl && dataUrl.startsWith("data:image/webp;base64,") ? dataUrl : null;
    setAvatarImages(currentUser);
    if (avatarDataUrl) setStatus("#profileAvatarStatus", "Tu foto de perfil está sincronizada.");
  } catch (error) {
    if (sequence !== avatarLoadSequence || !currentUser || currentUser.uid !== user.uid) return;
    console.warn("[Makii Profile] No se pudo cargar la foto desde Firestore.", error);
    setStatus("#profileAvatarStatus", errorMessage(error), true);
  }
}

function avatarSaveDiagnostic(error, phase) {
  const code = String(error && error.code || 'sin-codigo');
  const rawMessage = String(error && error.message || error || 'Error desconocido');
  let nextStep = 'Abre F12 > Consola y copia el registro [Makii Avatar] para revisar el error completo.';

  if (code.includes('permission-denied') || code.includes('unauthorized')) {
    nextStep = 'Firebase rechazó la escritura. Publica las reglas actualizadas con: firebase deploy --only firestore:rules';
  } else if (code === 'client/timeout' || rawMessage.toLowerCase().includes('no confirmó la escritura dentro del tiempo')) {
    nextStep = 'Firestore no confirmó la escritura a tiempo. La solicitud podría terminar más tarde: recarga el perfil antes de volver a intentarlo. Si no aparece la foto, revisa F12 > Consola y Firebase Console > Firestore > Uso para comprobar conexión, reglas y cuotas.';
  } else if (code.includes('unavailable') || code.includes('deadline-exceeded') || code.includes('network')) {
    nextStep = 'Firestore no respondió. Revisa la conexión y el estado de Firebase; vuelve a intentar cuando la conexión sea estable.';
  } else if (code.includes('resource-exhausted')) {
    nextStep = 'Se alcanzó un límite de cuota de Firestore. Revisa el uso del proyecto portal-verse en Firebase Console.';
  } else if (code.includes('invalid-argument')) {
    nextStep = 'Firestore rechazó el contenido. La foto debe poder convertirse a WebP y quedar por debajo de 120 KB.';
  } else if (code.includes('failed-precondition')) {
    nextStep = 'Revisa que Cloud Firestore esté creado y disponible en el proyecto portal-verse.';
  }

  return `No se pudo guardar la foto (${code}) durante: ${phase}. ${nextStep} Detalle: ${rawMessage}`;
}

async function saveAvatarPhoto() {
  if (!currentUser || !db || !avatarCropImage || avatarUploading) return;
  const button = $('#profileAvatarSaveButton');
  const editor = $('#profileAvatarEditor');
  const progress = $('#profileAvatarUploadProgress');
  const progressBar = $('#profileAvatarUploadProgressBar');
  const status = $('#profileAvatarUploadStatus');
  let phase = 'validación de sesión';
  let imageDataUrl = null;
  let blob = null;
  const userUid = currentUser.uid;

  try {
    avatarUploading = true;
    editor.classList.add('is-uploading');
    button.disabled = true;
    button.textContent = 'Guardando…';
    progress.hidden = false;
    progressBar.style.width = '5%';
    status.textContent = 'Comprobando tu sesión…';

    if (!auth || !auth.currentUser || auth.currentUser.uid !== userUid) {
      throw new Error('La sesión cambió o expiró. Cierra y vuelve a iniciar sesión antes de guardar la foto.');
    }
    await auth.currentUser.getIdToken();

    phase = 'recorte y compresión WebP';
    status.textContent = 'Optimizando tu foto de perfil…';
    progressBar.style.width = '25%';
    blob = await cropAvatarToBlob();
    if (!blob || blob.type !== 'image/webp') {
      throw new Error('Este navegador no pudo generar WebP. Prueba con Chrome, Edge o Firefox actualizado.');
    }
    if (blob.size < 1 || blob.size > MAX_AVATAR_OUTPUT_BYTES) {
      throw new Error(`La imagen optimizada pesa ${blob ? blob.size : 0} bytes; el máximo es ${MAX_AVATAR_OUTPUT_BYTES} bytes.`);
    }

    phase = 'conversión a documento Firestore';
    imageDataUrl = await blobToDataUrl(blob);
    if (!imageDataUrl.startsWith('data:image/webp;base64,')) {
      throw new Error('La imagen no quedó codificada como WebP Base64.');
    }
    if (imageDataUrl.length > 170000) {
      throw new Error(`La imagen codificada mide ${imageDataUrl.length} caracteres; el máximo permitido es 170000.`);
    }

    phase = 'escritura en Firestore';
    status.textContent = 'Esperando confirmación de Firestore…';
    progressBar.style.width = '65%';
    const avatarRef = doc(db, 'userAvatars', userUid);
    const avatarWrite = setDoc(avatarRef, {
      uid: userUid,
      imageDataUrl,
      contentType: 'image/webp',
      size: blob.size,
      updatedAt: serverTimestamp()
    });

    // Firestore only resolves setDoc after the backend acknowledges the write.
    // If the client is offline or the connection is stalled, don't leave the
    // profile editor stuck on "Guardando…" forever. The same UID document makes
    // a later retry idempotent (it replaces the same avatar rather than creating
    // duplicate records).
    avatarWrite.then(
      () => console.info('[Makii Avatar] Firestore confirmó la escritura del avatar.'),
      writeError => console.error('[Makii Avatar] Firestore rechazó la escritura del avatar.', {
        code: writeError && writeError.code || null,
        message: writeError && writeError.message || String(writeError)
      })
    );
    await withTimeout(
      avatarWrite,
      18000,
      'Firestore no confirmó la escritura dentro del tiempo de espera de 18 segundos.'
    ).catch(error => {
      if (!error.code && String(error.message || '').includes('no confirmó la escritura')) {
        error.code = 'client/timeout';
      }
      throw error;
    });

    phase = 'verificación de guardado';
    status.textContent = 'La escritura fue confirmada. Verificando la foto guardada…';
    progressBar.style.width = '85%';
    const savedSnapshot = await withTimeout(
      getDoc(avatarRef),
      12000,
      'Firestore confirmó la escritura, pero la lectura de verificación tardó más de 12 segundos.'
    );
    if (!savedSnapshot.exists()) {
      throw new Error('Firestore confirmó la escritura, pero el documento no apareció al leerlo de nuevo.');
    }
    const savedData = savedSnapshot.data();
    if (savedData.uid !== userUid || savedData.imageDataUrl !== imageDataUrl || savedData.contentType !== 'image/webp') {
      throw new Error('El documento existe, pero su contenido no coincide con la fotografía que acabas de guardar.');
    }

    avatarDataUrl = savedData.imageDataUrl;
    setAvatarImages(auth.currentUser || currentUser);
    progressBar.style.width = '100%';
    setStatus('#profileAvatarStatus', 'Foto de perfil guardada y verificada en Firestore.');
    clearAvatarEditor();
    notify('Foto de perfil actualizada.');
  } catch (error) {
    const diagnostic = avatarSaveDiagnostic(error, phase);
    console.error('[Makii Avatar] Falló el guardado/verificación de la foto.', {
      phase,
      code: error && error.code || null,
      message: error && error.message || String(error),
      name: error && error.name || null,
      uid: userUid,
      blobType: blob && blob.type || null,
      blobBytes: blob && blob.size || null,
      dataUrlCharacters: imageDataUrl && imageDataUrl.length || null,
      projectId: firebaseConfig.projectId || null
    });
    avatarUploading = false;
    if (editor) editor.classList.remove('is-uploading');
    if (button) { button.disabled = false; button.textContent = 'Reintentar'; }
    if (status) status.textContent = diagnostic;
    if (progress) progress.hidden = true;
    setStatus('#profileAvatarStatus', diagnostic, true);
    if (error && error.code === 'client/timeout') {
      notify('Firebase no confirmó el guardado. Recarga el perfil antes de reintentar.');
    }
  }
}

async function removeAvatarPhoto() {
  if (!currentUser || !db || (!avatarDataUrl && !currentUser.photoURL)) return;
  const button = $("#profileRemoveAvatarButton");
  if (!confirm("¿Quieres eliminar tu foto de perfil y volver al avatar predeterminado?")) return;
  if (button) button.disabled = true;
  try {
    await deleteDoc(doc(db, "userAvatars", currentUser.uid));
    avatarDataUrl = null;
    // Clear a legacy Auth photoURL from the previous Storage implementation, if one exists.
    if (currentUser.photoURL) {
      try {
        await updateProfile(currentUser, { photoURL: null });
        currentUser = auth.currentUser || currentUser;
      } catch (legacyError) {
        console.warn("[Makii Profile] No se pudo limpiar una foto antigua de Firebase Auth.", legacyError);
      }
    }
    setAvatarImages(currentUser);
    setStatus("#profileAvatarStatus", "Foto de perfil eliminada. Se restauró el avatar predeterminado.");
    notify("Foto de perfil eliminada.");
  } catch (error) {
    setStatus("#profileAvatarStatus", errorMessage(error), true);
  } finally {
    if (button) button.disabled = false;
  }
}

function bindAvatarControls() {
  const changeButton = $("#profileChangeAvatarButton");
  const removeButton = $("#profileRemoveAvatarButton");
  const fileInput = $("#profileAvatarFileInput");
  const stage = $("#profileAvatarCropStage");
  const preview = $("#profileAvatarCropImage");
  const zoom = $("#profileAvatarZoom");
  const saveButton = $("#profileAvatarSaveButton");
  const editor = $("#profileAvatarEditor");
  if (changeButton && fileInput) changeButton.addEventListener("click", () => {
    if (!currentUser) { notify("Inicia sesión para cambiar tu foto."); return; }
    fileInput.value = "";
    fileInput.click();
  });
  if (fileInput) fileInput.addEventListener("change", event => openAvatarEditorFor(event.currentTarget.files && event.currentTarget.files[0]));
  if (removeButton) removeButton.addEventListener("click", removeAvatarPhoto);
  if (zoom) zoom.addEventListener("input", event => setAvatarZoom(event.currentTarget.value));
  if (saveButton) saveButton.addEventListener("click", saveAvatarPhoto);
  if (stage && preview) {
    stage.addEventListener("pointerdown", event => {
      if (!avatarCropImage || avatarUploading) return;
      avatarCropState.dragging = true;
      avatarCropState.pointerId = event.pointerId;
      avatarCropState.pointerX = event.clientX;
      avatarCropState.pointerY = event.clientY;
      avatarCropState.startLeft = avatarCropState.left;
      avatarCropState.startTop = avatarCropState.top;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add("is-dragging");
    });
    stage.addEventListener("pointermove", event => {
      if (!avatarCropState.dragging || avatarCropState.pointerId !== event.pointerId) return;
      avatarCropState.left = avatarCropState.startLeft + event.clientX - avatarCropState.pointerX;
      avatarCropState.top = avatarCropState.startTop + event.clientY - avatarCropState.pointerY;
      clampAvatarCrop();
    });
    const stopDrag = event => {
      if (avatarCropState.pointerId !== event.pointerId) return;
      avatarCropState.dragging = false;
      avatarCropState.pointerId = null;
      stage.classList.remove("is-dragging");
    };
    stage.addEventListener("pointerup", stopDrag);
    stage.addEventListener("pointercancel", stopDrag);
  }
  if (editor) {
    editor.addEventListener("click", event => {
      if (event.target === editor) clearAvatarEditor();
      else if (event.target.closest && event.target.closest('[data-close="profileAvatarEditor"]')) clearAvatarEditor();
    });
  }
  window.addEventListener("makii:avatar-editor-close", clearAvatarEditor);
  window.addEventListener("resize", () => {
    if (editor && !editor.classList.contains("hidden") && avatarCropImage) layoutAvatarCrop(false);
  });
}

function renderAccountIdentity(user) {
  const displayName = user && (user.displayName || user.email) || "Mi cuenta";
  setAvatarImages(user);
  const email = user && (user.email || user.uid) || "Correo de la cuenta";
  setText("#profileDashboardName", displayName);
  setText("#profileDashboardEmail", email);
  setText("#profileDashboardVerification", user && user.emailVerified ? "CORREO VERIFICADO" : "CORREO SIN VERIFICAR");
  setText("#profileDashboardLevel", "NIVEL 1");
}
function renderProfileSummary(profile) {
  const totalExp = Math.max(0, Number(profile.totalExp) || 0);
  lastKnownTotalExp = totalExp;
  const progress = getLevelProgress(totalExp);
  setText("#profileDisplayName", "Perfil de usuario de " + (currentUser.displayName || currentUser.email || "Mi cuenta"));
  setText("#profileDescription", "Tu espacio privado de cliente · Makii Rewards");
  renderAccountIdentity(currentUser);
  setText("#profileDashboardLevel", "NIVEL " + progress.level);
  setPresenceLabel("CUENTA ACTIVA");
  setText("#profileAccountEmail", currentUser.email || currentUser.uid);
  setText("#profileLevelChip", "NIVEL " + progress.level);
  setText("#profileTotalExp", totalExp.toLocaleString("es-MX") + " EXP");
  setText("#profileNextLevel", progress.unlocked ? "NIVEL MÁXIMO" : "NIVEL " + (progress.level + 1));
  setText("#profileExpProgress", progress.unlocked ? "NIVEL 10 ALCANZADO" : progress.progressExp.toLocaleString("es-MX") + " / " + progress.nextRequirement.toLocaleString("es-MX") + " EXP");
  setText("#profileExpRemaining", progress.unlocked ? "Beneficio de fidelidad disponible" : progress.remaining.toLocaleString("es-MX") + " EXP restantes");
  const bar = $("#profileExpBar");
  if (bar) bar.style.width = progress.percent + "%";
  publishRewardsState(true, totalExp);
}
function statusLabel(status) {
  if (status === "approved") return "APROBADO · +100 EXP";
  if (status === "rejected") return "NO APROBADO";
  return "PENDIENTE DE REVISIÓN";
}
function renderWorkSubmissions(items) {
  const list = $("#profileWorkList");
  const empty = $("#profileWorkEmpty");
  if (!list || !empty) return;
  list.replaceChildren();
  const sorted = items.slice().sort((a, b) => {
    const at = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
    const bt = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
    return bt - at;
  });
  setText("#profileWorkCount", String(sorted.length));
  setText("#profileApprovedCount", String(sorted.filter(item => item.status === "approved").length));
  setText("#profilePendingWorkCount", String(sorted.filter(item => !item.status || item.status === "pending_review").length));
  sorted.forEach(item => {
    const row = document.createElement("article");
    row.className = "profile-work-item";
    const type = document.createElement("span");
    type.className = "profile-work-filetype";
    type.textContent = extensionOf(item.fileName).toUpperCase();
    const copy = document.createElement("div");
    copy.className = "profile-work-copy";
    const title = document.createElement("b"); title.textContent = item.title || "Trabajo sin título";
    const description = document.createElement("p"); description.textContent = item.description || "Trabajo terminado enviado para revisión.";
    const meta = document.createElement("small"); meta.textContent = formatDate(item.createdAt) + " · " + formatBytes(item.fileSize || 0) + " · " + (item.fileName || "archivo");
    const state = document.createElement("span"); state.className = "profile-submission-status status-" + (item.status || "pending_review"); state.textContent = statusLabel(item.status);
    copy.append(title, description, meta, state);
    const actions = document.createElement("div"); actions.className = "profile-work-actions";
    const download = document.createElement("button"); download.type = "button"; download.className = "profile-work-action"; download.append(makeIcon("i-arrow"), document.createTextNode("Descargar"));
    download.addEventListener("click", () => downloadPrivateFile(item.storagePath, item.fileName));
    actions.appendChild(download);
    row.append(type, copy, actions);
    list.appendChild(row);
  });
  empty.hidden = sorted.length > 0;
  list.hidden = sorted.length === 0;
}
async function downloadPrivateFile(path, fileName) {
  try {
    const blob = await getBlob(storageRef(storage, path), MAX_FILE_BYTES);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = fileName || "archivo";
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (error) { notify(errorMessage(error)); }
}
function renderRewardHistory(items) {
  const host = $("#profileRewardHistory");
  if (!host) return;
  host.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p"); empty.className = "profile-history-empty"; empty.textContent = "Todavía no hay movimientos de experiencia."; host.appendChild(empty); return;
  }
  items.sort((a, b) => {
    const at = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
    const bt = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
    return bt - at;
  }).forEach(item => {
    const row = document.createElement("div"); row.className = "profile-history-row";
    const main = document.createElement("div");
    const title = document.createElement("b"); title.textContent = item.description || (item.sourceType === "work" ? "Trabajo aprobado" : "Patrocinio confirmado");
    const date = document.createElement("small"); date.textContent = formatDate(item.createdAt);
    main.append(title, date);
    const value = document.createElement("strong"); value.textContent = "+" + Number(item.amount || 0) + " EXP";
    row.append(main, value); host.appendChild(row);
  });
}
async function loadCustomerWorkspace(user, sequence) {
  await httpsCallable(functions, "ensureCustomerProfileCallable")({});
  const profileSnap = await getDoc(doc(db, "userProfiles", user.uid));
  if (!profileSnap.exists()) throw new Error("No se encontró el perfil de recompensas. Reintenta iniciar sesión.");
  if (sequence !== refreshSequence) return;
  renderProfileSummary(profileSnap.data());
  const [submissionsSnap, ledgerSnap] = await Promise.all([
    getDocs(query(collection(db, "workSubmissions"), where("uid", "==", user.uid))),
    getDocs(query(collection(db, "rewardLedger"), where("uid", "==", user.uid)))
  ]);
  if (sequence !== refreshSequence) return;
  renderWorkSubmissions(submissionsSnap.docs.map(snapshot => ({ id: snapshot.id, ...snapshot.data() })));
  renderRewardHistory(ledgerSnap.docs.map(snapshot => snapshot.data()));
}
function makeAdminSubmissionRow(item) {
  const row = document.createElement("article"); row.className = "profile-admin-work-row";
  const copy = document.createElement("div");
  const title = document.createElement("b"); title.textContent = item.title || "Trabajo sin título";
  const meta = document.createElement("small"); meta.textContent = "UID: " + item.uid + " · " + formatDate(item.createdAt) + " · " + (item.fileName || "archivo");
  const desc = document.createElement("p"); desc.textContent = item.description || "Sin descripción adicional.";
  copy.append(title, meta, desc);
  const actions = document.createElement("div"); actions.className = "profile-admin-actions";
  const download = document.createElement("button"); download.type = "button"; download.className = "profile-work-action"; download.textContent = "Ver archivo";
  download.addEventListener("click", () => downloadPrivateFile(item.storagePath, item.fileName));
  const approve = document.createElement("button"); approve.type = "button"; approve.className = "profile-admin-approve"; approve.textContent = "Aprobar · +100 EXP";
  approve.addEventListener("click", () => reviewSubmission(item.id, "approve"));
  const reject = document.createElement("button"); reject.type = "button"; reject.className = "profile-admin-reject"; reject.textContent = "Rechazar";
  reject.addEventListener("click", () => reviewSubmission(item.id, "reject"));
  actions.append(download, approve, reject); row.append(copy, actions); return row;
}
async function loadAdminQueue() {
  const host = $("#profileAdminWorkList");
  if (!host || !isAdmin) return;
  const snapshot = await getDocs(query(collection(db, "workSubmissions"), where("status", "==", "pending_review")));
  const items = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
  host.replaceChildren();
  setText("#profilePendingCount", items.length + (items.length === 1 ? " pendiente" : " pendientes"));
  if (!items.length) {
    const empty = document.createElement("p"); empty.className = "profile-history-empty"; empty.textContent = "No hay trabajos pendientes."; host.appendChild(empty); return;
  }
  items.sort((a, b) => {
    const at = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
    const bt = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
    return at - bt;
  }).forEach(item => host.appendChild(makeAdminSubmissionRow(item)));
}
async function reviewSubmission(submissionId, decision) {
  const note = decision === "approve" ? "Trabajo terminado revisado y aprobado." : "El trabajo no cumple los requisitos de revisión.";
  if (!confirm(decision === "approve" ? "¿Aprobar este trabajo y otorgar 100 EXP?" : "¿Rechazar este trabajo?")) return;
  try {
    await httpsCallable(functions, "reviewWorkSubmission")({ submissionId, decision, note });
    notify(decision === "approve" ? "Trabajo aprobado: se acreditaron 100 EXP." : "Trabajo rechazado.");
    await loadAdminQueue();
    await refreshWorkspace();
  } catch (error) { setStatus("#profileAdminStatus", errorMessage(error), true); }
}


function paymentCardLabel(brand) {
  const normalized = String(brand || "tarjeta").toLowerCase();
  if (normalized === "visa") return "VISA";
  if (normalized === "mastercard") return "MASTERCARD";
  return normalized.toUpperCase();
}

function updateProfilePaymentConnectionCard(state, count = 0) {
  const card = $("#profilePaymentConnectionCard");
  const banner = $("#profilePaymentConnectionBanner");
  const bannerArt = $("#profilePaymentConnectionBannerArt");
  const bannerText = $("#profilePaymentConnectionBannerText");
  const description = $("#profilePaymentConnectionDescription");
  if (!card || !banner || !bannerText || !description) return;

  card.classList.remove("is-loading", "is-connected", "is-notConnected", "is-unavailable", "is-verifyEmail", "is-signedOut");
  card.classList.add("is-" + state);
  card.dataset.connectionState = state;

  const messages = {
    loading: ["CHECKING", "Consultando tus tarjetas guardadas…"],
    connected: ["CONNECTED", count === 1 ? "Tienes una tarjeta añadida a tu wallet." : "Tienes " + count + " tarjetas añadidas a tu wallet."],
    notConnected: ["DISCONNECTED", "No tienes tarjetas añadidas. Abre tu wallet para agregar una."],
    unavailable: ["UNAVAILABLE", "No se pudo comprobar el estado de Stripe en este momento."],
    verifyEmail: ["VERIFY EMAIL", "Verifica el correo de tu cuenta para consultar la wallet."],
    signedOut: ["SIGN IN", "Inicia sesión para consultar y administrar tus tarjetas."]
  };
  const content = messages[state] || messages.unavailable;
  bannerText.textContent = content[0];
  description.textContent = content[1];

  const hasBinaryConnectionState = state === "connected" || state === "notConnected";
  if (bannerArt) {
    bannerArt.hidden = !hasBinaryConnectionState;
    if (hasBinaryConnectionState) {
      const nextSrc = state === "connected"
        ? "assets/verification/gmail-connected-banner.png"
        : "assets/verification/gmail-not-connected-banner.png";
      if (!bannerArt.getAttribute("src") || !bannerArt.getAttribute("src").endsWith(nextSrc.split("/").pop())) {
        bannerArt.setAttribute("src", nextSrc);
      }
    }
  }
  banner.classList.toggle("is-action", !hasBinaryConnectionState);
  card.setAttribute("aria-label", "Tarjeta de pago: " + content[0].toLowerCase() + ". " + content[1]);
}

function renderSavedPaymentCards(cards, connectionState) {
  const host = $("#profileSavedCards");
  const empty = $("#profilePaymentEmpty");
  if (!host || !empty) return;
  host.querySelectorAll(".profile-saved-card").forEach(node => node.remove());
  empty.hidden = cards.length > 0;
  updateProfilePaymentConnectionCard(connectionState || (cards.length ? "connected" : "notConnected"), cards.length);
  cards.forEach(card => {
    const row = document.createElement("article"); row.className = "profile-saved-card";
    const brand = document.createElement("span"); brand.className = "profile-saved-card-brand"; brand.textContent = paymentCardLabel(card.brand);
    const copy = document.createElement("div"); copy.className = "profile-saved-card-copy";
    const title = document.createElement("b"); title.textContent = paymentCardLabel(card.brand) + " ···· " + card.last4;
    const expiry = document.createElement("small"); expiry.textContent = card.expMonth && card.expYear ? "Vence " + String(card.expMonth).padStart(2, "0") + "/" + card.expYear : "Tarjeta guardada de forma segura";
    copy.append(title, expiry);
    const controls = document.createElement("div"); controls.className = "profile-saved-card-controls";
    if (card.isDefault) {
      const badge = document.createElement("span"); badge.className = "profile-default-card-badge"; badge.textContent = "Predeterminada"; controls.appendChild(badge);
    } else {
      const makeDefault = document.createElement("button"); makeDefault.type = "button"; makeDefault.textContent = "Hacer principal";
      makeDefault.addEventListener("click", () => changeDefaultCard(card.id)); controls.appendChild(makeDefault);
    }
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "profile-remove-card"; remove.textContent = "Quitar";
    remove.addEventListener("click", () => removeSavedCard(card.id)); controls.appendChild(remove);
    row.append(brand, copy, controls); host.appendChild(row);
  });
}

async function loadSavedPaymentCards() {
  if (!currentUser) {
    renderSavedPaymentCards([], "signedOut");
    return;
  }
  if (!currentUser.emailVerified) {
    renderSavedPaymentCards([], "verifyEmail");
    setStatus("#profilePaymentStatus", "Verifica tu correo para consultar la wallet.");
    return;
  }
  if (!functions) {
    renderSavedPaymentCards([], "unavailable");
    return;
  }
  updateProfilePaymentConnectionCard("loading");
  try {
    const result = await httpsCallable(functions, "listStripeSavedCards")({});
    const cards = result.data && Array.isArray(result.data.cards) ? result.data.cards : [];
    renderSavedPaymentCards(cards, cards.length ? "connected" : "notConnected");
    setStatus("#profilePaymentStatus", cards.length ? "Tus tarjetas están vinculadas de forma segura con Stripe." : "Aún no hay tarjetas guardadas.");
  } catch (error) {
    renderSavedPaymentCards([], "unavailable");
    const message = error && error.code === "functions/failed-precondition"
      ? "La wallet de tarjetas todavía no está activada. Falta configurar Stripe en el servidor."
      : errorMessage(error);
    setStatus("#profilePaymentStatus", message, true);
  }
}

function updateCardSaveState() {
  const submit = $("#profileSaveCardButton");
  const consent = $("#profileFuturePaymentConsent");
  const holder = $("#profileCardholderName");
  if (!submit) return;
  const brandAllowed = currentCardBrand === "visa" || currentCardBrand === "mastercard";
  const brandMatches = !selectedCardBrand || currentCardBrand === selectedCardBrand;
  submit.disabled = !(
    !!stripeCardNumberElement && !!stripeCardExpiryElement && !!stripeCardCvcElement &&
    cardNumberComplete && cardExpiryComplete && cardCvcComplete &&
    !!(holder && holder.value.trim()) && !!(consent && consent.checked) &&
    brandAllowed && brandMatches
  );
}

function cardElementStyle() {
  return {
    base: {
      color: "#292929",
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      fontSize: "14px",
      fontSmoothing: "antialiased",
      "::placeholder": { color: "#b0b0b0" }
    },
    invalid: { color: "#b44f49", iconColor: "#b44f49" }
  };
}

function closeCardForm() {
  [stripeCardNumberElement, stripeCardExpiryElement, stripeCardCvcElement].forEach(element => {
    if (element) { try { element.unmount(); } catch (_) {} }
  });
  stripeCardNumberElement = null;
  stripeCardExpiryElement = null;
  stripeCardCvcElement = null;
  stripeElements = null;
  stripeInstance = null;
  selectedCardBrand = "";
  currentCardBrand = "unknown";
  cardNumberComplete = false;
  cardExpiryComplete = false;
  cardCvcComplete = false;
  const form = $("#profileCardForm");
  const wrap = $("#profileCardFormWrap");
  const button = $("#profileAddCardButton");
  if (form) form.reset();
  if (wrap) wrap.hidden = true;
  if (button) button.hidden = false;
  setText("#profileCardFormTitle", "Agregar tarjeta");
  setText("#profileCardFormBrand", "VISA · MASTERCARD");
  setStatus("#profileCardFormNote", "Los datos de tarjeta se capturan en campos seguros de Stripe. Nunca se guardan en Makii ni en Firebase.");
  const submit = $("#profileSaveCardButton");
  if (submit) { submit.disabled = true; submit.textContent = "Guardar tarjeta"; }
  const fallbacks = {
    "#profileStripeCardNumber": "1234 1234 1234 1234",
    "#profileStripeCardExpiry": "MM/AA",
    "#profileStripeCardCvc": "CVC"
  };
  Object.entries(fallbacks).forEach(([selector, value]) => {
    const host = $(selector);
    if (host) host.innerHTML = '<span class="profile-stripe-placeholder">' + value + '</span>';
  });
}

function closeCardSetupPage() {
  closeCardForm();
  const setupPage = $("#cardSetupPage");
  const walletPage = $("#paymentMethodsPage");
  if (setupPage) setupPage.classList.add("hidden");
  if (walletPage) {
    walletPage.classList.remove("hidden");
    walletPage.scrollTop = 0;
  }
  // The wallet remains open underneath this return transition.
  document.body.style.overflow = "hidden";
  const back = $("#closePaymentMethodsPage");
  if (back) back.focus();
}

function mountStripeCardFields() {
  if (!stripePublishableKey || !/^pk_(test|live)_/.test(stripePublishableKey)) {
    setStatus("#profileCardFormNote", "La interfaz está lista, pero falta configurar la clave pública de Stripe en src/firebase/payment-config.js para activar los campos seguros.", true);
    return false;
  }
  if (!window.Stripe) {
    setStatus("#profileCardFormNote", "No se pudo cargar Stripe.js. Revisa tu conexión y vuelve a intentarlo.", true);
    return false;
  }
  try {
    stripeInstance = window.Stripe(stripePublishableKey);
    stripeElements = stripeInstance.elements({ locale: "es" });
    const style = cardElementStyle();
    stripeCardNumberElement = stripeElements.create("cardNumber", { style, placeholder: "1234 1234 1234 1234" });
    stripeCardExpiryElement = stripeElements.create("cardExpiry", { style, placeholder: "MM/AA" });
    stripeCardCvcElement = stripeElements.create("cardCvc", { style, placeholder: "CVC" });
    stripeCardNumberElement.mount("#profileStripeCardNumber");
    stripeCardExpiryElement.mount("#profileStripeCardExpiry");
    stripeCardCvcElement.mount("#profileStripeCardCvc");

    stripeCardNumberElement.on("change", event => {
      cardNumberComplete = !!event.complete;
      currentCardBrand = event.brand || "unknown";
      if (event.error) {
        setStatus("#profileCardFormNote", event.error.message, true);
      } else if (cardNumberComplete && currentCardBrand !== "visa" && currentCardBrand !== "mastercard") {
        setStatus("#profileCardFormNote", "Por ahora esta wallet acepta únicamente Visa y Mastercard.", true);
      } else if (cardNumberComplete && selectedCardBrand && currentCardBrand !== selectedCardBrand) {
        setStatus("#profileCardFormNote", "Elegiste " + selectedCardBrand.toUpperCase() + ", pero el número corresponde a " + currentCardBrand.toUpperCase() + ". Revisa el método seleccionado.", true);
      } else {
        setStatus("#profileCardFormNote", "Tus datos se envían directamente a Stripe mediante campos seguros.");
      }
      updateCardSaveState();
    });
    stripeCardExpiryElement.on("change", event => {
      cardExpiryComplete = !!event.complete;
      if (event.error) setStatus("#profileCardFormNote", event.error.message, true);
      updateCardSaveState();
    });
    stripeCardCvcElement.on("change", event => {
      cardCvcComplete = !!event.complete;
      if (event.error) setStatus("#profileCardFormNote", event.error.message, true);
      updateCardSaveState();
    });
    setStatus("#profileCardFormNote", "Completa los campos. Los datos sensibles se capturan en Stripe y no pasan por Firebase.");
    updateCardSaveState();
    return true;
  } catch (error) {
    setStatus("#profileCardFormNote", error && error.message ? error.message : "No se pudieron activar los campos seguros de tarjeta.", true);
    return false;
  }
}

async function submitStripeCard(event) {
  event.preventDefault();
  const consent = $("#profileFuturePaymentConsent");
  const holder = $("#profileCardholderName");
  if (!consent || !consent.checked) {
    setStatus("#profileCardFormNote", "Confirma que autorizas guardar esta tarjeta para futuros pagos.", true);
    return;
  }
  if (!holder || !holder.value.trim()) {
    setStatus("#profileCardFormNote", "Escribe el nombre del titular tal como aparece en la tarjeta.", true);
    holder && holder.focus();
    return;
  }
  if (!stripeInstance || !stripeCardNumberElement || !stripeCardExpiryElement || !stripeCardCvcElement) {
    setStatus("#profileCardFormNote", "Primero configura Stripe para habilitar la captura segura de la tarjeta.", true);
    return;
  }
  const brandAllowed = currentCardBrand === "visa" || currentCardBrand === "mastercard";
  if (!brandAllowed || (selectedCardBrand && currentCardBrand !== selectedCardBrand)) {
    setStatus("#profileCardFormNote", selectedCardBrand
      ? "El número de tarjeta no coincide con el método seleccionado."
      : "Por ahora solo puedes agregar tarjetas Visa o Mastercard.", true);
    return;
  }
  if (!cardNumberComplete || !cardExpiryComplete || !cardCvcComplete) {
    setStatus("#profileCardFormNote", "Completa el número, la fecha de vencimiento y el CVC.", true);
    return;
  }

  const submit = $("#profileSaveCardButton");
  submit.disabled = true;
  submit.textContent = "Guardando…";
  try {
    const response = await httpsCallable(functions, "createStripeCardSetupIntent")({ futurePaymentConsent: true });
    const result = await stripeInstance.confirmCardSetup(response.data.clientSecret, {
      payment_method: {
        card: stripeCardNumberElement,
        billing_details: {
          name: holder.value.trim(),
          email: currentUser && currentUser.email ? currentUser.email : undefined
        }
      }
    });
    if (result.error) throw new Error(result.error.message || "Stripe no pudo verificar la tarjeta.");
    if (!result.setupIntent || result.setupIntent.status !== "succeeded") {
      throw new Error("Stripe todavía no confirmó que la tarjeta quedó vinculada.");
    }
    const paymentMethodId = typeof result.setupIntent.payment_method === "string"
      ? result.setupIntent.payment_method
      : result.setupIntent.payment_method && result.setupIntent.payment_method.id;
    if (paymentMethodId) {
      try { await httpsCallable(functions, "setStripeDefaultCard")({ paymentMethodId }); }
      catch (defaultError) { console.warn("[Makii Wallet] La tarjeta quedó guardada, pero no se pudo marcar como predeterminada.", defaultError); }
    }
    closeCardSetupPage();
    notify("Tarjeta vinculada correctamente.");
    await loadSavedPaymentCards();
  } catch (error) {
    setStatus("#profileCardFormNote", error.message || errorMessage(error), true);
    submit.disabled = false;
    submit.textContent = "Reintentar";
    updateCardSaveState();
  }
}

async function changeDefaultCard(paymentMethodId) {
  try {
    await httpsCallable(functions, "setStripeDefaultCard")({ paymentMethodId });
    notify("Tarjeta predeterminada actualizada.");
    await loadSavedPaymentCards();
  } catch (error) { setStatus("#profilePaymentStatus", errorMessage(error), true); }
}

async function removeSavedCard(paymentMethodId) {
  if (!confirm("¿Quieres quitar esta tarjeta de tu wallet?")) return;
  try {
    await httpsCallable(functions, "removeStripeSavedCard")({ paymentMethodId });
    notify("Tarjeta eliminada de tu wallet.");
    await loadSavedPaymentCards();
  } catch (error) { setStatus("#profilePaymentStatus", errorMessage(error), true); }
}

async function refreshWorkspace() {
  if (!currentUser || !db || !functions) return;
  const sequence = ++refreshSequence;
  const user = currentUser;
  try {
    updateEmailVerificationUI(user);

    await withTimeout((async () => {
      await loadCustomerWorkspace(user, sequence);
      if (sequence !== refreshSequence) return;
      await loadSavedPaymentCards();
      if (sequence !== refreshSequence) return;
      const token = await user.getIdTokenResult();
      if (sequence !== refreshSequence) return;
      isAdmin = token.claims.admin === true;
      const adminPanel = $("#profileAdminPanel");
      if (adminPanel) adminPanel.hidden = !isAdmin;
      if (isAdmin) await loadAdminQueue();
    })(), 20000, "La sincronización de tu cuenta está tardando demasiado. Revisa tu conexión y vuelve a abrir Perfil.");
  } catch (error) {
    if (sequence !== refreshSequence) return;
    // Invalidate any late responses so an old request cannot overwrite a newer session.
    refreshSequence++;
    publishRewardsState(true, lastKnownTotalExp, false);
    setAccountStatus(errorMessage(error), true);
    console.warn("[Makii Profile] La sincronización del perfil no terminó.", {
      code: error && error.code || null,
      message: error && error.message || null,
      uid: user.uid
    });
  }
}

function setPaymentModalAccess(isSignedIn) {
  const gate = $("#paymentAuthGate");
  const wallet = $("#profilePaymentsCard");
  if (gate) gate.hidden = !!isSignedIn;
  if (wallet) wallet.hidden = !isSignedIn;
}

function showAccount(user) {
  const accountChanged = !currentUser || currentUser.uid !== user.uid;
  currentUser = user;
  if (accountChanged) lastKnownTotalExp = 0;
  avatarDataUrl = null;
  avatarLoadSequence++;
  publishRewardsState(true, 0, true);
  setPaymentModalAccess(true);
  renderAccountIdentity(user);
  updateEmailVerificationUI(user);
  $("#profileAuthPanel").hidden = true;
  $("#profileAccountPanel").hidden = false;
  setText("#profileDisplayName", "Perfil de usuario de " + (user.displayName || user.email || "Mi cuenta"));
  setText("#profileAccountEmail", user.email || user.uid);
  loadAvatarPhoto(user);
  refreshWorkspace();
}
function showSignedOut() {
  currentUser = null; isAdmin = false; refreshSequence++;
  stopVerificationCooldown();
  updateEmailVerificationUI(null);
  lastKnownTotalExp = 0;
  avatarDataUrl = null;
  avatarLoadSequence++;
  setPaymentModalAccess(false);
  setAvatarImages(null);
  $("#profileAuthPanel").hidden = false;
  $("#profileAccountPanel").hidden = true;
  $("#profileAdminPanel").hidden = true;
  setText("#profileDisplayName", "Perfil de usuario");
  setText("#profileDescription", "Accede a tus trabajos, experiencia y beneficios.");
  setText("#profileDashboardName", "Mi cuenta");
  setText("#profileDashboardEmail", "Correo de la cuenta");
  setText("#profileDashboardVerification", "ESTADO DE CUENTA");
  setText("#profileDashboardLevel", "NIVEL 1");
  setAccountStatus("");
  renderSavedPaymentCards([], "signedOut");
  setStatus("#profilePaymentStatus", "Inicia sesión para administrar tus métodos de pago.");
  closeCardForm();
  setText("#profileWorkCount", "0");
  setText("#profileApprovedCount", "0");
  setText("#profilePendingWorkCount", "0");
  setPresenceLabel("ACCOUNT PORTAL");
  publishRewardsState(false, 0);
}
async function uploadWork(event) {
  event.preventDefault();
  if (!currentUser) { setStatus("#profileAuthStatus", "Inicia sesión para enviar un trabajo.", true); return; }
  const isVerified = await refreshEmailVerificationStatus({ silent: true });
  if (!isVerified) {
    updateEmailVerificationUI(currentUser);
    setAccountStatus("Verifica tu correo antes de enviar trabajos. Usa «Reenviar correo» si no encuentras el enlace.", true);
    notify("Verifica tu correo antes de enviar trabajos.");
    return;
  }
  const title = $("#profileWorkTitle").value.trim();
  const description = $("#profileWorkDescription").value.trim();
  const file = $("#profileWorkFile").files && $("#profileWorkFile").files[0];
  if (!title || !file) { notify("Completa el nombre y adjunta el archivo."); return; }
  if (file.size < 1 || file.size > MAX_FILE_BYTES) { notify("El archivo debe pesar entre 1 byte y 25 MB."); return; }
  const extension = extensionOf(file.name);
  if (!ALLOWED_EXTENSIONS.has(extension)) { notify("Ese formato de archivo no está permitido."); return; }
  const submit = $(".profile-form-submit", $("#profileWorkForm"));
  const progressWrap = $("#profileUploadProgress");
  const progressBar = $("#profileUploadProgressBar");
  submit.disabled = true;
  if (progressWrap) progressWrap.hidden = false;
  if (progressBar) progressBar.style.width = "0%";
  try {
    const submissionRef = doc(collection(db, "workSubmissions"));
    const storedName = safeStorageName(file.name);
    const path = `work-submissions/${currentUser.uid}/${submissionRef.id}/${storedName}`;
    const target = storageRef(storage, path);
    const task = uploadBytesResumable(target, file, {
      contentType: file.type || "application/octet-stream",
      customMetadata: { ownerUid: currentUser.uid, submissionId: submissionRef.id }
    });
    await new Promise((resolve, reject) => {
      task.on("state_changed", snapshot => {
        const percent = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        if (progressBar) progressBar.style.width = percent + "%";
      }, reject, resolve);
    });
    await setDoc(submissionRef, {
      uid: currentUser.uid,
      title,
      description,
      fileName: file.name,
      storageFileName: storedName,
      storagePath: path,
      contentType: file.type || "application/octet-stream",
      fileSize: file.size,
      status: "pending_review",
      createdAt: serverTimestamp()
    });
    $("#profileWorkForm").reset();
    $("#profileWorkFormWrap").hidden = true;
    $("#profileAddWorkButton").hidden = false;
    notify("Trabajo enviado. Quedó pendiente de revisión.");
    await refreshWorkspace();
  } catch (error) { notify(errorMessage(error)); }
  finally {
    submit.disabled = false;
    if (progressWrap) progressWrap.hidden = true;
  }
}

function bindUI() {
  bindAvatarControls();
  document.querySelectorAll("[data-auth-mode]").forEach(button => button.addEventListener("click", () => openAuthMode(button.dataset.authMode)));
  document.querySelectorAll("[data-profile-scroll]").forEach(button => button.addEventListener("click", () => {
    const target = document.getElementById(button.dataset.profileScroll);
    const viewport = $("#profileModal .profile-window");
    if (!target || !viewport) return;
    const top = target.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop - 12;
    viewport.scrollTo({ top, behavior: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    document.querySelectorAll("[data-profile-scroll]").forEach(item => item.classList.toggle("is-active", item === button));
  }));
  $("#profileLoginForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("button[type='submit']", event.currentTarget); button.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, $("#profileLoginEmail").value.trim(), $("#profileLoginPassword").value);
      setStatus("#profileAuthStatus", "Sesión iniciada.");
    } catch (error) { setStatus("#profileAuthStatus", errorMessage(error), true); }
    finally { button.disabled = false; }
  });
  const registerPassword = $("#profileRegisterPassword");
  const registerPasswordConfirm = $("#profileRegisterPasswordConfirm");
  const validatePasswordConfirmation = () => {
    if (!registerPassword || !registerPasswordConfirm) return;
    const mismatch = registerPasswordConfirm.value && registerPasswordConfirm.value !== registerPassword.value;
    registerPasswordConfirm.setCustomValidity(mismatch ? "Las contraseñas no coinciden." : "");
  };
  if (registerPassword && registerPasswordConfirm) {
    registerPassword.addEventListener("input", validatePasswordConfirmation);
    registerPasswordConfirm.addEventListener("input", validatePasswordConfirmation);
  }

  $("#profileRegisterForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $("button[type='submit']", form);
    const originalContent = button.innerHTML;
    const name = $("#profileRegisterName").value.trim();
    const email = $("#profileRegisterEmail").value.trim().toLowerCase();
    const password = registerPassword.value;
    const passwordConfirmation = registerPasswordConfirm.value;

    validatePasswordConfirmation();
    if (!form.reportValidity()) return;
    if (name.length < 2) {
      setStatus("#profileAuthStatus", "Escribe un nombre de al menos 2 caracteres.", true);
      return;
    }
    if (password.length < 8) {
      setStatus("#profileAuthStatus", "La contraseña debe tener al menos 8 caracteres.", true);
      return;
    }
    if (password !== passwordConfirmation) {
      setStatus("#profileAuthStatus", "Las contraseñas no coinciden.", true);
      return;
    }

    button.disabled = true;
    button.textContent = "Creando cuenta…";
    setStatus("#profileAuthStatus", "Estamos preparando tu cuenta…");

    let credential;
    try {
      credential = await createUserWithEmailAndPassword(auth, email, password);
    } catch (error) {
      setStatus("#profileAuthStatus", errorMessage(error), true);
      button.disabled = false;
      button.innerHTML = originalContent;
      return;
    }

    // Firebase Authentication has created the account at this point. Failures below
    // are reported as partial setup so the customer is never told the account failed.
    let profileReady = false;
    let verificationSent = false;
    let nameSaved = true;
    let profileError = null;
    let verificationError = null;

    try {
      await updateProfile(credential.user, { displayName: name });
    } catch (error) {
      nameSaved = false;
      console.warn("[Makii Rewards] La cuenta se creó, pero no se pudo guardar el nombre visible.", error);
    }

    try {
      await httpsCallable(functions, "ensureCustomerProfileCallable")({ displayName: name });
      profileReady = true;
    } catch (error) {
      profileError = error;
      console.error("[Makii Rewards] La cuenta existe, pero no se pudo preparar el perfil de cliente.", error);
    }

    try {
      auth.languageCode = "es";
      await sendEmailVerification(credential.user);
      verificationSent = true;
      startVerificationCooldown(60);
    } catch (error) {
      verificationError = error;
      console.warn("[Makii Rewards] La cuenta existe, pero no se pudo enviar el correo de verificación.", error);
    }

    currentUser = auth.currentUser || credential.user;
    renderAccountIdentity(currentUser);
    updateEmailVerificationUI(currentUser);
    form.reset();

    const messages = ["Tu cuenta se creó correctamente."];
    if (profileReady) messages.push("Tu perfil de cliente está listo.");
    else messages.push("El acceso ya existe, pero no pudimos preparar tu perfil de recompensas. Revisa que ensureCustomerProfileCallable esté desplegada en Firebase.");
    if (verificationSent) messages.push("Te enviamos un correo para verificar tu dirección.");
    else messages.push("No pudimos enviar el correo de verificación. Puedes intentarlo con el botón Reenviar correo.");
    if (!nameSaved) messages.push("El nombre visible no se pudo guardar; podrás actualizarlo después.");

    const hasSetupIssue = !profileReady || !verificationSent || !nameSaved;
    setAccountStatus(messages.join(" "), hasSetupIssue);
    notify(profileReady ? "Cuenta creada correctamente." : "Cuenta creada; falta terminar la configuración del perfil.");
    if (profileError) console.error("[Makii Rewards] Detalle de configuración del perfil:", profileError);
    if (verificationError) console.error("[Makii Rewards] Detalle del envío de verificación:", verificationError);
    button.disabled = false;
    button.innerHTML = originalContent;
  });
  $("#profileForgotPassword").addEventListener("click", async () => {
    const email = $("#profileLoginEmail").value.trim();
    if (!email) { setStatus("#profileAuthStatus", "Escribe primero tu correo para enviarte el enlace de recuperación.", true); return; }
    try { await sendPasswordResetEmail(auth, email); setStatus("#profileAuthStatus", "Si el correo está registrado, recibirás un enlace para restablecer tu contraseña."); }
    catch (error) { setStatus("#profileAuthStatus", errorMessage(error), true); }
  });
  const profileSignOutButton = $("#profileSignOutButton");
  if (profileSignOutButton) profileSignOutButton.addEventListener("click", async () => { try { await signOut(auth); notify("Sesión cerrada."); } catch (error) { notify(errorMessage(error)); } });
  const resendVerificationButton = $("#profileResendVerification");
  if (resendVerificationButton) resendVerificationButton.addEventListener("click", async () => {
    if (resendVerificationButton.disabled) return;
    resendVerificationButton.disabled = true;
    resendVerificationButton.textContent = "Enviando…";
    try {
      await resendVerificationEmail();
    } catch (error) {
      resendVerificationButton.disabled = false;
      resendVerificationButton.textContent = "Reenviar correo";
      setAccountStatus(errorMessage(error), true);
    }
  });

  const checkVerificationButton = $("#profileCheckVerification");
  if (checkVerificationButton) checkVerificationButton.addEventListener("click", async () => {
    checkVerificationButton.disabled = true;
    const originalLabel = checkVerificationButton.textContent;
    checkVerificationButton.textContent = "Comprobando…";
    const verified = await refreshEmailVerificationStatus({ silent: false, notifyOnVerified: true });
    checkVerificationButton.disabled = false;
    checkVerificationButton.textContent = originalLabel;
    if (verified) updateEmailVerificationUI(currentUser);
  });
  $("#profileAddWorkButton").addEventListener("click", () => {
    $("#profileWorkFormWrap").hidden = false;
    $("#profileAddWorkButton").hidden = true;
    $("#profileWorkTitle").focus();
  });
  $("#profileCancelWorkButton").addEventListener("click", () => {
    $("#profileWorkForm").reset();
    $("#profileWorkFormWrap").hidden = true;
    $("#profileAddWorkButton").hidden = false;
  });
  $("#profileWorkForm").addEventListener("submit", uploadWork);
  const openCardForm = (brand = "") => {
    closeCardForm();
    selectedCardBrand = brand === "visa" || brand === "mastercard" ? brand : "";
    const walletPage = $("#paymentMethodsPage");
    const setupPage = $("#cardSetupPage");
    if (walletPage) walletPage.classList.add("hidden");
    if (setupPage) {
      setupPage.classList.remove("hidden");
      setupPage.scrollTop = 0;
    }
    document.body.style.overflow = "hidden";
    $("#profileCardFormWrap").hidden = false;
    $("#profileAddCardButton").hidden = true;
    setText("#profileCardFormTitle", selectedCardBrand ? "Agregar " + selectedCardBrand.toUpperCase() : "Agregar tarjeta");
    setText("#profileCardFormBrand", selectedCardBrand ? selectedCardBrand.toUpperCase() : "VISA · MASTERCARD");
    mountStripeCardFields();
    const holder = $("#profileCardholderName");
    if (holder) holder.focus();
  };
  $("#profileAddCardButton").addEventListener("click", () => openCardForm(""));
  document.querySelectorAll("[data-open-card-setup]").forEach(methodButton => {
    methodButton.addEventListener("click", () => openCardForm(methodButton.dataset.cardBrand || ""));
  });
  $("#profileCardholderName").addEventListener("input", updateCardSaveState);
  $("#profileFuturePaymentConsent").addEventListener("change", updateCardSaveState);
  $("#profileCancelCardButton").addEventListener("click", closeCardSetupPage);
  const closeCardSetupButton = $("#closeCardSetupPage");
  if (closeCardSetupButton) closeCardSetupButton.addEventListener("click", closeCardSetupPage);
  window.addEventListener("makii:close-card-setup", closeCardSetupPage);
  $("#profileCardForm").addEventListener("submit", submitStripeCard);
  $("#profileSponsorGrantForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!isAdmin) return;
    const button = $("button[type='submit']", event.currentTarget); button.disabled = true;
    try {
      await httpsCallable(functions, "grantSponsorshipExp")({
        targetUid: $("#profileSponsorUid").value.trim(),
        sponsorshipReference: $("#profileSponsorReference").value.trim(),
        amount: Number($("#profileSponsorExp").value),
        note: $("#profileSponsorNote").value.trim()
      });
      event.currentTarget.reset();
      setStatus("#profileAdminStatus", "Patrocinio registrado y EXP acreditada correctamente.");
      notify("EXP de patrocinio acreditada.");
      await loadAdminQueue();
    } catch (error) { setStatus("#profileAdminStatus", errorMessage(error), true); }
    finally { button.disabled = false; }
  });
}

async function initializeFirebaseClient() {
  if (!firebaseConfigured) {
    const message = "Firebase aún no está configurado. Completa src/firebase/firebase-config.js y despliega las reglas y funciones indicadas en FIREBASE_REWARDS_SETUP.md.";
    setStatus("#profileAuthStatus", message, true);
    document.querySelectorAll("#profileLoginForm button, #profileRegisterForm button").forEach(button => { button.disabled = true; });
    return;
  }
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app); db = getFirestore(app); storage = getStorage(app); functions = getFunctions(app, "us-central1");
  try { await setPersistence(auth, browserLocalPersistence); }
  catch (error) { console.warn("[Makii Rewards] No se pudo establecer persistencia local.", error); }
  bindUI();
  onAuthStateChanged(auth, user => {
    if (user) showAccount(user); else showSignedOut();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkVerificationWhenReturning();
  });
  window.addEventListener("focus", checkVerificationWhenReturning);
  window.addEventListener("makii:profile-open", async () => {
    if (currentUser) {
      try { await reload(currentUser); currentUser = auth.currentUser; renderAccountIdentity(currentUser); } catch (error) { console.warn("[Makii Rewards] No se pudo refrescar el estado de la cuenta.", error); }
      refreshWorkspace();
    }
  });
  window.addEventListener("makii:request-rewards-refresh", () => {
    if (currentUser) refreshWorkspace();
    else publishRewardsState(false, 0);
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeFirebaseClient, { once: true });
else initializeFirebaseClient();
