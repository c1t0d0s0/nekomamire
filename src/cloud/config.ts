export interface FirebaseConfig { apiKey: string; authDomain: string; projectId: string; appId: string }

// ビルドのときに firebase.ts が値に置き換える
declare const __FIREBASE__: FirebaseConfig | null;
declare const __EMULATOR__: boolean;

/** 設定がなければ null。そのときはログインの入り口を出さず、Firebase も読み込まない */
export const config: FirebaseConfig | null = __FIREBASE__;
export const emulator: boolean = __EMULATOR__;
