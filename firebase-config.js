// Firebase settings for shared trip itineraries (Visitor mode), project "Maui Map" (maui-map-a4ba7).
// These values identify the project; they are not passwords. Access is controlled by firestore.rules
// (published in the Firebase console): one trip at a time, by its long random link id.
// Set to null to keep trips on each device only.
window.MDM_FIREBASE = {
  apiKey: "AIzaSyAyuQf-IaXv_HcC-Qi2l4aebhQKxjdt-RQ",
  authDomain: "maui-map-a4ba7.firebaseapp.com",
  projectId: "maui-map-a4ba7",
  storageBucket: "maui-map-a4ba7.firebasestorage.app",
  messagingSenderId: "240138363194",
  appId: "1:240138363194:web:33020931502bb9446d3003"
};

// Gemini behind the Ask box (Firebase AI Logic, Gemini Developer API free tier). Set model to null to turn it off.
window.MDM_AI = { model: "gemini-3.5-flash-lite" };

// App Check (protects the free Gemini quota): Fraud Defense / reCAPTCHA Enterprise site key "Maui Day Map",
// allowed on kylenunez2015-maker.github.io. A site key is public. Add a new domain to this key if the site moves.
window.MDM_RECAPTCHA = { provider: "enterprise", siteKey: "6LfqoEAuAAAAALw-08-Ckp_RqmFZp55fJDlsA3Fp" };
