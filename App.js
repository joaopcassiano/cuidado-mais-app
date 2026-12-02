import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import AppNavigator from "./src/navigation/AppNavigator";

// Na versão web (navegador), o app aparece centralizado com largura de celular,
// em vez de esticado na tela do computador. No celular nada muda.
const isWeb = Platform.OS === "web";

export default function App() {
  return (
    <SafeAreaProvider>
      <View style={isWeb ? styles.webBackground : styles.fill}>
        <View style={isWeb ? styles.webPhone : styles.fill}>
          <AppNavigator />
        </View>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  webBackground: {
    flex: 1,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
  },
  webPhone: {
    flex: 1,
    width: "100%",
    maxWidth: 480,
    backgroundColor: "#fff",
    overflow: "hidden",
    shadowColor: "#0F3B99",
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
  },
});
