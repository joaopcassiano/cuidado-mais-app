import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Image,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "JoinExistingProfile">;

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const CINZA_BORDA = "#D9DEE8";

export default function JoinExistingProfileScreen({ navigation }: Props) {
  const [accessCode, setAccessCode] = useState("");

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert } = useAppAlert(false);

  function handleAccess() {
    const code = accessCode.trim().toUpperCase();
    if (!code) {
      showAlert("Atenção", "Digite o código de acesso.");
      return;
    }
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      showAlert("Código inválido", "O código de acesso tem 6 letras e números. Confira e tente novamente.");
      return;
    }

    // A verificação do código acontece ao finalizar o cadastro (precisa estar logado)
    navigation.navigate("CaregiverSignup", { mode: "join", accessCode: code });
  }

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 20 : 0}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={AZUL} />
        </TouchableOpacity>

        <View style={styles.iconWrapper}>
          <Ionicons name="people-outline" size={32} color={AZUL} />
        </View>

        <Text style={styles.title}>Entrar em perfil existente</Text>
        <Text style={styles.subtitle}>
          Digite o código de acesso para acompanhar um idoso.
        </Text>

        <View style={styles.infoBox}>
          <Ionicons name="shield-checkmark-outline" size={18} color={AZUL_ESCURO} />
          <Text style={styles.infoText}>
            O código é fornecido por um familiar ou cuidador responsável.
          </Text>
        </View>

        <Text style={styles.label}>Código de acesso</Text>
        <View style={styles.inputGroup}>
          <Ionicons name="key-outline" size={20} color="#8A93A6" style={styles.icon} />
          <TextInput
            style={styles.input}
            placeholder="Digite o código de acesso"
            autoCapitalize="characters"
            value={accessCode}
            onChangeText={setAccessCode}
          />
        </View>

        {/* Link com ícone de interrogação em bolinha */}
        <TouchableOpacity
          style={styles.helpContainer}
          onPress={() =>
            showAlert(
              "Código de acesso",
              "O código é gerado quando o perfil do idoso é criado pela primeira vez. Peça ao criador do perfil para compartilhar o código com você.",
              "help-circle",
              "#1E5FD9"
            )
          }
        >
          <Ionicons name="help-circle-outline" size={18} color={AZUL} style={styles.helpIcon} />
          <Text style={styles.helpLink}>Onde encontro o meu código de acesso?</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.button} onPress={handleAccess}>
          <Text style={styles.buttonText}>Acessar perfil</Text>
        </TouchableOpacity>

        <Image
          source={require("../../assets/casa-dados.png")}
          style={styles.houseImage}
          resizeMode="cover"
        />
        {rootAlert}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
    backgroundColor: "#fff",
  },
  container: { flexGrow: 1, backgroundColor: "#fff", paddingHorizontal: 24, paddingBottom: 32 },
  backButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: "#EAF1FF",
    alignItems: "center", justifyContent: "center", marginTop: 48, marginBottom: 20,
  },
  iconWrapper: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: "#EAF1FF",
    alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 16,
  },
  title: { fontSize: 22, fontWeight: "bold", color: AZUL_ESCURO, textAlign: "center", marginBottom: 8 },
  subtitle: { fontSize: 14, color: "#5B6472", textAlign: "center", marginBottom: 24, lineHeight: 20 },
  infoBox: {
    flexDirection: "row", backgroundColor: "#EAF1FF", borderRadius: 12,
    padding: 14, marginBottom: 20, alignItems: "flex-start",
  },
  infoText: { flex: 1, marginLeft: 8, fontSize: 12, color: "#5B6472", lineHeight: 17 },
  label: { fontSize: 13, color: "#5B6472", marginBottom: 8 },
  inputGroup: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: CINZA_BORDA,
    borderRadius: 12, paddingHorizontal: 14, marginBottom: 12, height: 52,
  },
  icon: { marginRight: 8 },
  input: { flex: 1, fontSize: 15, color: "#1A1A1A" },
  
  /* Estilo do container do link de ajuda com ícone */
  helpContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  },
  helpIcon: {
    marginRight: 6,
  },
  helpLink: { color: AZUL, fontSize: 13 },

  button: {
    backgroundColor: AZUL, borderRadius: 12, height: 52,
    justifyContent: "center", alignItems: "center", marginBottom: 24,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  houseImage: { width: "100%", height: 140, borderRadius: 16 },
});