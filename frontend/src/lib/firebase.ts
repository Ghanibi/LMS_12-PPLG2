import { getAnalytics } from "firebase/analytics";
import { getApp, getApps, initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBSnojGIYsabOc_WU9MQMOxB_cHffJwrdU",
  authDomain: "lms-fabian.firebaseapp.com",
  projectId: "lms-fabian",
  storageBucket: "lms-fabian.firebasestorage.app",
  messagingSenderId: "38222313077",
  appId: "1:38222313077:web:93bc0a08d6b7294e596a3c",
  measurementId: "G-JQ22V7931R",
};

export const firebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);
export const firestore = getFirestore(firebaseApp);
export const analytics =
  typeof window === "undefined" ? undefined : getAnalytics(firebaseApp);
