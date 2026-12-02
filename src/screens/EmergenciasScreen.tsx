import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Pressable,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import Modal from "../components/FramedModal";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { Dropdown } from "react-native-element-dropdown";
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  doc,
  getDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../services/firebaseConfig";
import { logError, errorSuffix } from "../utils/errors";
import { usePatient } from "../context/PatientContext";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#8A93A6";
const VERMELHO = "#D9455F";

const AVATARS: Record<string, any> = {
  "avatar-1": require("../../assets/avatar-1.png"),
  "avatar-2": require("../../assets/avatar-2.png"),
};

const parentescoOptions = [
  { label: "Cônjuge", value: "Cônjuge" },
  { label: "Filho(a)", value: "Filho(a)" },
  { label: "Neto(a)", value: "Neto(a)" },
  { label: "Cuidador(a)", value: "Cuidador(a)" },
  { label: "Profissional da saúde", value: "Profissional da saúde" },
  { label: "Outro", value: "Outro" },
];

function formatPhone(text: string): string {
  if (!text) return "";

  const hasPlus = text.startsWith("+");
  const cleaned = text.replace(/\D/g, "");

  if (cleaned.length <= 2) {
    return hasPlus ? `+${cleaned}` : cleaned;
  }

  if (cleaned.startsWith("55")) {
    const ddi = cleaned.slice(0, 2);
    const ddd = cleaned.slice(2, 4);
    const rest = cleaned.slice(4, 13);

    let formatted = `+${ddi}`;
    if (ddd) formatted += ` (${ddd}`;
    if (rest.length > 0) formatted += `) ${rest.slice(0, 5)}`;
    if (rest.length > 5) formatted += `-${rest.slice(5, 9)}`;

    return formatted;
  }

  return hasPlus ? `+${cleaned}` : cleaned;
}

