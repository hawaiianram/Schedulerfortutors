import { initializeApp, getApps, getApp } from 'firebase/app';
import {
    getAuth,
    signInWithPopup,
    GoogleAuthProvider,
    onAuthStateChanged,
    User
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

export const SHEETS_SCOPES = [
    'https://www.googleapis.com/auth/spreadsheets'
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SHEETS_SCOPES.forEach(scope => provider.addScope(scope));

// Keep OAuth access token strictly in memory (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initGoogleAuth = (
    onAuthSuccess?: (user: User, token: string) => void,
    onAuthFailure?: () => void
) => {
    return onAuthStateChanged(auth, (user: User | null) => {
        if (user) {
            if (cachedAccessToken) {
                if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
            } else if (!isSigningIn) {
                cachedAccessToken = null;
                if (onAuthFailure) onAuthFailure();
            }
        } else {
            cachedAccessToken = null;
            if (onAuthFailure) onAuthFailure();
        }
    });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
    try {
        isSigningIn = true;
        const result = await signInWithPopup(auth, provider);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (!credential?.accessToken) {
            throw new Error('Could not obtain a Google Sheets access token.');
        }
        cachedAccessToken = credential.accessToken;
        return { user: result.user, accessToken: cachedAccessToken };
    } finally {
        isSigningIn = false;
    }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = () => {
    cachedAccessToken = null;
};

export const googleSignOut = async () => {
    await auth.signOut();
    cachedAccessToken = null;
};
