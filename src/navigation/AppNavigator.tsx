import React, { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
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

export default function AppNavigator() {
  const initial = useInitialRoute();

  if (!initial) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#fff" }}>
        <ActivityIndicator size="large" color="#1E5FD9" />
      </View>
    );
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