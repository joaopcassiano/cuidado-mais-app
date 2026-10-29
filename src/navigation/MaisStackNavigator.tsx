import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import MaisScreen from "../screens/MaisScreen";
import MeuPerfilScreen from "../screens/MeuPerfilScreen";
import CuidadoresFamiliaresScreen from "../screens/CuidadoresFamiliaresScreen";
import NotificacoesScreen from "../screens/NotificacoesScreen";

export type MaisStackParamList = {
  MaisHome: undefined;
  MeuPerfil: undefined;
  CuidadoresFamiliares: undefined;
  Notificacoes: undefined; // <- Adicionado aqui
};

const Stack = createNativeStackNavigator<MaisStackParamList>();

export default function MaisStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MaisHome" component={MaisScreen} />
      <Stack.Screen name="MeuPerfil" component={MeuPerfilScreen} />
      <Stack.Screen name="CuidadoresFamiliares" component={CuidadoresFamiliaresScreen} />
      <Stack.Screen name="Notificacoes" component={NotificacoesScreen} />
    </Stack.Navigator>
  );
}