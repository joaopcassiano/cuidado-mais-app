import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  ScrollView,
  Keyboard,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { collection, query, where, getDocs } from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "Login">;

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const VERMELHO = "#D9455F";

export default function LoginScreen({ navigation }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Estados do Modal / Painel de Esqueci Minha Senha
  const [forgotVisible, setForgotVisible] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  // Estados dos Alertas de Feedback
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState("");
  const [alertMessage, setAlertMessage] = useState("");
  const [alertIcon, setAlertIcon] = useState<string>("alert-circle");
  const [alertColor, setAlertColor] = useState<string>(VERMELHO);

  function showAlert(title: string, message: string, icon = "alert-circle", color = VERMELHO) {
    Keyboard.dismiss();
    setAlertTitle(title);
    setAlertMessage(message);
    setAlertIcon(icon);
    setAlertColor(color);
    setAlertVisible(true);
  }

  // LOGIN CONVENCIONAL COM FIREBASE AUTH
  async function handleLogin() {
    Keyboard.dismiss();
    if (!email || !password) {
      showAlert("Atenção", "Preencha e-mail e senha para continuar.");
      return;
    }
    setLoading(true);
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);

      const q = query(
        collection(db, "patients"),
        where("caregiverIds", "array-contains", userCredential.user.uid)
      );
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        // Conta sem idoso vinculado: leva para criar um perfil ou entrar com código
        setLoading(false);
        navigation.reset({ index: 0, routes: [{ name: "SignUp" }] });
        return;
      }

      const patientIds = snapshot.docs.map((d) => d.id);
      navigation.reset({ index: 0, routes: [{ name: "Dashboard", params: { patientIds } }] });
    } catch (error: any) {
      showAlert("Erro ao entrar", traduzirErro(error.code));
    } finally {
      setLoading(false);
    }
  }

  // REDEFINIÇÃO DE SENHA NATIVA VIA FIREBASE SDK
  async function handleSendResetEmail() {
    Keyboard.dismiss();
    if (!forgotEmail) {
      showAlert("Atenção", "Por favor, digite o seu e-mail cadastrado.");
      return;
    }

    setForgotLoading(true);
    try {
      const targetEmail = forgotEmail.trim().toLowerCase();
      
      // Chamada nativa e oficial do Firebase Auth
      await sendPasswordResetEmail(auth, targetEmail);

      setForgotVisible(false);
      setForgotEmail("");

      showAlert(
        "E-mail Enviado!",
        `Enviamos um link de redefinição de senha para ${targetEmail}. Verifique sua caixa de entrada e a pasta de spam.`,
        "checkmark-circle",
        VERDE
      );
    } catch (error: any) {
      console.error("Erro no envio do Firebase:", error);
      showAlert("Erro ao enviar", traduzirErro(error.code));
    } finally {
      setForgotLoading(false);
    }
  }

  return (
    <View style={styles.mainWrapper}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoWrapper}>
          <Image
            source={require("../../assets/logo-cuidadomais.png")}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>

        <Text style={styles.title}>Faça login para continuar</Text>
        <Text style={styles.subtitle}>
          {"Acompanhe a saúde e o bem-estar \n do seu familiar idoso."}
        </Text>

        <View style={styles.inputGroup}>
          <Ionicons name="mail-outline" size={20} color="#8A93A6" style={styles.icon} />
          <TextInput
            style={styles.input}
            placeholder="Digite seu e-mail"
            placeholderTextColor="#8A93A6"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
        </View>

        <View style={styles.inputGroup}>
          <Ionicons name="lock-closed-outline" size={20} color="#8A93A6" style={styles.icon} />
          <TextInput
            style={styles.input}
            placeholder="Digite sua senha"
            placeholderTextColor="#8A93A6"
            secureTextEntry={!showPassword}
            value={password}
            onChangeText={setPassword}
          />
          <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
            <Ionicons
              name={showPassword ? "eye-off-outline" : "eye-outline"}
              size={20}
              color="#8A93A6"
            />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.forgotLink}
          onPress={() => {
            setForgotEmail(email);
            setForgotVisible(true);
          }}
        >
          <Text style={styles.forgotText}>Esqueci minha senha</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Entrar</Text>
          )}
        </TouchableOpacity>

        <View style={styles.illustrationWrapper}>
          <Image
            source={require("../../assets/ilustracao-familia.png")}
            style={styles.illustration}
            resizeMode="contain"
          />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Ainda não possui conta? </Text>
          <TouchableOpacity onPress={() => navigation.navigate("SignUp")}>
            <Text style={styles.footerLink}>Criar conta</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* PAINEL SOBREPOSTO DE ESQUECI MINHA SENHA (NATIVO FIREBASE) */}
      {forgotVisible && (
        <View style={styles.overlayContainer}>
          <View style={styles.customCardContent}>
            <View style={styles.alertIconContainer}>
              <Ionicons name="key-outline" size={44} color={AZUL} />
            </View>
            <Text style={styles.customCardTitle}>Recuperar Senha</Text>
            <Text style={styles.customCardDescription}>
              Digite seu e-mail cadastrado. Enviaremos um link direto e seguro do Firebase para você redefinir sua senha.
            </Text>

            <View style={[styles.inputGroup, { width: "100%" }]}>
              <Ionicons name="mail-outline" size={20} color="#8A93A6" style={styles.icon} />
              <TextInput
                style={styles.input}
                placeholder="Seu e-mail cadastrado"
                placeholderTextColor="#8A93A6"
                autoCapitalize="none"
                keyboardType="email-address"
                value={forgotEmail}
                onChangeText={setForgotEmail}
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryButton, { marginTop: 12 }]}
              onPress={handleSendResetEmail}
              disabled={forgotLoading}
            >
              {forgotLoading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Enviar E-mail</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setForgotVisible(false);
                setForgotEmail("");
              }}
              disabled={forgotLoading}
            >
              <Text style={styles.cancelButtonText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* PAINEL SOBREPOSTO DE ALERTA E SUCESSO */}
      {alertVisible && (
        <View style={styles.overlayContainer}>
          <View style={styles.customCardContent}>
            <View style={styles.alertIconContainer}>
              <Ionicons name={alertIcon as any} size={48} color={alertColor} />
            </View>
            <Text style={styles.customCardTitle}>{alertTitle}</Text>
            <Text style={styles.customCardDescription}>{alertMessage}</Text>
            <TouchableOpacity
              style={[
                styles.primaryButton,
                { backgroundColor: alertColor === VERMELHO ? VERMELHO : AZUL },
              ]}
              onPress={() => setAlertVisible(false)}
            >
              <Text style={styles.primaryButtonText}>Entendi</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

function traduzirErro(code: string) {
  switch (code) {
    case "auth/invalid-email":
      return "O e-mail digitado é inválido. Verifique se digitou corretamente.";
    case "auth/user-not-found":
      return "Não encontramos nenhuma conta cadastrada com este e-mail.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
      return "E-mail ou senha incorretos. Verifique suas credenciais e tente novamente.";
    case "auth/too-many-requests":
      return "Muitas tentativas incorretas. Aguarde alguns instantes e tente novamente.";
    default:
      return "Não foi possível realizar a operação. Verifique sua conexão e tente novamente.";
  }
}

const styles = StyleSheet.create({
  mainWrapper: { flex: 1, backgroundColor: "#fff" },
  container: {
    flexGrow: 1,
    backgroundColor: "#fff",
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 24,
  },
  logoWrapper: { alignItems: "center", marginBottom: 24 },
  logo: { width: 160, height: 120 },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: AZUL_ESCURO,
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: CINZA,
    textAlign: "center",
    marginBottom: 28,
    lineHeight: 20,
  },
  inputGroup: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: CINZA_BORDA,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
    height: 52,
    backgroundColor: "#FFF",
  },
  icon: { marginRight: 8 },
  input: { flex: 1, fontSize: 15, color: "#1A1A1A" },
  forgotLink: { alignSelf: "flex-end", marginBottom: 20 },
  forgotText: { color: AZUL, fontSize: 13, fontWeight: "500" },
  button: {
    backgroundColor: AZUL,
    borderRadius: 12,
    height: 52,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  // A ilustração preenche o cartão inteiro (sem faixas sobrando em cima e embaixo)
  illustrationWrapper: {
    width: "100%",
    aspectRatio: 430 / 176, // mesma proporção da imagem
    backgroundColor: "#EAF1FF",
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 16,
  },
  illustration: { width: "100%", height: "100%" },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 8 },
  footerText: { color: CINZA, fontSize: 14 },
  footerLink: { color: AZUL, fontSize: 14, fontWeight: "600" },

  overlayContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    zIndex: 999,
  },
  customCardContent: {
    width: "100%",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  alertIconContainer: { marginBottom: 12 },
  customCardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 8,
    textAlign: "center",
  },
  customCardDescription: {
    fontSize: 14,
    color: CINZA,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  primaryButton: {
    backgroundColor: AZUL,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 25,
    width: "100%",
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#FFF",
    fontSize: 15,
    fontWeight: "600",
  },
  cancelButton: {
    marginTop: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  cancelButtonText: {
    color: CINZA,
    fontSize: 14,
    fontWeight: "500",
  },
});