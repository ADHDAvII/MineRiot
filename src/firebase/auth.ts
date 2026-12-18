import {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as fbSignOut,
  onAuthStateChanged,
  User,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './config';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export type UserRole = 'operator' | 'admin' | 'viewer';

export interface UserProfile {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  photoURL: string | null;
  role: UserRole;
  nodeName: string;
}

/**
 * Loads an administrator-provisioned site profile. Authenticated identities do
 * not create or update their own profiles: that would let a new account assign
 * itself an operational role. A missing profile intentionally means pending
 * approval and grants no site access.
 */
export async function syncUserProfile(user: User): Promise<UserProfile | null> {
  if (!isFirebaseConfigured) return null;

  const userSnap = await getDoc(doc(db, 'users', user.uid));
  if (!userSnap.exists()) return null;

  const data = userSnap.data();
  const role = data.role;
  if (
    data.accessApproved !== true ||
    data.uid !== user.uid ||
    (role !== 'viewer' && role !== 'operator' && role !== 'admin')
  ) return null;

  return {
    uid: user.uid,
    email: user.email,
    phoneNumber: user.phoneNumber,
    displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'User'),
    photoURL: user.photoURL,
    role,
    nodeName: typeof data.nodeName === 'string' ? data.nodeName : 'Tiwaripur Prayagraj Node',
  };
}

// Email/password sign-in only. Public account creation is disabled.
export async function signInWithEmail(email: string, pass: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email, pass);
  return cred.user;
}

// 3. Google Sign-In (Popup)
export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

// 4. Phone Authentication
let appRecaptchaVerifier: RecaptchaVerifier | null = null;

export function setupRecaptcha(containerId: string): RecaptchaVerifier {
  if (appRecaptchaVerifier) {
    try {
      appRecaptchaVerifier.clear();
    } catch (_) {}
  }

  appRecaptchaVerifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
    callback: () => {
      // reCAPTCHA solved
    },
    'expired-callback': () => {
      // Response expired
    }
  });

  return appRecaptchaVerifier;
}

export async function sendPhoneOtp(
  phoneNumber: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  return await signInWithPhoneNumber(auth, phoneNumber, verifier);
}

export async function verifyPhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  const cred = await confirmationResult.confirm(otpCode);
  return cred.user;
}

// Sign Out
export async function signOutUser(): Promise<void> {
  await fbSignOut(auth);
}

// Auth State Listener
export function subscribeToAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}
