import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import HomeScreen from "../screens/HomeScreen";
import EmergenciasScreen from "../screens/EmergenciasScreen";

export type HomeStackParamList = {
  HomeMain: undefined;
  Emergencias: undefined;
};

const Stack = createNativeStackNavigator<HomeStackParamList>();

export default function HomeStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="HomeMain" component={HomeScreen} />
      <Stack.Screen name="Emergencias" component={EmergenciasScreen} />
    </Stack.Navigator>
  );
}