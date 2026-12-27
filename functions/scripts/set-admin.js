#!/usr/bin/env node
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

async function main() {
  const [uid, action = "grant"] = process.argv.slice(2);
  if (!uid || !["grant", "revoke"].includes(action)) {
    console.error("Uso: node scripts/set-admin.js <FIREBASE_AUTH_UID> [grant|revoke]");
    process.exit(1);
  }
  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();
  const user = await auth.getUser(uid);
  const claims = { ...(user.customClaims || {}) };
  if (action === "grant") claims.admin = true;
  else delete claims.admin;
  await auth.setCustomUserClaims(uid, claims);
  console.log(`Permiso admin ${action === "grant" ? "concedido" : "retirado"} para ${uid}.`);
  console.log("La persona debe cerrar sesión y volver a entrar para renovar su token.");
}
main().catch((error) => { console.error(error); process.exit(1); });
