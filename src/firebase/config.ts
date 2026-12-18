import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'mineriotadhd.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'mineriotadhd',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'mineriotadhd.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

// Check if credentials are configured
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && 
  firebaseConfig.projectId && 
  firebaseConfig.appId
);

// Initialize Firebase safely
export const app = getApps().length > 0 ? getApp() : initializeApp(
  isFirebaseConfigured
    ? firebaseConfig
    : {
        ...firebaseConfig,
        apiKey: firebaseConfig.apiKey || 'AIzaSyMockKeyForDevelopmentOnly',
        appId: firebaseConfig.appId || '1:1234567890:web:mockwebapp123',
      }
);

export const auth = getAuth(app);
export const db = getFirestore(app);
