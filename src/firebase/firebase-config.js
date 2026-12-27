// Firebase Web App configuration for the portal-verse project.
// This file is loaded by the browser; never place service-account credentials here.
export const firebaseConfig = {
  apiKey: "AIzaSyD65Y-e2kkLqGQKUCUBUJntVYMB_mlIlqg",
  authDomain: "portal-verse.firebaseapp.com",
  projectId: "portal-verse",
  storageBucket: "portal-verse.firebasestorage.app",
  messagingSenderId: "1048353044945",
  appId: "1:1048353044945:web:c024b15cdd8744b56808f0",
  measurementId: "G-YJXDNX1QCP"
};

export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.storageBucket &&
  firebaseConfig.messagingSenderId &&
  firebaseConfig.appId
);
