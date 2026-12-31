const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { computeProgress } = require("./rewards");

if (getApps().length === 0) initializeApp();
const db = getFirestore();
const REGION = "us-central1";
const WORK_EXP = 100;
const MAX_LEVEL = 10;
const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");

function requireAuth(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  return request.auth;
}
function requireAdmin(request) {
  const auth = requireAuth(request);
  if (auth.token.admin !== true) throw new HttpsError("permission-denied", "Se requieren permisos de administrador.");
  return auth;
}
function cleanText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function profileDefaults(uid, displayName, email) {
  return {
    uid,
    displayName: cleanText(displayName, 48) || "Cliente Makii",
    email: cleanText(email, 160).toLowerCase(),
    ...computeProgress(0),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };
}

exports.ensureCustomerProfileCallable = onCall({ region: REGION, maxInstances: 10, cors: true }, async (request) => {
  const auth = requireAuth(request);
  const profileRef = db.collection("userProfiles").doc(auth.uid);
  const requestedName = cleanText(request.data && request.data.displayName, 48) || cleanText(auth.token.name, 48);
  let created = false;
  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(profileRef);
    if (!snapshot.exists) {
      tx.create(profileRef, profileDefaults(auth.uid, requestedName, auth.token.email));
      created = true;
      return;
    }

    // The auth-state listener can call this while registration is still saving the
    // display name. Replace only the initial placeholder, never a name the user chose later.
    const existingName = cleanText(snapshot.data().displayName, 48);
    if (requestedName && (!existingName || existingName === "Cliente Makii")) {
      tx.update(profileRef, {
        displayName: requestedName,
        updatedAt: FieldValue.serverTimestamp()
      });
    }
  });
  return { ok: true, created, uid: auth.uid };
});

exports.reviewWorkSubmission = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const admin = requireAdmin(request);
  const submissionId = cleanText(request.data && request.data.submissionId, 140);
  const decision = request.data && request.data.decision;
  const note = cleanText(request.data && request.data.note, 240);
  if (!submissionId || !["approve", "reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "La solicitud de revisión no es válida.");
  }

  const submissionRef = db.collection("workSubmissions").doc(submissionId);
  const ledgerRef = db.collection("rewardLedger").doc("work_" + submissionId);
  let awarded = 0;
  let resultingLevel = 1;
  await db.runTransaction(async (tx) => {
    const submissionSnap = await tx.get(submissionRef);
    if (!submissionSnap.exists) throw new HttpsError("not-found", "No se encontró el trabajo.");
    const submission = submissionSnap.data();
    if (submission.status !== "pending_review") throw new HttpsError("failed-precondition", "Este trabajo ya fue revisado.");
    const profileRef = db.collection("userProfiles").doc(submission.uid);
    const profileSnap = await tx.get(profileRef);
    const ledgerSnap = await tx.get(ledgerRef);
    if (decision === "approve" && ledgerSnap.exists) throw new HttpsError("already-exists", "Este trabajo ya recibió EXP.");
    if (decision === "reject") {
      tx.update(submissionRef, {
        status: "rejected", reviewedAt: FieldValue.serverTimestamp(), reviewedBy: admin.uid,
        reviewNote: note || "No aprobado."
      });
      return;
    }
    const currentTotal = profileSnap.exists ? Number(profileSnap.data().totalExp || 0) : 0;
    const next = computeProgress(currentTotal + WORK_EXP);
    if (profileSnap.exists) {
      tx.update(profileRef, { ...next, updatedAt: FieldValue.serverTimestamp() });
    } else {
      tx.create(profileRef, {
        ...profileDefaults(submission.uid, "Cliente Makii", ""),
        ...next,
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    tx.create(ledgerRef, {
      uid: submission.uid, amount: WORK_EXP, sourceType: "work", sourceId: submissionId,
      description: "Trabajo terminado aprobado: " + cleanText(submission.title, 80),
      createdAt: FieldValue.serverTimestamp(), createdBy: admin.uid
    });
    tx.update(submissionRef, {
      status: "approved", reviewedAt: FieldValue.serverTimestamp(), reviewedBy: admin.uid,
      reviewNote: note || "Trabajo verificado y aprobado.", expAwarded: WORK_EXP
    });
    awarded = WORK_EXP;
    resultingLevel = next.level;
  });
  return { ok: true, decision, awarded, level: resultingLevel };
});

exports.grantSponsorshipExp = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const admin = requireAdmin(request);
  const targetUid = cleanText(request.data && request.data.targetUid, 128);
  const sponsorshipReference = cleanText(request.data && request.data.sponsorshipReference, 100);
  const amount = Number(request.data && request.data.amount);
  const note = cleanText(request.data && request.data.note, 180);
  if (!targetUid || !sponsorshipReference || !note || !Number.isInteger(amount) || amount < 25 || amount > 50) {
    throw new HttpsError("invalid-argument", "Indica UID, referencia única, nota y una recompensa entera de 25 a 50 EXP.");
  }
  const safeReference = sponsorshipReference.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  if (!safeReference) throw new HttpsError("invalid-argument", "La referencia del patrocinio debe contener letras o números.");
  const ledgerRef = db.collection("rewardLedger").doc("sponsor_" + safeReference);
  const profileRef = db.collection("userProfiles").doc(targetUid);
  let resultingLevel = 1;
  await db.runTransaction(async (tx) => {
    const [profileSnap, ledgerSnap] = await Promise.all([tx.get(profileRef), tx.get(ledgerRef)]);
    if (!profileSnap.exists) throw new HttpsError("not-found", "No existe una cuenta con ese UID.");
    if (ledgerSnap.exists) throw new HttpsError("already-exists", "Esa referencia de patrocinio ya fue utilizada.");
    const currentTotal = Number(profileSnap.data().totalExp || 0);
    const next = computeProgress(currentTotal + amount);
    tx.update(profileRef, { ...next, updatedAt: FieldValue.serverTimestamp() });
    tx.create(ledgerRef, {
      uid: targetUid, amount, sourceType: "sponsorship", sourceId: sponsorshipReference,
      description: "Patrocinio verificado · " + note,
      createdAt: FieldValue.serverTimestamp(), createdBy: admin.uid
    });
    resultingLevel = next.level;
  });
  return { ok: true, awarded: amount, level: resultingLevel };
});


