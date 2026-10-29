import { initializeApp } from "firebase/app";
// @ts-ignore
import { initializeAuth, getReactNativePersistence } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAWRsuSO7aExQGabJBjVjXFAmcLt9v_7dU",
  authDomain: "cuidadomais-2ca59.firebaseapp.com",
  projectId: "cuidadomais-2ca59",
  storageBucket: "cuidadomais-2ca59.firebasestorage.app",
  messagingSenderId: "102302123469",
  appId: "1:102302123469:web:558e3a12eef263c2803084",
};

const app = initializeApp(firebaseConfig);

export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});

export const db = getFirestore(app);