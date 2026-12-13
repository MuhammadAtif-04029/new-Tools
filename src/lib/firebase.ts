import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  Analytics,
} from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { ApiHtmlFallbackError, safeFetchJson } from './safeFetch';

export const FIREBASE_PROJECT_ID = 'picotools-1909b';

const LOCAL_PROFILE_STORAGE_KEY = 'pico-local-profile';

const firebaseConfig = {
  apiKey: 'AIzaSyClWIkCL4jeBh1qbaUqz3BkB1_TwsdlFq4',
  authDomain: 'picotools-1909b.firebaseapp.com',
  projectId: FIREBASE_PROJECT_ID,
  storageBucket: 'picotools-1909b.firebasestorage.app',
  messagingSenderId: '346595086876',
  appId: '1:346595086876:web:c9013e50cf5a177a0b45d9',
  measurementId: 'G-C86KCXT7ZK',
};

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let analyticsInstance: Analytics | null = null;
if (typeof window !== 'undefined') {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        analyticsInstance = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      // Analytics is optional in restricted or headless browsers
    });
}

export function trackFirebaseEvent(eventName: string, params?: Record<string, string | number>) {
  try {
    if (analyticsInstance) {
      logEvent(analyticsInstance, eventName, params);
    }
  } catch {
    // Ignore telemetry failures
  }
}

export interface AppAccountUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  isLocal?: boolean;
  isServerAccount?: boolean;
}

export function firebaseUserToAccount(user: User): AppAccountUser {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'Pico Tools Member',
    photoURL: user.photoURL || null,
    isLocal: false,
    isServerAccount: false,
  };
}

export function getCurrentHostname(): string {
  return typeof window !== 'undefined' ? window.location.hostname : '';
}

export function getFirebaseAuthorizedDomainsUrl(): string {
  return `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
}

export interface ParsedFirebaseAuthError {
  code: string;
  message: string;
  isUnauthorizedDomain: boolean;
  host: string;
}

export function parseFirebaseAuthError(err: unknown): ParsedFirebaseAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const host = getCurrentHostname() || 'this domain';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'Google sign-in popup was closed before finishing.',
        isUnauthorizedDomain: false,
        host,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Popup was blocked by your browser. Allow popups or sign in with Email below.',
        isUnauthorizedDomain: false,
        host,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Google popup sign-in is blocked because "${host}" isn't listed under Authorized domains in Firebase Console (${FIREBASE_PROJECT_ID}).`,
        isUnauthorizedDomain: true,
        host,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message: 'Google sign-in is not yet enabled in the project authentication settings.',
        isUnauthorizedDomain: false,
        host,
      };
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return {
        code,
        message: 'Invalid email or password.',
        isUnauthorizedDomain: false,
        host,
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'Unable to complete registration with those details.',
        isUnauthorizedDomain: false,
        host,
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'Password must be at least 8 characters and include letters and numbers.',
        isUnauthorizedDomain: false,
        host,
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many sign-in attempts. Please wait a moment and try again.',
        isUnauthorizedDomain: false,
        host,
      };
    default:
      return {
        code: code || 'auth/error',
        message: 'Authentication could not be completed. Please check your details and try again.',
        isUnauthorizedDomain: false,
        host,
      };
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  return parseFirebaseAuthError(err).message;
}

export function loadLocalProfile(): AppAccountUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppAccountUser>;
    if (!parsed || typeof parsed.displayName !== 'string') return null;
    return {
      uid: 'local-profile',
      email: 'Saved on this device',
      displayName: parsed.displayName,
      photoURL: null,
      isLocal: true,
    };
  } catch {
    return null;
  }
}

export function saveLocalProfile(displayName = 'Pico Guest'): AppAccountUser {
  const cleanName = displayName.trim().slice(0, 60) || 'Pico Guest';
  const account: AppAccountUser = {
    uid: 'local-profile',
    email: 'Saved on this device',
    displayName: cleanName,
    photoURL: null,
    isLocal: true,
  };
  try {
    // Store only display label locally; never persist emails, passwords, or session tokens
    localStorage.setItem(LOCAL_PROFILE_STORAGE_KEY, JSON.stringify({ displayName: cleanName }));
  } catch {
    // ignore storage limits
  }
  return account;
}

