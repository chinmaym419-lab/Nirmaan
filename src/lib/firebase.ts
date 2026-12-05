import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

export const googleAuthProvider = new GoogleAuthProvider();
GOOGLE_DRIVE_SCOPES.forEach((scope) => googleAuthProvider.addScope(scope));

// In-memory only OAuth access token (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

export function subscribeFirebaseAuth(
  onSignedIn: (user: User, idToken: string, driveAccessToken: string | null) => void,
  onSignedOut: () => void,
) {
  return onAuthStateChanged(auth, async (user) => {
    if (user && !isSigningIn) {
      try {
        const idToken = await user.getIdToken();
        onSignedIn(user, idToken, cachedDriveAccessToken);
      } catch {
        cachedDriveAccessToken = null;
        onSignedOut();
      }
    } else if (!user) {
      cachedDriveAccessToken = null;
      onSignedOut();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  idToken: string;
  driveAccessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedDriveAccessToken = credential?.accessToken ?? null;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      idToken,
      driveAccessToken: cachedDriveAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export async function firebaseSignOut(): Promise<void> {
  cachedDriveAccessToken = null;
  await auth.signOut();
}
