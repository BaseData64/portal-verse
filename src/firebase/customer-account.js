import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, sendPasswordResetEmail, sendEmailVerification, reload,
  updateProfile, setPersistence, browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, collection, query, where, getDocs,
  setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import {
  getStorage, ref as storageRef, uploadBytesResumable, getBlob
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js";
import { firebaseConfig, firebaseConfigured } from "./firebase-config.js";
import { stripePublishableKey } from "./payment-config.js";

const $ = (selector, root = document) => root.querySelector(selector);
const MAX_FILE_BYTES = 25 * 1024 * 1024;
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
function setAccountStatus(message, isError = false) {
  const node = $("#profileAccountStatus");
  if (!node) return;
  node.hidden = !message;
  setStatus("#profileAccountStatus", message, isError);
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
    "auth/too-many-requests": "Hubo demasiados intentos. Espera un momento antes de volver a intentarlo.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/user-disabled": "Esta cuenta está deshabilitada. Contacta a Makii.",
    "permission-denied": "Firebase rechazó la operación por las reglas de seguridad.",
    "functions/unauthenticated": "Tu sesión expiró. Inicia sesión nuevamente.",
    "functions/permission-denied": "Esta acción requiere permisos de administrador.",
    "functions/not-found": "No está publicada la función necesaria para preparar tu perfil. Despliega las Cloud Functions del proyecto.",
    "functions/unavailable": "El servicio de cuentas no está disponible en este momento. Inténtalo de nuevo.",
    "storage/unauthorized": "No tienes permiso para subir o descargar este archivo."
  };
  return messages[code] || (error && error.message) || "Ocurrió un error inesperado.";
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
function renderAccountIdentity(user) {
  const displayName = user && (user.displayName || user.email) || "Mi cuenta";
  const email = user && (user.email || user.uid) || "Correo de la cuenta";
  setText("#profileDashboardName", displayName);
  setText("#profileDashboardEmail", email);
  setText("#profileDashboardVerification", user && user.emailVerified ? "CORREO VERIFICADO" : "CORREO SIN VERIFICAR");
  setText("#profileDashboardLevel", "NIVEL 1");
}
function renderProfileSummary(profile) {
  const totalExp = Math.max(0, Number(profile.totalExp) || 0);
  const progress = getLevelProgress(totalExp);
  setText("#profileDisplayName", currentUser.displayName || currentUser.email || "Mi cuenta");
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
  const discount = $("#profileDiscountState");
  if (discount) {
    discount.classList.toggle("is-unlocked", progress.unlocked);
    discount.replaceChildren(makeIcon(progress.unlocked ? "i-star" : "i-shield-check"));
    const copy = document.createElement("span");
    copy.textContent = progress.unlocked
      ? "¡Descuento de cliente frecuente desbloqueado! El porcentaje y las condiciones se confirmarán en el panel de Makii."
      : "El descuento de cliente frecuente se desbloquea al alcanzar el nivel 10.";
    discount.appendChild(copy);
  }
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
  await httpsCallable(functions, "ensureCustomerProfile")({});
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

function renderSavedPaymentCards(cards) {
  const host = $("#profileSavedCards");
  const empty = $("#profilePaymentEmpty");
  if (!host || !empty) return;
  host.querySelectorAll(".profile-saved-card").forEach(node => node.remove());
  empty.hidden = cards.length > 0;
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
  if (!currentUser || !functions || !currentUser.emailVerified) return;
  try {
    const result = await httpsCallable(functions, "listStripeSavedCards")({});
    const cards = result.data && Array.isArray(result.data.cards) ? result.data.cards : [];
    renderSavedPaymentCards(cards);
    setStatus("#profilePaymentStatus", cards.length ? "Tus tarjetas están vinculadas de forma segura con Stripe." : "Aún no hay tarjetas guardadas.");
  } catch (error) {
    renderSavedPaymentCards([]);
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
  try {
    const verifyNotice = $("#profileVerifyNotice");
    if (verifyNotice) verifyNotice.hidden = !!currentUser.emailVerified;
    const addWork = $("#profileAddWorkButton");
    if (addWork) addWork.disabled = !currentUser.emailVerified;
    await loadCustomerWorkspace(currentUser, sequence);
    await loadSavedPaymentCards();
    const token = await currentUser.getIdTokenResult();
    isAdmin = token.claims.admin === true;
    const adminPanel = $("#profileAdminPanel");
    if (adminPanel) adminPanel.hidden = !isAdmin;
    if (isAdmin) await loadAdminQueue();
  } catch (error) {
    setAccountStatus(errorMessage(error), true);
  }
}
function setPaymentModalAccess(isSignedIn) {
  const gate = $("#paymentAuthGate");
  const wallet = $("#profilePaymentsCard");
  if (gate) gate.hidden = !!isSignedIn;
  if (wallet) wallet.hidden = !isSignedIn;
}

function showAccount(user) {
  currentUser = user;
  setPaymentModalAccess(true);
  renderAccountIdentity(user);
  $("#profileAuthPanel").hidden = true;
  $("#profileAccountPanel").hidden = false;
  setText("#profileDisplayName", user.displayName || user.email || "Mi cuenta");
  setText("#profileAccountEmail", user.email || user.uid);
  refreshWorkspace();
}
function showSignedOut() {
  currentUser = null; isAdmin = false; refreshSequence++;
  setPaymentModalAccess(false);
  $("#profileAuthPanel").hidden = false;
  $("#profileAccountPanel").hidden = true;
  $("#profileAdminPanel").hidden = true;
  setText("#profileDisplayName", "Mi cuenta");
  setText("#profileDescription", "Accede a tus trabajos, experiencia y beneficios.");
  setText("#profileDashboardName", "Mi cuenta");
  setText("#profileDashboardEmail", "Correo de la cuenta");
  setText("#profileDashboardVerification", "ESTADO DE CUENTA");
  setText("#profileDashboardLevel", "NIVEL 1");
  setAccountStatus("");
  renderSavedPaymentCards([]);
  setStatus("#profilePaymentStatus", "Inicia sesión para administrar tus métodos de pago.");
  closeCardForm();
  setText("#profileWorkCount", "0");
  setText("#profileApprovedCount", "0");
  setText("#profilePendingWorkCount", "0");
  setPresenceLabel("ACCOUNT PORTAL");
}
async function uploadWork(event) {
  event.preventDefault();
  if (!currentUser) { setStatus("#profileAuthStatus", "Inicia sesión para enviar un trabajo.", true); return; }
  if (!currentUser.emailVerified) { notify("Verifica tu correo antes de enviar trabajos."); return; }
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
      await httpsCallable(functions, "ensureCustomerProfile")({ displayName: name });
      profileReady = true;
    } catch (error) {
      profileError = error;
      console.error("[Makii Rewards] La cuenta existe, pero no se pudo preparar el perfil de cliente.", error);
    }

    try {
      await sendEmailVerification(credential.user);
      verificationSent = true;
    } catch (error) {
      verificationError = error;
      console.warn("[Makii Rewards] La cuenta existe, pero no se pudo enviar el correo de verificación.", error);
    }

    currentUser = auth.currentUser || credential.user;
    renderAccountIdentity(currentUser);
    form.reset();

    const messages = ["Tu cuenta se creó correctamente."];
    if (profileReady) messages.push("Tu perfil de cliente está listo.");
    else messages.push("El acceso ya existe, pero no pudimos preparar tu perfil de recompensas. Revisa que ensureCustomerProfile esté desplegada en Firebase.");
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
  $("#profileSignOutButton").addEventListener("click", async () => { try { await signOut(auth); notify("Sesión cerrada."); } catch (error) { notify(errorMessage(error)); } });
  $("#profileResendVerification").addEventListener("click", async () => {
    try {
      if (!auth.currentUser) throw new Error("Inicia sesión nuevamente.");
      await sendEmailVerification(auth.currentUser);
      setAccountStatus("Correo de verificación reenviado. Revisa también la carpeta de spam.");
    } catch (error) { setAccountStatus(errorMessage(error), true); }
  });
  $("#profileCheckVerification").addEventListener("click", async () => {
    try {
      if (!auth.currentUser) throw new Error("Inicia sesión nuevamente.");
      await reload(auth.currentUser);
      currentUser = auth.currentUser;
      if (!currentUser.emailVerified) {
        setAccountStatus("Todavía no aparece como verificado. Abre el enlace del correo y vuelve a comprobarlo.", true);
        return;
      }
      await currentUser.getIdToken(true);
      renderAccountIdentity(currentUser);
      const notice = $("#profileVerifyNotice");
      if (notice) notice.hidden = true;
      notify("Correo verificado. Ya puedes enviar trabajos.");
      setAccountStatus("Tu correo ya está verificado. ¡Bienvenido a Makii Rewards!");
      await refreshWorkspace();
    } catch (error) { setAccountStatus(errorMessage(error), true); }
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
  window.addEventListener("makii:profile-open", async () => {
    if (currentUser) {
      try { await reload(currentUser); currentUser = auth.currentUser; renderAccountIdentity(currentUser); } catch (error) { console.warn("[Makii Rewards] No se pudo refrescar el estado de la cuenta.", error); }
      refreshWorkspace();
    }
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeFirebaseClient, { once: true });
else initializeFirebaseClient();
