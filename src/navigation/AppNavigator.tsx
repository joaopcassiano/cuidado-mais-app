import React, { useEffect, useState } from "react";
import { Platform } from "react-native";
import BrandLoader from "../components/BrandLoader";
import { NavigationContainer } from "@react-navigation/native";
import { onAuthStateChanged } from "firebase/auth";
import { collection, query, where, getDocs } from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import LoginScreen from "../screens/LoginScreen";
import SignUpScreen from "../screens/SignUpScreen";
import CreateElderlyProfileScreen from "../screens/CreateElderlyProfileScreen";
import CaregiverSignupScreen from "../screens/CaregiverSignupScreen";
import ProfileCreatedScreen from "../screens/ProfileCreatedScreen";
import JoinExistingProfileScreen from "../screens/JoinExistingProfileScreen";
import AssistenteCuidadoMaisScreen from "../screens/AssistenteCuidadoMaisScreen";
import MainTabNavigator from "./MainTabNavigator";
import { PatientProvider } from "../context/PatientContext";
import type { ElderlyProfileData, CaregiverSignupParams } from "../types/navigation";

export type RootStackParamList = {
  Login: undefined;
  SignUp: undefined;
  CreateElderlyProfile: undefined;
  JoinExistingProfile: undefined;
  CaregiverSignup: CaregiverSignupParams;
  ProfileCreated: {
    elderlyName: string;
    accessCode: string;
    avatarId: string;
    birthDate: string;
    patientId: string;
    wasJoin?: boolean;
  };
  Dashboard: { patientIds: string[] };
};

// Tipagem das telas autenticadas (com acesso ao PatientProvider)
export type AuthenticatedStackParamList = {
  MainTabs: undefined;
  AssistenteCuidadoMais: undefined;
};

const RootStack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthenticatedStackParamList>();

function DashboardWrapper({ route }: NativeStackScreenProps<RootStackParamList, "Dashboard">) {
  return (
    <PatientProvider initialPatientIds={route.params.patientIds}>
      <AuthStack.Navigator screenOptions={{ headerShown: false }}>
        <AuthStack.Screen name="MainTabs" component={MainTabNavigator} />
        <AuthStack.Screen name="AssistenteCuidadoMais" component={AssistenteCuidadoMaisScreen} />
      </AuthStack.Navigator>
    </PatientProvider>
  );
}

// Se já existe sessão salva (Firebase + AsyncStorage), abre direto no Dashboard
function useInitialRoute() {
  const [initial, setInitial] = useState<{ route: "Login" | "SignUp" | "Dashboard"; patientIds: string[] } | null>(null);

  useEffect(() => {
    let handled = false;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      // Só o primeiro evento importa; os seguintes (login/cadastro) são tratados pelas telas
      if (handled) return;
      handled = true;
      unsubscribe();

      if (!user) {
        setInitial({ route: "Login", patientIds: [] });
        return;
      }
      try {
        const snapshot = await getDocs(
          query(collection(db, "patients"), where("caregiverIds", "array-contains", user.uid))
        );
        const patientIds = snapshot.docs.map((d) => d.id);
        // Logado mas sem idoso: abre na escolha "criar perfil / entrar com código"
        setInitial(patientIds.length > 0 ? { route: "Dashboard", patientIds } : { route: "SignUp", patientIds: [] });
      } catch {
        setInitial({ route: "Login", patientIds: [] });
      }
    });
    return () => {
      handled = true;
      unsubscribe();
    };
  }, []);

  return initial;
}

// Versão web: esmaece e remove a tela de carregamento do public/index.html
// quando o app já sabe para qual tela ir (login ou início)
function useHideWebPreloader(ready: boolean) {
  useEffect(() => {
    if (!ready || Platform.OS !== "web" || typeof document === "undefined") return;
    const el = document.getElementById("cuidado-preloader");
    if (!el) return;
    // Fica ao menos um ciclo do "batimento" (1,4 s desde a abertura da página),
    // para não aparecer e sumir num piscar quando o app carrega muito rápido
    const wait = Math.max(0, 1400 - performance.now());
    let removeTimer: ReturnType<typeof setTimeout>;
    const hideTimer = setTimeout(() => {
      el.classList.add("is-hidden");
      removeTimer = setTimeout(() => el.remove(), 450);
    }, wait);
    return () => {
      clearTimeout(hideTimer);
      clearTimeout(removeTimer);
    };
  }, [ready]);
}

export default function AppNavigator() {
  const initial = useInitialRoute();
  useHideWebPreloader(!!initial);

  if (!initial) {
    return <BrandLoader />;
  }

  return (
    // documentTitle: título da aba do navegador na versão web (em vez do nome interno da tela)
    <NavigationContainer documentTitle={{ formatter: () => "Cuidado+" }}>
      <RootStack.Navigator initialRouteName={initial.route} screenOptions={{ headerShown: false }}>
        <RootStack.Screen name="Login" component={LoginScreen} />
        <RootStack.Screen name="SignUp" component={SignUpScreen} />
        <RootStack.Screen name="CreateElderlyProfile" component={CreateElderlyProfileScreen} />
        <RootStack.Screen name="CaregiverSignup" component={CaregiverSignupScreen} />
        <RootStack.Screen name="ProfileCreated" component={ProfileCreatedScreen} />
        <RootStack.Screen name="JoinExistingProfile" component={JoinExistingProfileScreen} />
        <RootStack.Screen
          name="Dashboard"
          component={DashboardWrapper}
          initialParams={{ patientIds: initial.patientIds }}
        />
      </RootStack.Navigator>
    </NavigationContainer>
  );
}