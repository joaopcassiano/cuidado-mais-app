import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import { createUserWithEmailAndPassword, deleteUser } from "firebase/auth";
import {
  collection,
  addDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  arrayUnion,
  serverTimestamp,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { Dropdown } from "react-native-element-dropdown";
import { generateAccessCode } from "../utils/generateAccessCode";
import { ensureAccessCode, findPatientIdByCode } from "../utils/accessCodes";

type Props = NativeStackScreenProps<RootStackParamList, "CaregiverSignup">;

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#C7C7CD";

export default function CaregiverSignupScreen({ navigation, route }: Props) {
  const params = route.params;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("+55 ");
  const [vinculo, setVinculo] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert } = useAppAlert(false);

  // Conta já logada sem idoso vinculado (cadastro interrompido ou cuidador removido):
  // usa essa conta em vez de criar outra. hasCaregiverDoc: null = ainda verificando.
  const loggedUser = auth.currentUser;
  const [hasCaregiverDoc, setHasCaregiverDoc] = useState<boolean | null>(loggedUser ? null : false);

  useEffect(() => {
    if (!loggedUser) return;
    getDoc(doc(db, "caregivers", loggedUser.uid))
      .then((snap) => setHasCaregiverDoc(snap.exists()))
      .catch(() => setHasCaregiverDoc(false));
  }, [loggedUser]);

  // Pede nome/telefone/vínculo só se o perfil do cuidador ainda não existe
  const needsCaregiverData = !loggedUser || hasCaregiverDoc === false;

  const vinculoOptions = [
    { label: "Cônjuge", value: "Cônjuge" },
    { label: "Filho(a)", value: "Filho(a)" },
    { label: "Neto(a)", value: "Neto(a)" },
    { label: "Profissional da saúde", value: "Profissional da saúde" },
    { label: "Outro", value: "Outro" },
  ];

  const handleNameChange = (text: string) => {
    const formatted = text
      .toLowerCase()
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
    setName(formatted);
  };

  const formatPhone = (text: string) => {
    if (!text) {
      setPhone("");
      return;
    }
    const hasPlus = text.startsWith("+");
    const cleaned = text.replace(/\D/g, "");

    if (cleaned.length <= 2) {
      setPhone(hasPlus ? `+${cleaned}` : cleaned);
      return;
    }

    if (cleaned.startsWith("55")) {
      const ddi = cleaned.slice(0, 2);
      const ddd = cleaned.slice(2, 4);
      const rest = cleaned.slice(4, 13);

      let formatted = `+${ddi}`;
      if (ddd) formatted += ` (${ddd}`;
      if (rest.length > 0) formatted += `) ${rest.slice(0, 5)}`;
      if (rest.length > 5) formatted += `-${rest.slice(5, 9)}`;

      setPhone(formatted);
      return;
    }

    setPhone(hasPlus ? `+${cleaned}` : cleaned);
  };

  async function handleFinish() {
    if (loggedUser && hasCaregiverDoc === null) return; // ainda verificando o perfil

    if (needsCaregiverData) {
      const missingAccount = !loggedUser && (!email || !password || !confirmPassword);
      if (!name || !phone || !vinculo || missingAccount) {
        showAlert("Atenção", "Preencha todos os campos.");
        return;
      }

      const rawPhoneDigits = phone.replace(/\D/g, "");
      if (rawPhoneDigits.length < 12) {
        showAlert(
          "Telefone inválido",
          "Por favor, insira o telefone completo com DDD e os 9 dígitos."
        );
        return;
      }
    }

    if (!loggedUser) {
      if (password.length < 6) {
        showAlert("Atenção", "A senha precisa ter pelo menos 6 caracteres.");
        return;
      }
      if (password !== confirmPassword) {
        showAlert("Atenção", "As senhas não coincidem.");
        return;
      }
    }

    setLoading(true);
    try {
      const user = loggedUser ?? (await createUserWithEmailAndPassword(auth, email.trim(), password)).user;
      const uid = user.uid;

      // No modo "join", o código só pode ser verificado agora que o usuário está logado
      let joinPatientId: string | null = null;
      if (params.mode === "join") {
        joinPatientId = await findPatientIdByCode(params.accessCode);
        if (!joinPatientId) {
          // Desfaz só a conta criada agora, para o e-mail poder ser usado de novo
          if (!loggedUser) await deleteUser(user);
          showAlert(
            "Código não encontrado",
            "Não encontramos nenhum idoso com esse código de acesso. Volte, confira o código e tente novamente."
          );
          return;
        }
      }

      if (needsCaregiverData) {
        await setDoc(doc(db, "caregivers", uid), {
          name,
          email: loggedUser?.email ?? email.trim(),
          phone,
          vinculo,
          createdAt: serverTimestamp(),
        });
      }

      if (params.mode === "create") {
        const accessCode = generateAccessCode();
        const patientRef = await addDoc(collection(db, "patients"), {
          ...params.elderlyData,
          accessCode,
          caregiverIds: [uid],
          createdAt: serverTimestamp(),
        });
        // Registra o código para outros cuidadores poderem entrar com ele
        await ensureAccessCode(patientRef.id, accessCode);

        navigation.reset({
          index: 0,
          routes: [{
            name: "ProfileCreated",
            params: {
              elderlyName: params.elderlyData.name,
              accessCode,
              avatarId: params.elderlyData.avatarId,
              birthDate: params.elderlyData.birthDate,
              patientId: patientRef.id,
            },
          }],
        });
      } else if (joinPatientId) {
        // Entra como cuidador primeiro; só então pode ler os dados do idoso
        await updateDoc(doc(db, "patients", joinPatientId), {
          caregiverIds: arrayUnion(uid),
        });
        const joinedSnap = await getDoc(doc(db, "patients", joinPatientId));
        const joined: any = joinedSnap.data() ?? {};

        navigation.reset({
          index: 0,
          routes: [{
            name: "ProfileCreated",
            params: {
              elderlyName: joined.name ?? "",
              accessCode: joined.accessCode ?? params.accessCode,
              avatarId: joined.avatarId ?? "avatar-1",
              birthDate: joined.birthDate ?? "",
              patientId: joinPatientId,
              wasJoin: true,
            },
          }],
        });
      }
    } catch (error: any) {
      console.log("ERRO COMPLETO:", error.code, error.message);
      showAlert(loggedUser ? "Erro ao vincular" : "Erro ao criar conta", traduzirErro(error.code));
    } finally {
      setLoading(false);
    }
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
          <Ionicons name="chevron-back" size={22} color={AZUL_ESCURO} />
        </TouchableOpacity>

        <View style={styles.iconWrapper}>
          <Ionicons name="people-outline" size={32} color={AZUL} />
        </View>

        <Text style={styles.title}>Cadastro</Text>
        <Text style={styles.subtitle}>
          {loggedUser
            ? `Você está conectado como ${loggedUser.email ?? "sua conta"}.\n${
                needsCaregiverData
                  ? "Complete seus dados de cuidador para continuar."
                  : "Toque em continuar para vincular o idoso à sua conta."
              }`
            : "Quase lá! Agora precisamos dos seus dados,\nde quem vai acompanhar o idoso."}
        </Text>

        {loggedUser && hasCaregiverDoc === null && <ActivityIndicator color={AZUL} style={{ marginBottom: 16 }} />}

        {needsCaregiverData && (
        <>
        <Text style={styles.sectionLabel}>👤 Dados do cuidador</Text>

        <View style={styles.inputContainer}>
          <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="Nome completo do cuidador"
            placeholderTextColor={CINZA_PLACEHOLDER}
            autoCapitalize="words"
            value={name}
            onChangeText={handleNameChange}
          />
        </View>

        {!loggedUser && (
        <View style={styles.inputContainer}>
          <Ionicons name="mail-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="E-mail"
            placeholderTextColor={CINZA_PLACEHOLDER}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
        </View>
        )}

        <View style={styles.inputContainer}>
          <Ionicons name="call-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="+55 (XX) 9XXXX-XXXX"
            placeholderTextColor={CINZA_PLACEHOLDER}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={formatPhone}
            maxLength={19}
          />
        </View>

        <View style={styles.inputContainer}>
          <Ionicons name="heart-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <Dropdown
            style={styles.dropdown}
            placeholderStyle={styles.dropdownPlaceholder}
            selectedTextStyle={styles.dropdownText}
            iconStyle={{ tintColor: CINZA_PLACEHOLDER }}
            data={vinculoOptions}
            labelField="label"
            valueField="value"
            placeholder="Selecione o vínculo / parentesco"
            value={vinculo}
            onChange={(item) => setVinculo(item.value)}
          />
        </View>
        </>
        )}

        {!loggedUser && (
        <>
        <View style={styles.inputContainer}>
          <Ionicons name="lock-closed-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="Criar senha"
            placeholderTextColor={CINZA_PLACEHOLDER}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </View>

        <View style={styles.inputContainer}>
          <Ionicons name="lock-closed-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="Confirmar senha"
            placeholderTextColor={CINZA_PLACEHOLDER}
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
        </View>
        </>
        )}

        <View style={styles.noticeBox}>
          <Ionicons name="shield-checkmark-outline" size={18} color={AZUL_ESCURO} />
          <Text style={styles.noticeText}>
            Seus dados estão protegidos e serão utilizados apenas para cuidar de quem você ama.
          </Text>
        </View>

        <TouchableOpacity style={styles.button} onPress={handleFinish} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{loggedUser ? "Continuar" : "Finalizar cadastro"}</Text>
          )}
        </TouchableOpacity>
        {rootAlert}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function traduzirErro(code: string) {
  switch (code) {
    case "auth/email-already-in-use":
      return "Esse e-mail já está cadastrado.";
    case "auth/invalid-email":
      return "E-mail inválido.";
    case "auth/weak-password":
      return "Senha muito fraca.";
    default:
      return "Não foi possível criar a conta. Tente novamente.";
  }
}

const styles = StyleSheet.create({
  flexOne: { flex: 1, backgroundColor: "#fff" },
  container: { flexGrow: 1, backgroundColor: "#fff", paddingHorizontal: 24, paddingBottom: 40 },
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
  sectionLabel: { fontSize: 14, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 12, marginTop: 8 },
  inputContainer: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: CINZA_BORDA,
    borderRadius: 12, paddingHorizontal: 14, marginBottom: 14, height: 50,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, color: "#000000", height: "100%" },
  dropdown: { flex: 1, height: "100%" },
  dropdownPlaceholder: { color: CINZA_PLACEHOLDER, fontSize: 15 },
  dropdownText: { color: "#000000", fontSize: 15 },
  noticeBox: {
    flexDirection: "row", backgroundColor: "#EAF1FF", borderRadius: 12,
    padding: 14, marginTop: 8, marginBottom: 24, alignItems: "flex-start",
  },
  noticeText: { flex: 1, marginLeft: 8, fontSize: 12, color: "#5B6472", lineHeight: 17 },
  button: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});