export function clearLocalProfile() {
  try {
    localStorage.removeItem(LOCAL_PROFILE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export interface UserRecentRun {
  toolId: string;
  brand: string;
  at: string;
}

export interface UserAccountData {
  favorites: string[];
  recentRuns: UserRecentRun[];
  cloudSynced: boolean;
}

interface ServerAuthResponse {
  ok?: boolean;
  authenticated?: boolean;
  error?: string;
  user?: {
    uid: string;
    email: string;
    displayName: string;
    favorites?: string[];
    recentRuns?: UserRecentRun[];
  } | null;
}

export async function fetchServerSession(): Promise<{
  user: AppAccountUser | null;
  favorites: string[];
  recentRuns: UserRecentRun[];
}> {
  try {
    const data = await safeFetchJson<ServerAuthResponse>('/api/auth/session', {
      credentials: 'include',
    });
    if (!data.authenticated || !data.user) {
      return { user: null, favorites: [], recentRuns: [] };
    }
    return {
      user: {
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.displayName,
        isLocal: false,
        isServerAccount: true,
      },
      favorites: Array.isArray(data.user.favorites) ? data.user.favorites : [],
      recentRuns: Array.isArray(data.user.recentRuns) ? data.user.recentRuns : [],
    };
  } catch {
    return { user: null, favorites: [], recentRuns: [] };
  }
}

export async function registerWithServer(
  name: string,
  email: string,
  password: string
): Promise<AppAccountUser> {
  try {
    const data = await safeFetchJson<ServerAuthResponse>('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ name, email, password }),
    });
    if (!data.user) {
      throw new Error(data.error || 'Unable to create account.');
    }
    return {
      uid: data.user.uid,
      email: data.user.email,
      displayName: data.user.displayName,
      isLocal: false,
      isServerAccount: true,
    };
  } catch (err) {
    if (err instanceof ApiHtmlFallbackError) {
      throw new Error('Account server is currently unavailable on this host. Try "Continue Locally".');
    }
    throw err;
  }
}

export async function loginWithServer(email: string, password: string): Promise<{
  user: AppAccountUser;
  favorites: string[];
  recentRuns: UserRecentRun[];
}> {
  try {
    const data = await safeFetchJson<ServerAuthResponse>('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email, password }),
    });
    if (!data.user) {
      throw new Error(data.error || 'Invalid email or password.');
    }
    return {
      user: {
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.displayName,
        isLocal: false,
        isServerAccount: true,
      },
      favorites: Array.isArray(data.user.favorites) ? data.user.favorites : [],
      recentRuns: Array.isArray(data.user.recentRuns) ? data.user.recentRuns : [],
    };
  } catch (err) {
    if (err instanceof ApiHtmlFallbackError) {
      throw new Error('Account server is currently unavailable on this host. Try "Continue Locally".');
    }
    throw err;
  }
}

export async function syncServerPreferences(prefs: {
  favorites?: string[];
  recentRuns?: UserRecentRun[];
}): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/preferences', {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(prefs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function signInWithGooglePopup() {
  const cred = await signInWithPopup(auth, googleProvider);
  await upsertUserProfile(cred.user);
  trackFirebaseEvent('login', { method: 'google' });
  return cred.user;
}

export async function signInWithEmail(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  await upsertUserProfile(cred.user);
  trackFirebaseEvent('login', { method: 'password' });
  return cred.user;
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  await upsertUserProfile(cred.user, name.trim());
  trackFirebaseEvent('sign_up', { method: 'password' });
  return cred.user;
}

export async function resetUserPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser() {
  clearLocalProfile();
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
  } catch {
    // ignore network failure on logout
  }
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
}

export function subscribeAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

async function upsertUserProfile(user: User, overrideName?: string) {
  try {
    const ref = doc(db, 'users', user.uid);
    await setDoc(
      ref,
      {
        uid: user.uid,
        email: user.email || '',
        displayName: overrideName || user.displayName || 'Pico Tools Member',
        photoURL: user.photoURL || '',
        lastSeenAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Firestore may not have rules enabled on external project yet; keep auth smooth
  }
}

export async function loadUserAccountData(uid: string): Promise<UserAccountData> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      return { favorites: [], recentRuns: [], cloudSynced: true };
    }
    const data = snap.data() as {
      favorites?: unknown;
      recentRuns?: unknown;
    };
    const favorites = Array.isArray(data.favorites)
      ? data.favorites.filter((x): x is string => typeof x === 'string')
      : [];
    const recentRuns = Array.isArray(data.recentRuns)
      ? (data.recentRuns as UserRecentRun[]).slice(0, 8)
      : [];
    return { favorites, recentRuns, cloudSynced: true };
  } catch {
    return { favorites: [], recentRuns: [], cloudSynced: false };
  }
}

export async function syncUserFavorites(uid: string, favorites: string[]): Promise<boolean> {
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        favorites: favorites.slice(0, 50),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}

export async function syncUserRecentRun(
  uid: string,
  recentRuns: UserRecentRun[]
): Promise<boolean> {
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        recentRuns: recentRuns.slice(0, 8),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}
