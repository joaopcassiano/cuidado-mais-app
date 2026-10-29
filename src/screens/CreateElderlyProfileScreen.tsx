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
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { Dropdown } from "react-native-element-dropdown";

type Props = NativeStackScreenProps<
  RootStackParamList,
  "CreateElderlyProfile"
>;

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#8A93A6";
const VERMELHO = "#D9455F";

export default function CreateElderlyProfileScreen({
  navigation,
}: Props) {
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState("");
  const [phone, setPhone] = useState("+55 ");
  const [notes, setNotes] = useState("");
  const [avatarId, setAvatarId] = useState("");

  // Estados do Modal de Alerta Customizado Padronizado
  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const [alertModalTitle, setAlertModalTitle] = useState("");
  const [alertModalMessage, setAlertModalMessage] = useState("");
  const [alertModalIcon, setAlertModalIcon] = useState<string>("alert-circle");
  const [alertModalColor, setAlertModalColor] = useState<string>(VERMELHO);

  function showAlert(title: string, message: string, icon = "alert-circle", color = VERMELHO) {
    setAlertModalTitle(title);
    setAlertModalMessage(message);
    setAlertModalIcon(icon);
    setAlertModalColor(color);
    setAlertModalVisible(true);
  }

  const genderOptions = [
    { label: "Masculino", value: "Masculino" },
    { label: "Feminino", value: "Feminino" },
    { label: "Outro", value: "Outro" },
  ];

  const AVATARS = [
    { id: "avatar-1", source: require("../../assets/avatar-1.png") },
    { id: "avatar-2", source: require("../../assets/avatar-2.png") },
  ];

  const handleNameChange = (text: string) => {
    const formatted = text
      .toLowerCase()
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

    setName(formatted);
  };

  const formatDate = (text: string) => {
    const cleaned = text.replace(/\D/g, "").slice(0, 8);

    let formatted = cleaned;

    if (cleaned.length > 2) {
      formatted = `${cleaned.slice(0, 2)}/${cleaned.slice(2)}`;
    }

    if (cleaned.length > 4) {
      formatted = `${cleaned.slice(0, 2)}/${cleaned.slice(
        2,
        4
      )}/${cleaned.slice(4, 8)}`;
    }

    setBirthDate(formatted);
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

  function handleContinue() {
    if (!name || !birthDate || !gender || !avatarId) {
      showAlert(
        "Atenção",
        "Preencha nome, data de nascimento, gênero e escolha um avatar."
      );
      return;
    }

    if (birthDate.length < 10) {
      showAlert(
        "Data inválida",
        "Por favor, digite a data de nascimento completa no formato DD/MM/AAAA."
      );
      return;
    }

    const rawPhoneDigits = phone.replace(/\D/g, "");
    if (phone.trim() !== "" && rawPhoneDigits.length > 0 && rawPhoneDigits.length < 12) {
      showAlert(
        "Telefone incompleto",
        "Por favor, insira o telefone completo com DDD e os 9 dígitos."
      );
      return;
    }

    navigation.navigate("CaregiverSignup", {
      mode: "create",
      elderlyData: {
        name,
        birthDate,
        gender,
        phone,
        notes,
        avatarId,
      },
    });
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
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons
            name="arrow-back"
            size={22}
            color={AZUL_ESCURO}
          />
        </TouchableOpacity>

        <View style={styles.iconWrapper}>
          <Ionicons
            name="person-add-outline"
            size={32}
            color={AZUL}
          />
        </View>

        <Text style={styles.title}>Criar perfil de idoso</Text>

        <Text style={styles.subtitle}>
          {"Vamos começar!\nPreencha as informações do idoso que você irá acompanhar."}
        </Text>

        <Text style={styles.sectionLabel}>🖼️ Escolha um avatar</Text>
        <View style={styles.avatarRow}>
          {AVATARS.map((avatar) => (
            <TouchableOpacity
              key={avatar.id}
              onPress={() => setAvatarId(avatar.id)}
              style={[
                styles.avatarWrapper,
                avatarId === avatar.id && styles.avatarWrapperSelected,
              ]}
            >
              <Image source={avatar.source} style={styles.avatarImage} resizeMode="cover" />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionLabel}>
          📋 Informações pessoais
        </Text>

        {/* Nome do Idoso */}
        <View style={styles.inputContainer}>
          <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="Nome completo do idoso"
            placeholderTextColor={CINZA_PLACEHOLDER}
            autoCapitalize="words"
            value={name}
            onChangeText={handleNameChange}
          />
        </View>

        {/* Data de Nascimento */}
        <View style={styles.inputContainer}>
          <Ionicons name="calendar-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="DD/MM/AAAA"
            placeholderTextColor={CINZA_PLACEHOLDER}
            keyboardType="numeric"
            value={birthDate}
            onChangeText={formatDate}
            maxLength={10}
          />
        </View>

        {/* Gênero Dropdown */}
        <View style={styles.inputContainer}>
          <Ionicons name="transgender-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <Dropdown
            style={styles.dropdown}
            placeholderStyle={styles.dropdownPlaceholder}
            selectedTextStyle={styles.dropdownText}
            iconStyle={{ tintColor: CINZA_PLACEHOLDER }}
            data={genderOptions}
            labelField="label"
            valueField="value"
            placeholder="Selecione o gênero"
            value={gender}
            onChange={(item) => setGender(item.value)}
          />
        </View>

        {/* Telefone */}
        <View style={styles.inputContainer}>
          <Ionicons name="call-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
          <TextInput
            style={styles.input}
            placeholder="+55 (XX) 9XXXX-XXXX (opcional)"
            placeholderTextColor={CINZA_PLACEHOLDER}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={formatPhone}
            maxLength={19}
          />
        </View>

        <Text style={styles.sectionLabel}>
          💬 Sobre o idoso
        </Text>

        {/* Observações / Notas */}
        <View style={[styles.inputContainer, styles.textAreaContainer]}>
          <Ionicons name="document-text-outline" size={20} color={CINZA_PLACEHOLDER} style={[styles.inputIcon, { marginTop: 2 }]} />
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Informações importantes sobre o idoso (condições, alergias, medicamentos etc.)"
            placeholderTextColor={CINZA_PLACEHOLDER}
            multiline
            numberOfLines={4}
            value={notes}
            onChangeText={setNotes}
          />
        </View>

        <View style={styles.noticeBox}>
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={AZUL_ESCURO}
          />
          <Text style={styles.noticeText}>
            Seus dados estão protegidos e serão utilizados apenas para
            cuidar de quem você ama.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.button}
          onPress={handleContinue}
        >
          <Text style={styles.buttonText}>Continuar</Text>
        </TouchableOpacity>

        {/* Modal de Alerta Customizado Padronizado */}
        <Modal
          visible={alertModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setAlertModalVisible(false)}
        >
          <View style={styles.modalOverlayCenter}>
            <View style={styles.customModalContent}>
              <View style={styles.alertIconContainer}>
                <Ionicons name={alertModalIcon as any} size={48} color={alertModalColor} />
              </View>
              <Text style={styles.customModalTitle}>{alertModalTitle}</Text>
              <Text style={styles.customModalDescription}>{alertModalMessage}</Text>
              <TouchableOpacity
                style={[
                  styles.primaryModalButton,
                  { backgroundColor: alertModalColor === VERMELHO ? VERMELHO : AZUL },
                ]}
                onPress={() => setAlertModalVisible(false)}
              >
                <Text style={styles.primaryModalButtonText}>Entendi</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
    backgroundColor: "#fff",
  },

  container: {
    flexGrow: 1,
    backgroundColor: "#fff",
    paddingHorizontal: 24,
    paddingBottom: 40,
  },

  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 48,
    marginBottom: 20,
  },

  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 16,
  },

  title: {
    fontSize: 22,
    fontWeight: "bold",
    color: AZUL_ESCURO,
    textAlign: "center",
    marginBottom: 8,
  },

  subtitle: {
    fontSize: 14,
    color: CINZA,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },

  sectionLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 12,
    marginTop: 8,
  },

  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: CINZA_BORDA,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
    height: 50,
  },
  textAreaContainer: {
    height: "auto",
    minHeight: 100,
    alignItems: "flex-start",
    paddingVertical: 12,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#000000",
    height: "100%",
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: "top",
  },

  noticeBox: {
    flexDirection: "row",
    backgroundColor: "#EAF1FF",
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
    marginBottom: 24,
    alignItems: "flex-start",
  },

  noticeText: {
    flex: 1,
    marginLeft: 8,
    fontSize: 12,
    color: CINZA,
    lineHeight: 17,
  },

  button: {
    backgroundColor: AZUL,
    borderRadius: 12,
    height: 52,
    justifyContent: "center",
    alignItems: "center",
  },

  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },

  dropdown: {
    flex: 1,
    height: "100%",
  },

  dropdownPlaceholder: {
    color: CINZA_PLACEHOLDER,
    fontSize: 15,
  },

  dropdownText: {
    color: "#000000",
    fontSize: 15,
  },

  avatarRow: { flexDirection: "row", justifyContent: "center", gap: 20, marginBottom: 20 },
  avatarWrapper: {
    width: 80,
    height: 80,
    borderRadius: 40,
    padding: 3,
    borderWidth: 2,
    borderColor: "transparent",
  },
  avatarWrapperSelected: { borderColor: AZUL },
  avatarImage: { width: "100%", height: "100%", borderRadius: 40 },

  /* Estilos do Modal de Alerta Padronizado */
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  customModalContent: {
    width: "100%",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  alertIconContainer: {
    marginBottom: 12,
  },
  customModalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 8,
    textAlign: "center",
  },
  customModalDescription: {
    fontSize: 14,
    color: CINZA,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  primaryModalButton: {
    backgroundColor: AZUL,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 25,
    width: "100%",
    alignItems: "center",
  },
  primaryModalButtonText: {
    color: "#FFF",
    fontSize: 15,
    fontWeight: "600",
  },
});