// -----------------------------------------------------------------------------
// Makii Wallet — Stripe card vaulting.
// Card numbers/CVC never reach Firebase: Stripe.js tokenizes them in the browser.
// Firestore keeps only provider customer IDs and consent metadata.
// -----------------------------------------------------------------------------
function requireVerifiedCustomer(request) {
  const auth = requireAuth(request);
  if (auth.token.email_verified !== true) {
    throw new HttpsError("failed-precondition", "Verifica tu correo antes de agregar un método de pago.");
  }
  return auth;
}

async function stripeRequest(method, path, params, idempotencyKey) {
  const secret = STRIPE_SECRET_KEY.value();
  if (!secret) throw new HttpsError("failed-precondition", "Stripe todavía no está configurado en el servidor.");
  const headers = { Authorization: "Bearer " + secret };
  const options = { method, headers };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  if (params && method !== "GET") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    options.body = new URLSearchParams(params).toString();
  }
  const response = await fetch("https://api.stripe.com/v1/" + path, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("[Makii Wallet] Stripe API error", response.status, payload && payload.error && payload.error.code);
    throw new HttpsError("failed-precondition", "Stripe no pudo completar la operación. Revisa la configuración de pagos e inténtalo de nuevo.");
  }
  return payload;
}

async function getOrCreateStripeCustomer(auth) {
  const ref = db.collection("paymentCustomers").doc(auth.uid);
  const existing = await ref.get();
  if (existing.exists && existing.data().stripeCustomerId) return existing.data().stripeCustomerId;

  const params = { "metadata[firebase_uid]": auth.uid };
  if (auth.token.email) params.email = auth.token.email;
  if (auth.token.name) params.name = cleanText(auth.token.name, 80);
  // Stable idempotency key prevents duplicate Stripe customers on retries.
  const created = await stripeRequest("POST", "customers", params, "makii_customer_" + auth.uid);
  await ref.set({
    uid: auth.uid,
    stripeCustomerId: created.id,
    provider: "stripe",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return created.id;
}

async function getOwnedStripePaymentMethod(auth, paymentMethodId) {
  const customerId = await getOrCreateStripeCustomer(auth);
  if (!/^pm_[A-Za-z0-9]+$/.test(paymentMethodId)) {
    throw new HttpsError("invalid-argument", "La tarjeta seleccionada no es válida.");
  }
  const paymentMethod = await stripeRequest("GET", "payment_methods/" + encodeURIComponent(paymentMethodId));
  if (paymentMethod.customer !== customerId || paymentMethod.type !== "card") {
    throw new HttpsError("permission-denied", "Esa tarjeta no pertenece a tu cuenta.");
  }
  return { customerId, paymentMethod };
}

exports.createStripeCardSetupIntent = onCall({ region: REGION, maxInstances: 10, secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const auth = requireVerifiedCustomer(request);
  if (!request.data || request.data.futurePaymentConsent !== true) {
    throw new HttpsError("failed-precondition", "Debes aceptar el consentimiento para guardar la tarjeta.");
  }
  const customerId = await getOrCreateStripeCustomer(auth);
  const setupIntent = await stripeRequest("POST", "setup_intents", {
    customer: customerId,
    usage: "off_session",
    "payment_method_types[0]": "card",
    "metadata[firebase_uid]": auth.uid,
    "metadata[purpose]": "makii_future_work_payments"
  }, "makii_setup_" + auth.uid + "_" + Date.now());
  await db.collection("paymentConsents").doc(auth.uid).set({
    uid: auth.uid,
    provider: "stripe",
    purpose: "save_card_for_future_work_payments",
    consentedAt: FieldValue.serverTimestamp(),
    consentVersion: "2026-12-25-v1"
  }, { merge: true });
  return { clientSecret: setupIntent.client_secret };
});

exports.listStripeSavedCards = onCall({ region: REGION, maxInstances: 10, secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const auth = requireVerifiedCustomer(request);
  const customerId = await getOrCreateStripeCustomer(auth);
  const [customer, result] = await Promise.all([
    stripeRequest("GET", "customers/" + encodeURIComponent(customerId)),
    stripeRequest("GET", "payment_methods?customer=" + encodeURIComponent(customerId) + "&type=card")
  ]);
  const defaultId = customer.invoice_settings && customer.invoice_settings.default_payment_method || null;
  const cards = (result.data || []).map(item => ({
    id: item.id,
    brand: item.card && item.card.brand || "card",
    last4: item.card && item.card.last4 || "••••",
    expMonth: item.card && item.card.exp_month || null,
    expYear: item.card && item.card.exp_year || null,
    isDefault: item.id === defaultId
  }));
  return { cards };
});

exports.setStripeDefaultCard = onCall({ region: REGION, maxInstances: 10, secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const auth = requireVerifiedCustomer(request);
  const paymentMethodId = cleanText(request.data && request.data.paymentMethodId, 100);
  const { customerId } = await getOwnedStripePaymentMethod(auth, paymentMethodId);
  await stripeRequest("POST", "customers/" + encodeURIComponent(customerId), {
    "invoice_settings[default_payment_method]": paymentMethodId
  });
  return { ok: true };
});

exports.removeStripeSavedCard = onCall({ region: REGION, maxInstances: 10, secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const auth = requireVerifiedCustomer(request);
  const paymentMethodId = cleanText(request.data && request.data.paymentMethodId, 100);
  const { customerId } = await getOwnedStripePaymentMethod(auth, paymentMethodId);
  const customer = await stripeRequest("GET", "customers/" + encodeURIComponent(customerId));
  if (customer.invoice_settings && customer.invoice_settings.default_payment_method === paymentMethodId) {
    await stripeRequest("POST", "customers/" + encodeURIComponent(customerId), {
      "invoice_settings[default_payment_method]": ""
    });
  }
  await stripeRequest("POST", "payment_methods/" + encodeURIComponent(paymentMethodId) + "/detach", {});
  return { ok: true };
});
