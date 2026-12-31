// Firebase Web App configuration for the portal-verse-21351 project.
// This file is loaded by the browser; never place service-account credentials here.
export const firebaseConfig = {
  apiKey: "AIzaSyCQo07lMdPmd_y9l1tYdERCsSd24cH5mBA",
  authDomain: "portal-verse-21351.firebaseapp.com",
  projectId: "portal-verse-21351",
  storageBucket: "portal-verse-21351.firebasestorage.app",
  messagingSenderId: "947337857030",
  appId: "1:947337857030:web:215518810629fd14e99b87",
  measurementId: "G-D6FP01LM2T"
};

export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.storageBucket &&
  firebaseConfig.messagingSenderId &&
  firebaseConfig.appId
);
