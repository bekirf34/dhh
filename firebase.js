import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  deleteDoc,
  doc,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

export const adminEmails = (import.meta.env.VITE_ADMIN_EMAILS || 'hdegirmenci@gelisim.edu.tr')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

let app = null;
let auth = null;
let db = null;
let provider = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  provider = new GoogleAuthProvider();
}

export { auth, db };

export function isAdminUser(user) {
  if (!user?.email) return false;
  return adminEmails.includes(user.email.toLowerCase());
}

export async function signInWithGoogle() {
  if (!isFirebaseConfigured || !auth || !provider) {
    throw new Error('Firebase ayarları henüz yapılmadı.');
  }
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser() {
  if (!isFirebaseConfigured || !auth) return;
  await signOut(auth);
}

export async function saveAttemptToCloud(attempt) {
  if (!isFirebaseConfigured || !db) return null;
  const docRef = await addDoc(collection(db, 'attempts'), attempt);
  return docRef.id;
}

export async function fetchUserAttemptsFromCloud(uid) {
  if (!isFirebaseConfigured || !db || !uid) return [];
  const q = query(
    collection(db, 'attempts'),
    where('uid', '==', uid),
    orderBy('completedAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ cloudId: d.id, ...d.data() }));
}

export async function fetchAllAttemptsFromCloud() {
  if (!isFirebaseConfigured || !db) return [];
  const q = query(collection(db, 'attempts'), orderBy('completedAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ cloudId: d.id, ...d.data() }));
}

export async function deleteAttemptFromCloud(cloudId) {
  if (!isFirebaseConfigured || !db || !cloudId) return;
  await deleteDoc(doc(db, 'attempts', cloudId));
}
