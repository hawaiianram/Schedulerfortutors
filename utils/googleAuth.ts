import { initializeApp, getApps, getApp } from 'firebase/app';
import {
    getAuth,
    setPersistence,
    browserLocalPersistence,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    signInWithPopup,
    linkWithPopup,
    reauthenticateWithPopup,
    GoogleAuthProvider,
    onAuthStateChanged,
    User
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

export const GOOGLE_SCOPES = [
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    'https://www.googleapis.com/auth/calendar.events'
];
export const SHEETS_SCOPES = GOOGLE_SCOPES;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Remember sign-in across browser tabs/restarts so users aren't forced through email+password every visit.
// Google Workspace OAuth access tokens still live strictly in memory only.
const persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => {});

const buildGoogleProvider = (opts?: { loginHint?: string; prompt?: 'select_account' | 'consent' }) => {
    const provider = new GoogleAuthProvider();
    GOOGLE_SCOPES.forEach(scope => provider.addScope(scope));
    const params: Record<string, string> = {
        include_granted_scopes: 'true'
    };
    if (opts?.loginHint) {
        params.login_hint = opts.loginHint;
    }
    if (opts?.prompt) {
        params.prompt = opts.prompt;
    }
    provider.setCustomParameters(params);
    return provider;
};

// Keep Google Workspace OAuth access token strictly in memory (never localStorage/sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface AuthStateSnapshot {
    appUser: User | null;
    sheetsUser: User | null;
    accessToken: string | null;
}

export const initGoogleAuth = (
    onStateChange: (state: AuthStateSnapshot) => void
) => {
    let active = true;
    let unsubscribe = () => {};

    persistenceReady.finally(() => {
        if (!active) return;
        unsubscribe = onAuthStateChanged(auth, (user: User | null) => {
            if (!user) {
                cachedAccessToken = null;
                onStateChange({ appUser: null, sheetsUser: null, accessToken: null });
                return;
            }
            if (cachedAccessToken) {
                onStateChange({ appUser: user, sheetsUser: user, accessToken: cachedAccessToken });
            } else if (!isSigningIn) {
                onStateChange({ appUser: user, sheetsUser: null, accessToken: null });
            }
        });
    });

    return () => {
        active = false;
        unsubscribe();
    };
};

export const signInWithPassword = async (email: string, password: string): Promise<User> => {
    await persistenceReady;
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    return credential.user;
};

export const requestPasswordReset = async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email.trim());
};

export interface GoogleSignInOptions {
    switchAccount?: boolean;
    forceConsent?: boolean;
}

export const googleSignIn = async (
    options?: GoogleSignInOptions
): Promise<{ user: User; accessToken: string }> => {
    await persistenceReady;
    try {
        isSigningIn = true;
        const currentUser = auth.currentUser;
        const hasGoogleLinked = Boolean(
            currentUser?.providerData.some(p => p.providerId === GoogleAuthProvider.PROVIDER_ID)
        );

        // Only prompt for account selection or consent when explicitly requested.
        // Default flow skips prompt:'consent' so previously granted permissions are reused smoothly.
        const provider = buildGoogleProvider({
            loginHint: !options?.switchAccount && currentUser?.email ? currentUser.email : undefined,
            prompt: options?.switchAccount
                ? 'select_account'
                : options?.forceConsent
                    ? 'consent'
                    : undefined
        });

        let result;
        if (options?.switchAccount) {
            result = await signInWithPopup(auth, provider);
        } else if (currentUser && hasGoogleLinked) {
            try {
                result = await reauthenticateWithPopup(currentUser, provider);
            } catch (err: unknown) {
                const code = (err as { code?: string })?.code;
                if (code === 'auth/user-mismatch' || code === 'auth/invalid-credential') {
                    result = await signInWithPopup(auth, provider);
                } else {
                    throw err;
                }
            }
        } else if (currentUser) {
            try {
                result = await linkWithPopup(currentUser, provider);
            } catch (err: unknown) {
                const code = (err as { code?: string })?.code;
                if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
                    result = await signInWithPopup(auth, provider);
                } else {
                    throw err;
                }
            }
        } else {
            result = await signInWithPopup(auth, provider);
        }

        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (!credential?.accessToken) {
            throw new Error('Could not obtain a Google access token.');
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

export const appSignOut = async () => {
    cachedAccessToken = null;
    await auth.signOut();
};

export const googleSignOut = async () => {
    cachedAccessToken = null;
    await auth.signOut();
};
