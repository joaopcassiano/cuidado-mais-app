import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import HomeStackNavigator from "./HomeStackNavigator";
import AtividadesScreen from "../screens/AtividadesScreen";
import MedicamentosScreen from "../screens/MedicamentosScreen";
import ConsultasScreen from "../screens/ConsultasScreen";
import MaisStackNavigator from "./MaisStackNavigator";

const AZUL = "#1E5FD9";

export type MainTabParamList = {
  Início: undefined;
  "Atividades Físicas": undefined;
  Medicamentos: undefined;
  Consultas: undefined;
  Mais: undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

const ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Início: "home-outline",
  "Atividades Físicas": "walk-outline",
  Medicamentos: "medkit-outline",
  Consultas: "calendar-outline",
  Mais: "ellipsis-horizontal-outline",
};

export default function MainTabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: AZUL,
        tabBarInactiveTintColor: "#8A93A6",
        tabBarIcon: ({ color, size }) => (
          <Ionicons
            name={ICONS[route.name as keyof MainTabParamList]}
            size={size}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen name="Início" component={HomeStackNavigator} />
      <Tab.Screen name="Atividades Físicas" component={AtividadesScreen} />
      <Tab.Screen name="Medicamentos" component={MedicamentosScreen} />
      <Tab.Screen name="Consultas" component={ConsultasScreen} />
      <Tab.Screen name="Mais" component={MaisStackNavigator} />
    </Tab.Navigator>
  );
}