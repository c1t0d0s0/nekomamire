import { L } from '../i18n';
// Firebase を使うのはこのファイルだけ。ログインに関わるときに、あとから読み込む
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth,
  onAuthStateChanged, signInWithCredential, signInWithPopup, signOut,
} from 'firebase/auth';
import { emulator, type FirebaseConfig } from './config';
import { CloudError, firestore, type Remote } from './remote';

export interface Account {
  /** 遊んでいる記録と、お気に入りの保存先 */
  remote: Remote;
  favorites: Remote;
  onUser(cb: (uid: string | null) => void): void;
  /** ログインの窓を閉じたときは false */
  signIn(): Promise<boolean>;
  signOut(): Promise<void>;
}

export function connect(config: FirebaseConfig): Account {
  const auth = initializeAuth(initializeApp(config), {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver,
  });
  if (emulator) connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true });
  const idToken = async (fresh: boolean) => {
    try {
      const token = await auth.currentUser?.getIdToken(fresh);
      if (token) return token;
    } catch (e) {
      throw new CloudError((e as { code?: string }).code === 'auth/network-request-failed' ? 'offline' : 'denied');
    }
    throw new CloudError('denied');
  };
  const origin = emulator ? 'http://127.0.0.1:8180' : 'https://firestore.googleapis.com';
  return {
    remote: firestore('saves', config.projectId, origin, idToken),
    favorites: firestore('favorites', config.projectId, origin, idToken),
    onUser: (cb) => { onAuthStateChanged(auth, (u) => cb(u?.uid ?? null)); },
    async signIn() {
      // エミュレーターには Google の画面がないので、だれとしてログインするかをテストから決める
      const sub = emulator && (window as { testUser?: string }).testUser;
      if (sub) {
        await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true })));
        return true;
      }
      try { await signInWithPopup(auth, new GoogleAuthProvider()); return true; } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') return false;
        throw new Error(code === 'auth/popup-blocked' ? L('ログインの窓がブラウザに止められました。ポップアップを許可して、もう一度押してください。', 'Your browser blocked the sign-in window. Allow pop-ups and try again.')
          : code === 'auth/network-request-failed' ? L('つながりませんでした。通信を確かめて、もう一度押してください。', "Couldn't connect. Check your connection and try again.")
            : code === 'auth/unauthorized-domain' ? L('このサイトは、Firebase の承認済みドメインに入っていません。', "This site isn't on the list of authorized domains in Firebase.") : L(`ログインできませんでした(${code ?? '原因不明'})。`, `Couldn't sign in (${code ?? 'unknown reason'}).`));
      }
    },
    signOut: () => signOut(auth),
  };
}