function calculateAgeFromFormattedDate(dateString: string): number | null {
  if (!dateString) return null;

  let day: number, month: number, year: number;

  if (dateString.includes("/")) {
    const parts = dateString.split("/");
    if (parts.length !== 3) return null;
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    year = parseInt(parts[2], 10);
  } else if (dateString.includes("-")) {
    const parts = dateString.split("-");
    if (parts.length !== 3) return null;
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    day = parseInt(parts[2], 10);
  } else {
    return null;
  }

  const birthDate = new Date(year, month, day);
  if (isNaN(birthDate.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();

  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age >= 0 ? age : null;
}

function formatDisplayDate(dateString: string): string {
  if (!dateString) return "";
  if (dateString.includes("/")) return dateString;
  if (dateString.includes("-")) {
    const [year, month, day] = dateString.split("-");
    if (year && month && day) return `${day}/${month}/${year}`;
  }
  return dateString;
}

interface PatientData {
  name: string;
  birthDate: string;
  avatarId: string;
  caregiverIds: string[];
}

interface EmergencyContact {
  id: string;
  name: string;
  parentesco: string;
  phone: string;
  email?: string;
}

export default function EmergenciasScreen() {
  const navigation = useNavigation<any>();
  const { patientId } = usePatient();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [loading, setLoading] = useState(true);

  const [addModalVisible, setAddModalVisible] = useState(false);
  const [infoModalVisible, setInfoModalVisible] = useState(false);
  const [removeModalVisible, setRemoveModalVisible] = useState(false);

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(addModalVisible || infoModalVisible || removeModalVisible);
  const [selectedContact, setSelectedContact] = useState<EmergencyContact | null>(null);

  const [name, setName] = useState("");
  const [parentesco, setParentesco] = useState("");
  const [phone, setPhone] = useState("+55 ");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function loadData() {
    try {
      const patientSnap = await getDoc(doc(db, "patients", patientId));
      if (patientSnap.exists()) {
        setPatient(patientSnap.data() as PatientData);
      }

      const q = query(collection(db, "emergencyContacts"), where("patientId", "==", patientId));
      const snapshot = await getDocs(q);
      const list = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      setContacts(list);
    } finally {
      setLoading(false);
    }
  }

  // Recarrega sempre que a tela ganha foco (os dados podem ter mudado em outra tela ou outro aparelho)
  useFocusEffect(
    useCallback(() => {
      loadData().catch((e) => logError("Carregar dados (EmergenciasScreen)", e));
    }, [patientId])
  );

  function resetForm() {
    setName("");
    setParentesco("");
    setPhone("+55 ");
    setEmail("");
  }

  async function handleSaveContact() {
    if (!name || !parentesco || !phone) {
      showAlert("Atenção", "Preencha nome, parentesco e telefone.");
      return;
    }

    const rawPhoneDigits = phone.replace(/\D/g, "");
    if (rawPhoneDigits.length < 12) {
      showAlert("Telefone inválido", "Por favor, insira o telefone completo com DDD e os 9 dígitos.");
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, "emergencyContacts"), {
        patientId,
        name,
        parentesco,
        phone,
        email: email || null,
        createdAt: serverTimestamp(),
      });
      resetForm();
      setAddModalVisible(false);
      await loadData();
    } catch (e) {
      logError("Salvar contato", e);
      showAlert("Erro", "Não foi possível salvar o contato. Tente novamente." + errorSuffix(e));
    } finally {
      setSaving(false);
    }
  }

  function handleOpenRemoveModal(contact: EmergencyContact) {
    setSelectedContact(contact);
    setRemoveModalVisible(true);
  }

  async function confirmDeleteContact() {
    if (!selectedContact) return;

    const contactId = selectedContact.id;
    setRemoveModalVisible(false);
    setDeletingId(contactId);

    try {
      await deleteDoc(doc(db, "emergencyContacts", contactId));
      await loadData();
    } catch (e) {
      logError("Remover contato", e);
      showAlert("Erro", "Não foi possível remover o contato. Tente novamente." + errorSuffix(e));
    } finally {
      setDeletingId(null);
      setSelectedContact(null);
    }
  }

  function handleCall(phoneNumber: string) {
    const digits = phoneNumber.replace(/\D/g, "");
    Linking.openURL(`tel:${digits}`);
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  const age = patient ? calculateAgeFromFormattedDate(patient.birthDate) : null;
  const formattedDate = patient ? formatDisplayDate(patient.birthDate) : "";
  const familiaresCount = patient?.caregiverIds?.length ?? 0;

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
          <Text style={styles.title}>Emergências</Text>
          <Text style={styles.subtitle}>Contatos de emergência</Text>
        </View>
        <TouchableOpacity onPress={() => setInfoModalVisible(true)}>
          <Ionicons name="information-circle-outline" size={24} color={AZUL} />
        </TouchableOpacity>
      </View>

      {patient && (
        <View style={styles.patientCard}>
          <Image source={AVATARS[patient.avatarId]} style={styles.patientAvatar} />
          <View style={styles.patientInfo}>
            <Text style={styles.patientName}>{patient.name}</Text>
            <Text style={styles.patientDetails}>
              {age !== null ? `${age} anos` : ""} {age !== null && formattedDate ? "· " : ""}{formattedDate}
            </Text>
            <View style={styles.activeBadge}>
              <Ionicons name="checkmark-circle" size={13} color={VERDE} />
              <Text style={styles.activeBadgeText}>Perfil ativo e protegido</Text>
            </View>
          </View>
          <View style={styles.familyWrapper}>
            <Ionicons name="people-outline" size={20} color={AZUL_ESCURO} />
            <Text style={styles.familyText}>Familiares</Text>
            <Text style={styles.familyCount}>{familiaresCount} conectados</Text>
          </View>
        </View>
      )}

      <Text style={styles.sectionLabel}>Contatos de emergência</Text>

      <View style={styles.listCard}>
        {contacts.length === 0 ? (
          <Text style={styles.emptyText}>Nenhum contato cadastrado ainda.</Text>
        ) : (
          contacts.map((contact, index) => (
            <View
              key={contact.id}
              style={[styles.row, index < contacts.length - 1 && styles.rowBorder]}
            >
              <View style={styles.avatarCircle}>
                <Ionicons name="person" size={20} color={AZUL_ESCURO} />
              </View>

              <View style={styles.rowTextWrapper}>
                <Text style={styles.rowName}>{contact.name}</Text>
                <Text style={styles.rowVinculo}>{contact.parentesco}</Text>
                
                {/* Linha do Telefone Clicável abaixo do parentesco */}
                <TouchableOpacity 
                  style={styles.phoneClickableRow} 
                  onPress={() => handleCall(contact.phone)}
                >
                  <Ionicons name="call-outline" size={16} color={CINZA} />
                  <Text style={styles.phoneText}>{contact.phone}</Text>
                </TouchableOpacity>
              </View>

              {/* Botão de Excluir alinhado no topo direito */}
              <TouchableOpacity 
                style={styles.deleteButton} 
                onPress={() => handleOpenRemoveModal(contact)}
                disabled={deletingId === contact.id}
              >
                {deletingId === contact.id ? (
                  <ActivityIndicator size="small" color={VERMELHO} />
                ) : (
                  <Ionicons name="trash-outline" size={18} color={VERMELHO} />
                )}
              </TouchableOpacity>
            </View>
          ))
        )}

        <TouchableOpacity style={styles.addButton} onPress={() => setAddModalVisible(true)}>
          <Ionicons name="add" size={18} color={AZUL} />
          <Text style={styles.addButtonText}>Adicionar contato de emergência</Text>
        </TouchableOpacity>
      </View>

      {/* Modal — adicionar contato */}
      <Modal visible={addModalVisible} animationType="fade" transparent onRequestClose={() => setAddModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCenter}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setAddModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Adicionar contato de emergência</Text>
                <TouchableOpacity onPress={() => setAddModalVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Nome completo</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Digite o nome completo"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={name}
                  onChangeText={setName}
                />
              </View>

              <Text style={styles.fieldLabel}>Parentesco</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="people-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <Dropdown
                  style={styles.dropdown}
                  placeholderStyle={styles.dropdownPlaceholder}
                  selectedTextStyle={styles.dropdownText}
                  data={parentescoOptions}
                  labelField="label"
                  valueField="value"
                  placeholder="Selecione o parentesco"
                  value={parentesco}
                  // Abre para onde houver espaço (forçar "top" jogava a lista para fora da tela)
                  dropdownPosition="auto"
                  onChange={(item) => setParentesco(item.value)}
                />
              </View>

              <Text style={styles.fieldLabel}>Telefone</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="call-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="+55 (XX) 9XXXX-XXXX"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={phone}
                  onChangeText={(text) => setPhone(formatPhone(text))}
                  keyboardType="phone-pad"
                  maxLength={19}
                />
              </View>

              <Text style={styles.fieldLabel}>E-mail (opcional)</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="mail-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Digite seu e-mail"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>

              <TouchableOpacity style={styles.formButton} onPress={handleSaveContact} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <View style={styles.formButtonContent}>
                    <Ionicons name="checkmark-circle" size={18} color="#fff" />
                    <Text style={styles.formButtonText}>Salvar contato</Text>
                  </View>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
        {modalAlert}
      </Modal>

      {/* Modal — Informações da tela */}
      <Modal visible={infoModalVisible} animationType="fade" transparent onRequestClose={() => setInfoModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.infoIconContainer}>
              <Ionicons name="information-circle" size={48} color={AZUL} />
            </View>
            <Text style={styles.infoModalTitle}>Emergências</Text>
            <Text style={styles.infoModalDescription}>
              Guarde aqui os contatos de quem deve ser avisado rapidamente em caso de emergência com o idoso.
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

      {/* Modal Padronizado — Confirmação de Remoção de Contato */}
      <Modal
        visible={removeModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setRemoveModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.dangerIconContainer}>
              <Ionicons name="alert-circle" size={48} color={VERMELHO} />
            </View>
            <Text style={styles.infoModalTitle}>Remover contato</Text>
            <Text style={styles.infoModalDescription}>
              Tem certeza que deseja remover o contato de{" "}
              <Text style={{ fontWeight: "700", color: "#1A1A1A" }}>{selectedContact?.name}</Text>?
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
                onPress={confirmDeleteContact}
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

  header: { 
    flexDirection: "row", 
    alignItems: "center", 
    marginBottom: 24,
  },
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

  patientCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F7F9FC",
    borderRadius: 16,
    padding: 14,
    marginBottom: 24,
  },
  patientAvatar: { width: 52, height: 52, borderRadius: 26 },
  patientInfo: { flex: 1, marginLeft: 12 },
  patientName: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO },
  patientDetails: { fontSize: 12, color: CINZA, marginTop: 2 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  activeBadgeText: { fontSize: 11, color: VERDE, fontWeight: "600" },
  familyWrapper: { alignItems: "center" },
  familyText: { fontSize: 10, color: CINZA },
  familyCount: { fontSize: 10, color: AZUL_ESCURO, fontWeight: "700" },

  sectionLabel: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 12 },
  listCard: { backgroundColor: "#fff" },
  emptyText: { fontSize: 13, color: CINZA, textAlign: "center", marginBottom: 16 },

  /* Card do Contato com a nova estrutura vertical do nome/telefone */
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#F7F9FC",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: "#EAF1FF",
  },
  rowBorder: {},
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  rowTextWrapper: { flex: 1 },
  rowName: { fontSize: 16, fontWeight: "700", color: AZUL_ESCURO },
  rowVinculo: { fontSize: 13, color: CINZA, marginTop: 2 },
  
  phoneClickableRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
  },
  phoneText: { fontSize: 13, fontWeight: "600", color: CINZA },
  deleteButton: {
    padding: 4,
  },

  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#EAF1FF",
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 4,
  },
  addButtonText: { fontSize: 14, fontWeight: "600", color: AZUL },

  modalOverlayCenter: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  dismissAreaCenter: {
    ...StyleSheet.absoluteFill,
  },
  centeredModalContent: {
    width: "88%",
    maxHeight: "80%",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 24,
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 17, fontWeight: "700", color: AZUL_ESCURO, flex: 1 },

  fieldLabel: { fontSize: 13, fontWeight: "600", color: AZUL_ESCURO, marginBottom: 6 },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: CINZA_BORDA,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
    height: 52,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, color: "#1A1A1A" },
  dropdown: { flex: 1, height: "100%" },
  dropdownPlaceholder: { color: CINZA_PLACEHOLDER, fontSize: 15 },
  dropdownText: { color: "#1A1A1A", fontSize: 15 },

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center", marginTop: 8 },
  formButtonContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

  /* Modal de Informação e Alerta Padronizado */
  customInfoModalContent: {
    width: "88%",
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
  infoModalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 8,
    textAlign: "center",
  },
  infoModalDescription: {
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