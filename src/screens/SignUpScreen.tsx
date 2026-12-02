import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { signOut } from "firebase/auth";
import { auth } from "../services/firebaseConfig";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "SignUp">;

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";

export default function SignUpScreen({ navigation }: Props) {
  // Logado mas sem idoso vinculado: as mesmas opções vinculam a conta atual
  const loggedUser = auth.currentUser;

  async function handleBack() {
    if (loggedUser) {
      // Voltar aqui significa sair dessa conta e voltar ao login
      await signOut(auth).catch(() => {});
      navigation.reset({ index: 0, routes: [{ name: "Login" }] });
      return;
    }
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.reset({ index: 0, routes: [{ name: "Login" }] });
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topBlock}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBack}
          activeOpacity={0.7}
        >
          <Ionicons name={loggedUser ? "log-out-outline" : "chevron-back"} size={22} color={AZUL} />
        </TouchableOpacity>

        <Text style={styles.title}>{loggedUser ? "Quase lá" : "Cadastro"}</Text>
        <Text style={styles.subtitle}>
          {loggedUser
            ? `Sua conta (${loggedUser.email ?? ""}) ainda não\nacompanha nenhum idoso. Escolha uma opção:`
            : "Para começar, escolha uma das\nopções abaixo:"}
        </Text>

        <TouchableOpacity
          style={styles.optionCard}
          onPress={() => navigation.navigate("CreateElderlyProfile")}
        >
          <Ionicons name="person-add-outline" size={28} color={VERDE} />
          <View style={styles.optionTextWrapper}>
            <Text style={styles.optionTitle}>Criar um perfil de idoso</Text>
            <Text style={styles.optionDescription}>
              Sou familiar ou cuidador e quero cadastrar um idoso para acompanhar.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={AZUL} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.optionCard}
          onPress={() => navigation.navigate("JoinExistingProfile")}
        >
          <Ionicons name="people-outline" size={28} color={AZUL} />
          <View style={styles.optionTextWrapper}>
            <Text style={styles.optionTitle}>Entrar em perfil existente</Text>
            <Text style={styles.optionDescription}>
              Já tenho um código de acesso para acompanhar um idoso.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={AZUL} />
        </TouchableOpacity>
      </View>

      <View style={styles.bottomBlock}>
        <Image
          source={require("../../assets/casa-dados.png")}
          style={styles.houseImage}
          resizeMode="contain"
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 24,
    paddingBottom: 0,
    paddingTop: 20,
    minHeight: "100%",
  },
  topBlock: { alignItems: "center" },
  backButton: {
    alignSelf: "flex-start",
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 48,
    marginBottom: 140,
  },
  title: {
    fontSize: 26,
    fontWeight: "bold",
    color: AZUL_ESCURO,
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: "#5B6472",
    textAlign: "center",
    marginBottom: 32,
    lineHeight: 20,
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EAF1FF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    width: "100%",
  },
  optionTextWrapper: { flex: 1, marginLeft: 14, marginRight: 8 },
  optionTitle: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 4 },
  optionDescription: { fontSize: 13, color: "#5B6472", lineHeight: 18 },
  bottomBlock: { alignItems: "center", marginTop: 40 },
  houseImage: { width: "100%", height: 160, marginBottom: 16, borderRadius: 46 },
  footerWrapper: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 4,
  },
  footerText: {
    flex: 1,
    marginLeft: 10,
    fontSize: 12,
    color: "#5B6472",
    lineHeight: 17,
  },
});