import { Platform } from "react-native";
import { initializeApp } from "firebase/app";
// @ts-ignore
import { initializeAuth, getReactNativePersistence, getAuth, connectAuthEmulator } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";

// Testes locais: com EXPO_PUBLIC_USE_FIREBASE_EMULATOR=1 o app usa os emuladores
// do Firebase no computador (nada vai para o projeto real). Desligado por padrão.
const USE_EMULATOR = process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === "1";

const firebaseConfig = {
  apiKey: "AIzaSyBYFAc13IpNSZ6Ez3-PL2jmDQk-6yIkkkk",
  authDomain: "cuidadomais-35334.firebaseapp.com",
  projectId: "cuidadomais-35334",
  storageBucket: "cuidadomais-35334.firebasestorage.app",
  messagingSenderId: "269785604686",
  appId: "1:269785604686:web:9ee4793171ee637060591f",
};

const app = initializeApp(
  USE_EMULATOR ? { ...firebaseConfig, projectId: "demo-cuidadomais" } : firebaseConfig
);

// No celular a sessão fica no AsyncStorage. Na versão web (tecla "w" do Expo)
// getReactNativePersistence não existe: usa o login padrão do navegador.
export const auth =
  Platform.OS === "web"
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });

export const db = getFirestore(app);

if (USE_EMULATOR) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}