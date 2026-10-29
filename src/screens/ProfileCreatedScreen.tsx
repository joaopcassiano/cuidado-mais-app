import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  ScrollView,
  Share,
  Linking,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { calculateAge } from "../utils/calculateAge";

type Props = NativeStackScreenProps<RootStackParamList, "ProfileCreated">;

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const VERMELHO = "#D9455F";

const AVATARS: Record<string, any> = {
  "avatar-1": require("../../assets/avatar-1.png"),
  "avatar-2": require("../../assets/avatar-2.png"),
};

export default function ProfileCreatedScreen({ navigation, route }: Props) {
  const { elderlyName, accessCode, avatarId, birthDate, patientId, wasJoin } = route.params;

  const age = birthDate ? calculateAge(birthDate) : null;

  // Estados do Modal de Alerta Padronizado
  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const [alertModalTitle, setAlertModalTitle] = useState("");
  const [alertModalMessage, setAlertModalMessage] = useState("");
  const [alertModalIcon, setAlertModalIcon] = useState<string>("checkmark-circle");
  const [alertModalColor, setAlertModalColor] = useState<string>(VERDE);

  function showAlert(title: string, message: string, icon = "checkmark-circle", color = VERDE) {
    setAlertModalTitle(title);
    setAlertModalMessage(message);
    setAlertModalIcon(icon);
    setAlertModalColor(color);
    setAlertModalVisible(true);
  }

  async function handleCopyCode() {
    await Clipboard.setStringAsync(accessCode);
    showAlert("Código copiado!", "O código de acesso foi copiado para a área de transferência.", "copy-outline", AZUL);
  }

  async function handleShareWhatsApp() {
    const message = `Você foi convidado a acompanhar ${elderlyName} no Cuidado+. Use o código de acesso: ${accessCode}`;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;

    try {
      await Linking.openURL(url);
    } catch {
      showAlert("Atenção", "Não foi possível abrir o WhatsApp neste dispositivo.", "alert-circle", VERMELHO);
    }
  }

  async function handleShareMore() {
    await Share.share({
      message: `Você foi convidado a acompanhar ${elderlyName} no Cuidado+. Use o código de acesso: ${accessCode}`,
    });
  }

  function handleGoToDashboard() {
    navigation.reset({ index: 0, routes: [{ name: "Dashboard", params: { patientIds: [patientId] } }] });
  }

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.checkWrapper}>
        <Ionicons name="checkmark-circle" size={64} color={VERDE} />
      </View>

      <Text style={styles.title}>
        {wasJoin ? "Perfil vinculado com sucesso!" : "Perfil criado com sucesso!"}
      </Text>
      <Text style={styles.subtitle}>
        {wasJoin
          ? "O perfil do idoso foi encontrado e seu acesso está pronto."
          : "O perfil do idoso foi criado com sucesso e já está pronto."}
      </Text>

      <View style={styles.card}>
        <Image source={AVATARS[avatarId]} style={styles.avatar} resizeMode="cover" />
        <Text style={styles.elderlyName}>{elderlyName}</Text>

        {birthDate ? (
          <Text style={styles.elderlyDetails}>
            {age !== null ? `${age} anos - ` : ""}{birthDate}
          </Text>
        ) : null}

        <View style={styles.activeBadge}>
          <Ionicons name="shield-checkmark" size={14} color={VERDE} />
          <Text style={styles.activeBadgeText}>Perfil ativo e protegido</Text>
        </View>

        <View style={styles.divider} />

        <Text style={styles.codeLabel}>Código de acesso</Text>
        <View style={styles.codeBox}>
          <Text style={styles.codeText}>{accessCode}</Text>
          <TouchableOpacity onPress={handleCopyCode}>
            <Ionicons name="copy-outline" size={20} color={AZUL} />
          </TouchableOpacity>
        </View>

        <Text style={styles.shareLabel}>Compartilhar acesso</Text>
        <View style={styles.shareRow}>
          <TouchableOpacity style={styles.shareButton} onPress={handleShareWhatsApp}>
            <Ionicons name="logo-whatsapp" size={22} color="#25D366" />
            <Text style={styles.shareButtonText}>WhatsApp</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.shareButton} onPress={handleCopyCode}>
            <Ionicons name="copy-outline" size={22} color={AZUL} />
            <Text style={styles.shareButtonText}>Copiar código</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.shareButton} onPress={handleShareMore}>
            <Ionicons name="ellipsis-horizontal-circle-outline" size={22} color="#5B6472" />
            <Text style={styles.shareButtonText}>Mais opções</Text>
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity style={styles.button} onPress={handleGoToDashboard}>
        <Text style={styles.buttonText}>Ir para o dashboard</Text>
      </TouchableOpacity>

      {/* Modal de Alerta Padronizado */}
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
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: "#fff",
    paddingHorizontal: 24,
    paddingTop: 64,
    paddingBottom: 32,
    alignItems: "center",
  },
  checkWrapper: { marginBottom: 16 },
  title: { fontSize: 22, fontWeight: "bold", color: AZUL_ESCURO, textAlign: "center", marginBottom: 8 },
  subtitle: { fontSize: 14, color: CINZA, textAlign: "center", marginBottom: 28, lineHeight: 20 },
  card: {
    width: "100%",
    backgroundColor: "#F7F9FC",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    marginBottom: 28,
  },
  avatar: { width: 88, height: 88, borderRadius: 44, marginBottom: 12 },
  elderlyName: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 4 },
  elderlyDetails: { fontSize: 13, color: CINZA, marginBottom: 8 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: 6 },
  activeBadgeText: { fontSize: 12, color: VERDE, fontWeight: "600" },
  divider: { width: "100%", height: 1, backgroundColor: CINZA_BORDA, marginVertical: 20 },
  codeLabel: { fontSize: 13, color: CINZA, marginBottom: 8, alignSelf: "flex-start" },
  codeBox: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: CINZA_BORDA,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
    marginBottom: 20,
    backgroundColor: "#fff",
  },
  codeText: { fontSize: 20, fontWeight: "bold", color: AZUL, letterSpacing: 3 },
  shareLabel: { fontSize: 13, color: CINZA, marginBottom: 10, alignSelf: "flex-start" },
  shareRow: { flexDirection: "row", justifyContent: "space-between", width: "100%" },
  shareButton: { alignItems: "center", gap: 4 },
  shareButtonText: { fontSize: 11, color: CINZA },
  button: {
    backgroundColor: AZUL,
    borderRadius: 12,
    height: 52,
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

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