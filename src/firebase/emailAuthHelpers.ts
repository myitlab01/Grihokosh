import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth } from './config';

export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

export interface AuthActionError {
  code?: string;
  message: string;
  needsProviderEnable?: boolean;
}

export function isValidEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function mapFirebaseEmailAuthError(err: unknown): AuthActionError {
  const code = (err as { code?: string })?.code;
  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        code,
        needsProviderEnable: true,
        message:
          'Firebase Console-এ Email/Password লগইন এখনো চালু করা হয়নি। Authentication → Sign-in method থেকে Email/Password চালু (Enable) করুন।',
      };
    case 'auth/invalid-email':
      return { code, message: 'সঠিক ইমেইল ঠিকানা লিখুন।' };
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা আছে। অনুগ্রহ করে "লগইন" ট্যাব ব্যবহার করুন।',
      };
    case 'auth/weak-password':
      return { code, message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { code, message: 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। আবার যাচাই করে চেষ্টা করুন।' };
    case 'auth/user-disabled':
      return { code, message: 'এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।' };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।',
      };
    case 'auth/network-request-failed':
      return { code, message: 'ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।' };
    default: {
      const msg = err instanceof Error ? err.message : 'প্রক্রিয়াটি সম্পন্ন করা যায়নি।';
      return { code, message: code ? `${msg} (${code})` : msg };
    }
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const normalized = email.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, normalized, password);
  return cred.user;
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName?: string,
): Promise<User> {
  const normalized = email.trim().toLowerCase();
  const cred = await createUserWithEmailAndPassword(auth, normalized, password);
  const cleanName = displayName?.trim().slice(0, 60);
  if (cleanName) {
    try {
      await updateProfile(cred.user, { displayName: cleanName });
    } catch {
      // Non-critical profile update failure
    }
  }
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // User can resend verification email from the verification screen
  }
  return cred.user;
}

export async function resendCurrentEmailVerification(): Promise<void> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('কোনো অ্যাকাউন্ট লগইন করা নেই।');
  }
  await sendEmailVerification(current);
}

export async function refreshCurrentUserVerification(): Promise<boolean> {
  const current = auth.currentUser;
  if (!current) return false;
  await current.reload();
  if (current.emailVerified) {
    await current.getIdToken(true);
    return true;
  }
  return false;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await sendPasswordResetEmail(auth, normalized);
}
