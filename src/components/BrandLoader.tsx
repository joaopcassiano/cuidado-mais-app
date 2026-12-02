import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, Text, View } from "react-native";

// Tela de carregamento do Cuidado+ dentro do app (enquanto confere o login).
// Mesmo visual do pré-carregamento do site (public/index.html): logo "batendo"
// como um coração e a frase de cuidado.
export default function BrandLoader() {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const beat = (to: number, duration: number) =>
      Animated.timing(scale, { toValue: to, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true });

    // Duas batidas e uma pausa, em loop
    const loop = Animated.loop(
      Animated.sequence([beat(1.07, 200), beat(1, 200), beat(1.04, 200), beat(1, 400), Animated.delay(400)])
    );
    loop.start();
    return () => loop.stop();
  }, [scale]);

  return (
    <View style={styles.container}>
      <Animated.Image
        source={require("../../assets/logo-cuidadomais.png")}
        style={[styles.logo, { transform: [{ scale }] }]}
        resizeMode="contain"
        accessibilityLabel="Cuidado+"
      />
      <Text style={styles.text}>Cuidando de quem você ama…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    gap: 18,
  },
  logo: { width: 168, height: 112 },
  text: { fontSize: 15, color: "#5B6472", letterSpacing: 0.2 },
});
