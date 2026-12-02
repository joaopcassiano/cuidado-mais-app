import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import Modal from "../components/FramedModal";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { doc, getDoc, updateDoc, arrayRemove } from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import { logError, errorSuffix } from "../utils/errors";
import { usePatient } from "../context/PatientContext";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const CINZA = "#5B6472";
const VERMELHO = "#D9455F";

interface CaregiverInfo {
  id: string;
  name: string;
  vinculo: string;
}

export default function CuidadoresFamiliaresScreen() {
  const navigation = useNavigation<any>();
  const { patientId } = usePatient();
  const [caregivers, setCaregivers] = useState<CaregiverInfo[]>([]);
  const [adminId, setAdminId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Estados dos Modais
  const [infoModalVisible, setInfoModalVisible] = useState(false);
  const [removeModalVisible, setRemoveModalVisible] = useState(false);

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(infoModalVisible || removeModalVisible);
  const [selectedCaregiver, setSelectedCaregiver] = useState<CaregiverInfo | null>(null);

  const currentUid = auth.currentUser?.uid;
  const isCurrentUserAdmin = currentUid === adminId;

  async function loadCaregivers() {
    try {
      const patientSnap = await getDoc(doc(db, "patients", patientId));
      if (!patientSnap.exists()) return;

      const caregiverIds: string[] = patientSnap.data().caregiverIds ?? [];
      setAdminId(caregiverIds[0] ?? null);

      const caregiverDocs = await Promise.all(
        caregiverIds.map((id) => getDoc(doc(db, "caregivers", id)))
      );
      const list = caregiverDocs
        .filter((d) => d.exists())
        .map((d) => ({
          id: d.id,
          name: (d.data() as any).name,
          vinculo: (d.data() as any).vinculo,
        }));
      setCaregivers(list);
    } finally {
      setLoading(false);
    }
  }

  // Recarrega sempre que a tela ganha foco (os dados podem ter mudado em outra tela ou outro aparelho)
  useFocusEffect(
    useCallback(() => {
      loadCaregivers().catch((e) => logError("Carregar dados (CuidadoresFamiliaresScreen)", e));
    }, [patientId])
  );

  function handleOpenRemoveModal(item: CaregiverInfo) {
    setSelectedCaregiver(item);
    setRemoveModalVisible(true);
  }

  async function confirmRemoveCaregiver() {
    if (!selectedCaregiver) return;

    const caregiverId = selectedCaregiver.id;
    setRemoveModalVisible(false);
    setRemovingId(caregiverId);

    try {
      await updateDoc(doc(db, "patients", patientId), {
        caregiverIds: arrayRemove(caregiverId),
      });
      await loadCaregivers();
    } catch (e) {
      logError("Remover cuidador", e);
      showAlert("Erro", "Não foi possível remover o cuidador. Tente novamente." + errorSuffix(e));
    } finally {
      setRemovingId(null);
      setSelectedCaregiver(null);
    }
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scrollWrapper}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      {/* Cabeçalho */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={AZUL} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={styles.title}>Cuidadores e familiares</Text>
          <Text style={styles.subtitle}>Gerencie quem tem acesso</Text>
        </View>
        <TouchableOpacity onPress={() => setInfoModalVisible(true)}>
          <Ionicons name="information-circle-outline" size={24} color={AZUL} />
        </TouchableOpacity>
      </View>

      <View style={styles.noticeBox}>
        <Ionicons name="people-outline" size={20} color={"#7B4FE0"} />
        <Text style={styles.noticeText}>
          Essas pessoas podem visualizar informações e te ajudar no cuidado diário.
        </Text>
      </View>

      <Text style={styles.sectionLabel}>Cuidadores e familiares</Text>

      <View style={styles.listCard}>
        {caregivers.map((item, index) => {
          const isAdmin = item.id === adminId;
          const canRemove = isCurrentUserAdmin && !isAdmin;

          return (
            <TouchableOpacity
              key={item.id}
              style={[styles.row, index < caregivers.length - 1 && styles.rowBorder]}
              disabled={!canRemove}
              onPress={() => canRemove && handleOpenRemoveModal(item)}
            >
              <View style={styles.avatarCircle}>
                <Ionicons name="person" size={18} color={AZUL} />
              </View>
              <View style={styles.rowTextWrapper}>
                <Text style={styles.rowName}>{item.name}</Text>
                <Text style={styles.rowVinculo}>{item.vinculo}</Text>
              </View>

              <View style={[styles.badge, isAdmin ? styles.badgeAdmin : styles.badgeMember]}>
                <Text style={[styles.badgeText, isAdmin ? styles.badgeTextAdmin : styles.badgeTextMember]}>
                  {isAdmin ? "Administrador" : "Acesso completo"}
                </Text>
              </View>

              {canRemove &&
                (removingId === item.id ? (
                  <ActivityIndicator size="small" color={CINZA} style={{ marginLeft: 8 }} />
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={CINZA} style={{ marginLeft: 8 }} />
                ))}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Pop-up de Informação */}
      <Modal
        visible={infoModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setInfoModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customModalContent}>
            <View style={styles.infoIconContainer}>
              <Ionicons name="information-circle" size={48} color={AZUL} />
            </View>
            <Text style={styles.customModalTitle}>Cuidadores e familiares</Text>
            <Text style={styles.customModalDescription}>
              Essas são as pessoas com acesso ao perfil deste idoso. Quem criou o perfil é o Administrador e pode remover o acesso de outras pessoas quando necessário.
            </Text>
            <TouchableOpacity
              style={styles.primaryModalButton}
              onPress={() => setInfoModalVisible(false)}
            >
              <Text style={styles.primaryModalButtonText}>Entendi</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Pop-up de Confirmação de Remoção de Acesso */}
      <Modal
        visible={removeModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setRemoveModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customModalContent}>
            <View style={styles.dangerIconContainer}>
              <Ionicons name="alert-circle" size={48} color={VERMELHO} />
            </View>
            <Text style={styles.customModalTitle}>Remover acesso</Text>
            <Text style={styles.customModalDescription}>
              Tem certeza que deseja remover o acesso de{" "}
              <Text style={{ fontWeight: "700", color: "#1A1A1A" }}>{selectedCaregiver?.name}</Text>?
              Essa pessoa deixará de ver as rotinas e atualizações.
            </Text>
            
            <View style={styles.actionButtonsRow}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setRemoveModalVisible(false)}
              >
                <Text style={styles.cancelModalButtonText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.dangerModalButton}
                onPress={confirmRemoveCaregiver}
              >
                <Text style={styles.dangerModalButtonText}>Remover</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {modalAlert}
      </Modal>
      {rootAlert}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollWrapper: { flex: 1, backgroundColor: "#fff" },
  container: {
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 100,
    flexGrow: 1,
  },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },

  header: { flexDirection: "row", alignItems: "center", marginBottom: 24 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTextWrapper: { flex: 1, alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO },
  subtitle: { fontSize: 13, color: CINZA, marginTop: 2 },

  noticeBox: {
    flexDirection: "row",
    backgroundColor: "#F2EEFB",
    borderRadius: 14,
    padding: 14,
    marginBottom: 24,
    alignItems: "flex-start",
    gap: 10,
  },
  noticeText: { flex: 1, fontSize: 12, color: CINZA, lineHeight: 17 },

  sectionLabel: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 12 },
  listCard: { backgroundColor: "#fff" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F7F9FC",
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    gap: 10,
  },
  rowBorder: {},
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTextWrapper: { flex: 1 },
  rowName: { fontSize: 14, fontWeight: "600", color: "#1A1A1A" },
  rowVinculo: { fontSize: 12, color: CINZA, marginTop: 2 },

  badge: { borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10 },
  badgeAdmin: { backgroundColor: "#E3F6E9" },
  badgeMember: { backgroundColor: "#EAF1FF" },
  badgeText: { fontSize: 11, fontWeight: "700" },
  badgeTextAdmin: { color: VERDE },
  badgeTextMember: { color: AZUL },

  /* Estilos Gerais dos Modais Estilizados */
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
  infoIconContainer: {
    marginBottom: 12,
  },
  dangerIconContainer: {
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

  /* Botoes duplos para acao de remocao */
  actionButtonsRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  cancelModalButton: {
    flex: 1,
    backgroundColor: "#F7F9FC",
    paddingVertical: 12,
    borderRadius: 25,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cancelModalButtonText: {
    color: CINZA,
    fontSize: 15,
    fontWeight: "600",
  },
  dangerModalButton: {
    flex: 1,
    backgroundColor: VERMELHO,
    paddingVertical: 12,
    borderRadius: 25,
    alignItems: "center",
  },
  dangerModalButtonText: {
    color: "#FFF",
    fontSize: 15,
    fontWeight: "600",
  },
});