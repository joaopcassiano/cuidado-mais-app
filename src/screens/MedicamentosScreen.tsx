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
  FlatList,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import Modal from "../components/FramedModal";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import { Dropdown } from "react-native-element-dropdown";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  doc,
  getDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../services/firebaseConfig";
import { logError, errorSuffix } from "../utils/errors";
import { usePatient } from "../context/PatientContext";
import { todayKeyISO, todayWeekday } from "../utils/dateKeys";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const ROXO = "#7B4FE0";
const LARANJA = "#E0A030";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#8A93A6";
const VERMELHO = "#D9455F";

const AVATARS: Record<string, any> = {
  "avatar-1": require("../../assets/avatar-1.png"),
  "avatar-2": require("../../assets/avatar-2.png"),
};

const formaOptions = [
  { label: "Comprimido", value: "Comprimido" },
  { label: "Cápsula", value: "Cápsula" },
  { label: "Líquido", value: "Líquido" },
  { label: "Injeção", value: "Injeção" },
  { label: "Pomada", value: "Pomada" },
  { label: "Gotas", value: "Gotas" },
  { label: "Outro", value: "Outro" },
];

const horasOptions = Array.from({ length: 24 }, (_, h) => ({
  label: String(h).padStart(2, "0"),
  value: String(h).padStart(2, "0"),
}));
const minutosOptions = ["00", "15", "30", "45"].map((m) => ({ label: m, value: m }));

const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function agoraHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function capitalizeWords(text: string): string {
  if (!text) return "";
  return text
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function calculateAge(dateString: string): number | null {
  const parts = dateString.split("/");
  if (parts.length !== 3) return null;
  const [day, month, year] = parts.map(Number);
  const birth = new Date(year, month - 1, day);
  if (isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const hasHadBirthday =
    today.getMonth() > birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
  if (!hasHadBirthday) age--;
  return age;
}

function maskDate(value: string): string {
  const cleaned = value.replace(/\D/g, "").slice(0, 8);
  if (cleaned.length <= 2) return cleaned;
  if (cleaned.length <= 4) return `${cleaned.slice(0, 2)}/${cleaned.slice(2)}`;
  return `${cleaned.slice(0, 2)}/${cleaned.slice(2, 4)}/${cleaned.slice(4, 8)}`;
}

interface PatientData {
  name: string;
  birthDate: string;
  avatarId: string;
  caregiverIds: string[];
}

interface CaregiverData {
  id: string;
  name: string;
  vinculo: string;
}

interface MedicationItem {
  id: string;
  name: string;
  dosage: string;
  form: string;
  reason?: string;
  times: string[];
  daysOfWeek?: string[];
  notes?: string;
  startDate?: string;
  status: "active" | "ended";
}

interface DoseItem {
  medicationId: string;
  name: string;
  reason?: string;
  time: string;
}

type LogStatus = "taken" | "missed";
type Tab = "todos" | "em_uso" | "encerrado";

export default function MedicamentosScreen() {
  const navigation = useNavigation<any>();
  const { patientId, refreshNotifications } = usePatient();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [caregivers, setCaregivers] = useState<CaregiverData[]>([]);
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [todayLogs, setTodayLogs] = useState<Record<string, LogStatus>>({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("todos");

  const [familyModalVisible, setFamilyModalVisible] = useState(false);
  const [infoModalVisible, setInfoModalVisible] = useState(false);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  // Estados do Modal de Alerta Padronizado

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(infoModalVisible || familyModalVisible || addModalVisible || confirmModalVisible || deleteModalVisible);

  const [selectedDose, setSelectedDose] = useState<DoseItem | null>(null);
  const [deletingMedication, setDeletingMedication] = useState<MedicationItem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Campos do Formulário
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [form, setForm] = useState("");
  const [reason, setReason] = useState("");
  const [hora, setHora] = useState("");
  const [minuto, setMinuto] = useState("");
  const [times, setTimes] = useState<string[]>([]);
  const [selectedDays, setSelectedDays] = useState<string[]>(DIAS_SEMANA);
  const [notes, setNotes] = useState("");
  const [startDate, setStartDate] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadData() {
    let pData: PatientData | null = null;
    try {
      // Os três pedidos saem juntos (antes era um depois do outro, mais lento no celular)
      const [patientSnap, snapshot, logsSnapshot] = await Promise.all([
        getDoc(doc(db, "patients", patientId)),
        getDocs(query(collection(db, "medications"), where("patientId", "==", patientId))),
        getDocs(
          query(
            collection(db, "medicationLogs"),
            where("patientId", "==", patientId),
            where("date", "==", todayKeyISO())
          )
        ),
      ]);

      if (patientSnap.exists()) {
        pData = patientSnap.data() as PatientData;
        setPatient(pData);
      }

      const list = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as MedicationItem[];
      setMedications(list);

      const logsMap: Record<string, LogStatus> = {};
      logsSnapshot.docs.forEach((d) => {
        const data = d.data();
        logsMap[`${data.medicationId}_${data.time}`] = data.status;
      });
      setTodayLogs(logsMap);
    } finally {
      setLoading(false);
    }

    // Familiares (usados só na janela "Familiares"): carregam depois, sem segurar a tela
    if (pData) {
      const caregiverDocs = await Promise.all(
        (pData.caregiverIds ?? []).map((id) => getDoc(doc(db, "caregivers", id)))
      );
      setCaregivers(
        caregiverDocs
          .filter((d) => d.exists())
          .map((d) => ({ id: d.id, name: (d.data() as any).name, vinculo: (d.data() as any).vinculo }))
      );
    }
  }

  // Recarrega sempre que a tela ganha foco (os dados podem ter mudado em outra tela ou outro aparelho)
  useFocusEffect(
    useCallback(() => {
      loadData().catch((e) => logError("Carregar dados (MedicamentosScreen)", e));
    }, [patientId])
  );

  function resetForm() {
    setName("");
    setDosage("");
    setForm("");
    setReason("");
    setHora("");
    setMinuto("");
    setTimes([]);
    setSelectedDays(DIAS_SEMANA);
    setNotes("");
    setStartDate("");
  }

  function handleAddTime() {
    if (!hora || !minuto) {
      showAlert("Atenção", "Selecione a hora e o minuto.");
      return;
    }
    const t = `${hora}:${minuto}`;
    if (times.includes(t)) return;
    setTimes((prev) => [...prev, t].sort());
    setHora("");
    setMinuto("");
  }

  function handleRemoveTime(t: string) {
    setTimes((prev) => prev.filter((time) => time !== t));
  }

  function toggleDay(day: string) {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  async function handleSaveMedication() {
    // Se a hora e o minuto foram escolhidos mas o "+" não foi tocado, inclui esse horário
    const pendingTime = hora && minuto ? `${hora}:${minuto}` : null;
    const finalTimes =
      pendingTime && !times.includes(pendingTime) ? [...times, pendingTime].sort() : times;

    const missing: string[] = [];
    if (!name) missing.push("nome");
    if (!dosage) missing.push("dosagem");
    if (!form) missing.push("forma");
    if (finalTimes.length === 0) missing.push("horário (escolha hora e minuto e toque no +)");
    if (selectedDays.length === 0) missing.push("dias da semana");
    if (missing.length > 0) {
      showAlert("Atenção", `Falta preencher: ${missing.join(", ")}.`);
      return;
    }
    setSaving(true);
    try {
      await addDoc(collection(db, "medications"), {
        patientId,
        name: capitalizeWords(name.trim()),
        dosage: capitalizeWords(dosage.trim()),
        form,
        reason: reason ? capitalizeWords(reason.trim()) : null,
        times: finalTimes,
        daysOfWeek: selectedDays,
        notes: notes ? capitalizeWords(notes.trim()) : null,
        startDate: startDate || null,
        status: "active",
        createdAt: serverTimestamp(),
      });
      resetForm();
      setAddModalVisible(false);
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível salvar o medicamento. Tente novamente.", e);
      showAlert("Erro", "Não foi possível salvar o medicamento. Tente novamente." + errorSuffix(e));
    } finally {
      setSaving(false);
    }
  }

  function handleOpenConfirm(dose: DoseItem) {
    setSelectedDose(dose);
    setConfirmModalVisible(true);
  }

  async function handleConfirmStatus(status: LogStatus) {
    if (!selectedDose) return;
    setConfirming(true);
    try {
      const logId = `${selectedDose.medicationId}_${selectedDose.time.replace(":", "")}_${todayKeyISO()}`;
      await setDoc(doc(db, "medicationLogs", logId), {
        medicationId: selectedDose.medicationId,
        patientId,
        date: todayKeyISO(),
        time: selectedDose.time,
        status,
        confirmedAt: serverTimestamp(),
      });
      setConfirmModalVisible(false);
      setSelectedDose(null);
      await loadData();
    } catch (e) {
      logError("Não foi possível confirmar. Tente novamente.", e);
      showAlert("Erro", "Não foi possível confirmar. Tente novamente." + errorSuffix(e));
    } finally {
      setConfirming(false);
    }
  }

  function handleOpenDeleteModal(medication: MedicationItem) {
    setDeletingMedication(medication);
    setDeleteModalVisible(true);
  }

  async function confirmDeleteMedication() {
    if (!deletingMedication) return;
    const medId = deletingMedication.id;
    setDeleteModalVisible(false);
    setDeletingId(medId);
    try {
      await deleteDoc(doc(db, "medications", medId));
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível remover o medicamento. Tente novamente.", e);
      showAlert("Erro", "Não foi possível remover o medicamento. Tente novamente." + errorSuffix(e));
    } finally {
      setDeletingId(null);
      setDeletingMedication(null);
    }
  }

  async function handleToggleStatus(medication: MedicationItem) {
    setTogglingId(medication.id);
    try {
      const newStatus = medication.status === "active" ? "ended" : "active";
      await updateDoc(doc(db, "medications", medication.id), { status: newStatus });
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível atualizar o status. Tente novamente.", e);
      showAlert("Erro", "Não foi possível atualizar o status. Tente novamente." + errorSuffix(e));
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  const age = patient ? calculateAge(patient.birthDate) : null;
  const familiaresCount = patient?.caregiverIds?.length ?? 0;

  const medicationsFiltradas = medications.filter((m) => {
    if (activeTab === "em_uso") return m.status === "active";
    if (activeTab === "encerrado") return m.status === "ended";
    return true;
  });

  const activeMeds = medications.filter(
    (m) => m.status === "active" && (!m.daysOfWeek || m.daysOfWeek.includes(todayWeekday()))
  );

  // Doses do dia em ordem de horário
  const todayDoses: DoseItem[] = activeMeds
    .flatMap((m) => (m.times ?? []).map((t) => ({ medicationId: m.id, name: m.name, reason: m.reason, time: t })))
    .sort((a, b) => a.time.localeCompare(b.time));

  const agora = agoraHHMM();
  const tomados = todayDoses.filter((d) => todayLogs[`${d.medicationId}_${d.time}`] === "taken").length;
  const semLog = todayDoses.filter((d) => !todayLogs[`${d.medicationId}_${d.time}`]);
  const pendentes = semLog.filter((d) => d.time <= agora).length;
  const proximos = semLog.filter((d) => d.time > agora).length;
  const total = todayDoses.length;

  return (
    <ScrollView style={styles.scrollWrapper} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate("Início")}>
          <Ionicons name="chevron-back" size={22} color={AZUL} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={styles.title}>Medicamentos</Text>
          <Text style={styles.subtitle}>Acompanhe os medicamentos</Text>
        </View>
        <TouchableOpacity onPress={() => setInfoModalVisible(true)}>
          <Ionicons name="information-circle-outline" size={24} color={AZUL} />
        </TouchableOpacity>
      </View>

      {/* Card do Idoso */}
      {patient && (
        <View style={styles.patientCard}>
          <Image source={AVATARS[patient.avatarId]} style={styles.patientAvatar} />
          <View style={styles.patientInfo}>
            <Text style={styles.patientName}>{patient.name}</Text>
            <Text style={styles.patientDetails}>
              {age !== null ? `${age} anos` : ""} · {patient.birthDate}
            </Text>
            <View style={styles.activeBadge}>
              <Ionicons name="checkmark-circle" size={13} color={VERDE} />
              <Text style={styles.activeBadgeText}>Perfil ativo e protegido</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.familyWrapper} onPress={() => setFamilyModalVisible(true)}>
            <Ionicons name="people-outline" size={20} color={AZUL_ESCURO} />
            <Text style={styles.familyText}>Familiares</Text>
            <Text style={styles.familyCount}>{familiaresCount} conectados</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setFamilyModalVisible(true)}>
            <Ionicons name="chevron-forward" size={18} color={CINZA} />
          </TouchableOpacity>
        </View>
      )}

      {/* Abas */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "todos" && styles.tabButtonActive]}
          onPress={() => setActiveTab("todos")}
        >
          <Text style={[styles.tabButtonText, activeTab === "todos" && styles.tabButtonTextActive]}>Todos</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "em_uso" && styles.tabButtonActive]}
          onPress={() => setActiveTab("em_uso")}
        >
          <Text style={[styles.tabButtonText, activeTab === "em_uso" && styles.tabButtonTextActive]}>Em uso</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "encerrado" && styles.tabButtonActive]}
          onPress={() => setActiveTab("encerrado")}
        >
          <Text style={[styles.tabButtonText, activeTab === "encerrado" && styles.tabButtonTextActive]}>Encerrado</Text>
        </TouchableOpacity>
      </View>

      {/* Resumo de Hoje */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryHeaderRow}>
          <Text style={styles.summaryTitle}>Resumo de hoje</Text>
          <View style={styles.summaryDoneBadge}>
            <Text style={styles.summaryDoneBadgeText}>{tomados} de {total} tomados</Text>
          </View>
        </View>
        <View style={styles.summaryStatsRow}>
          <View style={[styles.summaryStatCard, { backgroundColor: "#E3F6E9" }]}>
            <Ionicons name="checkmark-circle" size={20} color={VERDE} />
            <Text style={styles.summaryStatNumber}>{tomados}</Text>
            <Text style={styles.summaryStatLabel}>Tomados</Text>
          </View>
          <View style={[styles.summaryStatCard, { backgroundColor: "#FFF4E5" }]}>
            <Ionicons name="time" size={20} color={LARANJA} />
            <Text style={styles.summaryStatNumber}>{pendentes}</Text>
            <Text style={styles.summaryStatLabel}>Pendente</Text>
          </View>
          <View style={[styles.summaryStatCard, { backgroundColor: "#F2EEFB" }]}>
            <Ionicons name="refresh-circle" size={20} color={ROXO} />
            <Text style={styles.summaryStatNumber}>{proximos}</Text>
            <Text style={styles.summaryStatLabel}>Próximo</Text>
          </View>
          <View style={[styles.summaryStatCard, { backgroundColor: "#EAF1FF" }]}>
            <Ionicons name="medkit-outline" size={20} color={AZUL} />
            <Text style={styles.summaryStatNumber}>{total}</Text>
            <Text style={styles.summaryStatLabel}>Total</Text>
          </View>
        </View>
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionLabel}>
          {activeTab === "todos" ? "Medicamentos de hoje" : activeTab === "em_uso" ? "Medicamentos em uso" : "Medicamentos encerrados"}
        </Text>
      </View>

      {/* Lista Principal */}
      <View style={styles.listCard}>
        {activeTab !== "encerrado" ? (
          todayDoses.length === 0 ? (
            <Text style={styles.emptyText}>Nenhum medicamento com horário para hoje.</Text>
          ) : (
            todayDoses
              .sort((a, b) => a.time.localeCompare(b.time))
              .map((dose) => {
                const status = todayLogs[`${dose.medicationId}_${dose.time}`];
                const medication = medications.find((m) => m.id === dose.medicationId);
                const isPending = !status && dose.time <= agora;

                return (
                  <View key={`${dose.medicationId}_${dose.time}`} style={styles.doseRow}>
                    <TouchableOpacity
                      style={styles.doseContentWrapper}
                      onPress={() => handleOpenConfirm(dose)}
                    >
                      <View
                        style={[
                          styles.doseIconCircle,
                          { backgroundColor: status === "taken" ? "#E3F6E9" : isPending ? "#FFF4E5" : "#F2EEFB" },
                        ]}
                      >
                        <Ionicons
                          name={status === "taken" ? "checkmark-circle" : "medkit-outline"}
                          size={20}
                          color={status === "taken" ? VERDE : isPending ? LARANJA : ROXO}
                        />
                      </View>
                      <View style={styles.doseTextWrapper}>
                        <Text style={styles.doseName}>{dose.name}</Text>
                        <Text style={styles.doseSubtitle}>{dose.reason || medication?.dosage}</Text>
                      </View>

                      {status === "taken" ? (
                        <View style={[styles.statusBadge, { backgroundColor: "#E3F6E9" }]}>
                          <Text style={[styles.statusBadgeText, { color: VERDE }]}>Tomado às {dose.time}</Text>
                        </View>
                      ) : (
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: isPending ? "#FFF4E5" : "#F2EEFB" },
                          ]}
                        >
                          <Ionicons name="time-outline" size={13} color={isPending ? LARANJA : ROXO} />
                          <Text style={[styles.statusBadgeText, { color: isPending ? LARANJA : ROXO }]}>
                            {dose.time}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })
          )
        ) : medicationsFiltradas.length === 0 ? (
          <Text style={styles.emptyText}>Nenhum medicamento encerrado.</Text>
        ) : (
          medicationsFiltradas.map((medication) => (
            <View key={medication.id} style={styles.doseRow}>
              <View style={styles.doseContentWrapper}>
                <View style={[styles.doseIconCircle, { backgroundColor: "#EDEFF3" }]}>
                  <Ionicons name="medkit-outline" size={20} color={CINZA} />
                </View>
                <View style={styles.doseTextWrapper}>
                  <Text style={styles.doseName}>{medication.name}</Text>
                  <Text style={styles.doseSubtitle}>{medication.dosage}</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.smallActionButton}
                onPress={() => handleToggleStatus(medication)}
                disabled={togglingId === medication.id}
              >
                {togglingId === medication.id ? (
                  <ActivityIndicator size="small" color={VERDE} />
                ) : (
                  <Ionicons name="play-circle-outline" size={20} color={VERDE} />
                )}
              </TouchableOpacity>
            </View>
          ))
        )}

        {activeTab !== "encerrado" && (
          <TouchableOpacity style={styles.addFullWidthButton} onPress={() => setAddModalVisible(true)}>
            <Ionicons name="add" size={18} color={AZUL} />
            <Text style={styles.addFullWidthButtonText}>Adicionar medicamento</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Lista de Gerenciamento em "Em Uso" */}
      {activeTab === "em_uso" && medicationsFiltradas.length > 0 && (
        <>
          <Text style={[styles.sectionLabel, { marginBottom: 12 }]}>Gerenciar medicamentos</Text>
          <View style={styles.listCard}>
            {medicationsFiltradas.map((medication, index) => (
              <View
                key={medication.id}
                style={[styles.manageRow, index < medicationsFiltradas.length - 1 && styles.manageRowBorder]}
              >
                <Text style={styles.manageName}>{medication.name}</Text>
                <View style={styles.manageActions}>
                  <TouchableOpacity onPress={() => handleToggleStatus(medication)} disabled={togglingId === medication.id}>
                    {togglingId === medication.id ? (
                      <ActivityIndicator size="small" color={LARANJA} />
                    ) : (
                      <Ionicons name="pause-circle-outline" size={20} color={LARANJA} />
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleOpenDeleteModal(medication)}
                    disabled={deletingId === medication.id}
                  >
                    {deletingId === medication.id ? (
                      <ActivityIndicator size="small" color={VERMELHO} />
                    ) : (
                      <Ionicons name="trash-outline" size={20} color={VERMELHO} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Card "Importante" */}
      <View style={styles.importantNoticeCard}>
        <Ionicons name="shield-checkmark-outline" size={32} color={VERDE} />
        <View style={styles.importantNoticeTextWrapper}>
          <Text style={styles.importantNoticeTitle}>Importante</Text>
          <Text style={styles.importantNoticeText}>
            Mantenha os medicamentos sempre atualizados.{"\n"}Em caso de dúvidas, consulte um profissional de saúde.
          </Text>
        </View>
      </View>

      {/* Modal Padronizado — Informações da tela ("i") */}
      <Modal visible={infoModalVisible} animationType="fade" transparent onRequestClose={() => setInfoModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.infoIconContainer}>
              <Ionicons name="information-circle" size={48} color={AZUL} />
            </View>
            <Text style={styles.infoModalTitle}>Medicamentos</Text>
            <Text style={styles.infoModalDescription}>
              Cadastre os medicamentos do idoso e confirme diariamente se cada dose foi tomada ou não.
            </Text>
            <TouchableOpacity style={styles.primaryModalButton} onPress={() => setInfoModalVisible(false)}>
              <Text style={styles.primaryModalButtonText}>Entendi</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal — Familiares conectados */}
      <Modal visible={familyModalVisible} animationType="fade" transparent onRequestClose={() => setFamilyModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.dismissArea} onPress={() => setFamilyModalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Familiares conectados</Text>
              <TouchableOpacity onPress={() => setFamilyModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={caregivers}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <View style={styles.caregiverRow}>
                  <View style={styles.caregiverAvatar}>
                    <Ionicons name="person" size={20} color={AZUL} />
                  </View>
                  <View>
                    <Text style={styles.caregiverName}>{item.name}</Text>
                    <Text style={styles.caregiverVinculo}>{item.vinculo}</Text>
                  </View>
                </View>
              )}
              ItemSeparatorComponent={() => <View style={styles.separator} />}
            />
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal — Adicionar Medicamento */}
      <Modal visible={addModalVisible} animationType="fade" transparent onRequestClose={() => setAddModalVisible(false)}>
        <KeyboardAvoidingView style={styles.modalOverlayCentered} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setAddModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Adicionar medicamento</Text>
                <TouchableOpacity onPress={() => setAddModalVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>

              {/* 1. Nome do medicamento */}
              <Text style={styles.fieldLabel}>Nome do medicamento</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="flask-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Losartana 50mg"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={name}
                  onChangeText={(text) => setName(capitalizeWords(text))}
                  autoCapitalize="words"
                />
              </View>

              {/* 2. Dosagem */}
              <Text style={styles.fieldLabel}>Dosagem</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="flask-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: 50mg"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={dosage}
                  onChangeText={(text) => setDosage(capitalizeWords(text))}
                  autoCapitalize="words"
                />
              </View>

              {/* 3. Forma */}
              <Text style={styles.fieldLabel}>Forma</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="medkit-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <Dropdown
                  style={styles.dropdown}
                  placeholderStyle={styles.dropdownPlaceholder}
                  selectedTextStyle={styles.dropdownText}
                  data={formaOptions}
                  labelField="label"
                  valueField="value"
                  placeholder="Líquido"
                  value={form}
                  onChange={(item) => setForm(item.value)}
                />
              </View>

              {/* 4. Para que serve */}
              <Text style={styles.fieldLabel}>Para que serve?</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="heart-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Pressão alta"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={reason}
                  onChangeText={(text) => setReason(capitalizeWords(text))}
                  autoCapitalize="words"
                />
              </View>

              {/* 5. Quando tomar */}
              <Text style={styles.fieldLabel}>Quando tomar?</Text>
              <View style={styles.timeRow}>
                <View style={[styles.inputContainer, styles.timeInputContainer]}>
                  <Dropdown
                    style={styles.dropdown}
                    placeholderStyle={styles.dropdownPlaceholder}
                    selectedTextStyle={styles.dropdownText}
                    data={horasOptions}
                    labelField="label"
                    valueField="value"
                    placeholder="Hora"
                    value={hora}
                    onChange={(item) => setHora(item.value)}
                  />
                </View>
                <Text style={styles.timeSeparator}>h</Text>
                <View style={[styles.inputContainer, styles.timeInputContainer]}>
                  <Dropdown
                    style={styles.dropdown}
                    placeholderStyle={styles.dropdownPlaceholder}
                    selectedTextStyle={styles.dropdownText}
                    data={minutosOptions}
                    labelField="label"
                    valueField="value"
                    placeholder="Min"
                    value={minuto}
                    onChange={(item) => setMinuto(item.value)}
                  />
                </View>
                <TouchableOpacity style={styles.addTimeButton} onPress={handleAddTime}>
                  <Ionicons name="add" size={20} color="#fff" />
                </TouchableOpacity>
              </View>

              {times.length > 0 && (
                <View style={styles.timesChipsRow}>
                  {times.map((t) => (
                    <View key={t} style={styles.timeChip}>
                      <Text style={styles.timeChipText}>{t}</Text>
                      <TouchableOpacity onPress={() => handleRemoveTime(t)}>
                        <Ionicons name="close" size={14} color={AZUL} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {/* Dias da Semana */}
              <Text style={styles.fieldLabel}>Dias da semana</Text>
              <View style={styles.daysGridContainer}>
                {DIAS_SEMANA.map((day) => {
                  const isSelected = selectedDays.includes(day);
                  return (
                    <TouchableOpacity
                      key={day}
                      style={[styles.dayGridSquare, isSelected && styles.dayGridSquareSelected]}
                      onPress={() => toggleDay(day)}
                    >
                      <Text style={[styles.dayGridSquareText, isSelected && styles.dayGridSquareTextSelected]}>
                        {day}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.infoNoticeBox}>
                <Ionicons name="information-circle-outline" size={16} color={AZUL_ESCURO} />
                <Text style={styles.infoNoticeText}>Você pode adicionar quantos horários forem necessários.</Text>
              </View>

              {/* 6. Observações */}
              <Text style={styles.fieldLabel}>Observações (opcional)</Text>
              <View style={[styles.inputContainer, styles.textAreaContainer]}>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Ex: Tomar com alimentos"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={notes}
                  onChangeText={(text) => setNotes(capitalizeWords(text))}
                  multiline
                  numberOfLines={3}
                />
              </View>

              {/* 7. Data de início */}
              <Text style={styles.fieldLabel}>Data de início (opcional)</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="calendar-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Selecionar data"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  keyboardType="numeric"
                  maxLength={10}
                  value={startDate}
                  onChangeText={(text) => setStartDate(maskDate(text))}
                />
              </View>

              <TouchableOpacity style={styles.formButton} onPress={handleSaveMedication} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <View style={styles.formButtonContent}>
                    <Ionicons name="checkmark-circle" size={18} color="#fff" />
                    <Text style={styles.formButtonText}>Confirmar</Text>
                  </View>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
        {modalAlert}
      </Modal>

      {/* Modal — Confirmar Tomado / Não Tomado */}
      <Modal visible={confirmModalVisible} animationType="fade" transparent onRequestClose={() => setConfirmModalVisible(false)}>
        <View style={styles.modalOverlayCentered}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setConfirmModalVisible(false)} />
          <View style={styles.confirmModalContent}>
            <Text style={styles.modalTitle}>{selectedDose?.name}</Text>
            <Text style={styles.confirmSubtitle}>Horário: {selectedDose?.time}</Text>
            <Text style={styles.confirmQuestion}>O idoso tomou esse medicamento?</Text>

            <TouchableOpacity
              style={[styles.formButton, { backgroundColor: VERDE }]}
              onPress={() => handleConfirmStatus("taken")}
              disabled={confirming}
            >
              {confirming ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <View style={styles.formButtonContent}>
                  <Ionicons name="checkmark-circle" size={18} color="#fff" />
                  <Text style={styles.formButtonText}>Confirmar tomado</Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.formButton, { backgroundColor: VERMELHO }]}
              onPress={() => handleConfirmStatus("missed")}
              disabled={confirming}
            >
              <View style={styles.formButtonContent}>
                <Ionicons name="close-circle" size={18} color="#fff" />
                <Text style={styles.formButtonText}>Não foi tomado</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setConfirmModalVisible(false)}>
              <Text style={styles.confirmCancelText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal — Confirmação de Remoção */}
      <Modal visible={deleteModalVisible} animationType="fade" transparent onRequestClose={() => setDeleteModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.dangerIconContainer}>
              <Ionicons name="alert-circle" size={48} color={VERMELHO} />
            </View>
            <Text style={styles.infoModalTitle}>Remover medicamento</Text>
            <Text style={styles.infoModalDescription}>
              Tem certeza que deseja remover{" "}
              <Text style={{ fontWeight: "700", color: "#1A1A1A" }}>{deletingMedication?.name}</Text>?
            </Text>
            <View style={styles.actionButtonsRow}>
              <TouchableOpacity style={styles.cancelModalButton} onPress={() => setDeleteModalVisible(false)}>
                <Text style={styles.cancelModalButtonText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dangerModalButton} onPress={confirmDeleteMedication}>
                <Text style={styles.dangerModalButtonText}>Remover</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal de Alerta Padronizado */}
      {rootAlert}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollWrapper: { flex: 1, backgroundColor: "#fff" },
  container: { backgroundColor: "#fff", paddingHorizontal: 20, paddingTop: 64, paddingBottom: 100, flexGrow: 1 },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },

  header: { flexDirection: "row", alignItems: "center", marginBottom: 24 },
  backButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: "#EAF1FF",
    alignItems: "center", justifyContent: "center",
  },
  headerTextWrapper: { flex: 1, alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO },
  subtitle: { fontSize: 13, color: CINZA, marginTop: 2 },

  patientCard: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#F7F9FC",
    borderRadius: 16, padding: 14, marginBottom: 20,
  },
  patientAvatar: { width: 52, height: 52, borderRadius: 26 },
  patientInfo: { flex: 1, marginLeft: 12 },
  patientName: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO },
  patientDetails: { fontSize: 12, color: CINZA, marginTop: 2 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  activeBadgeText: { fontSize: 11, color: VERDE, fontWeight: "600" },
  familyWrapper: { alignItems: "center", marginRight: 6 },
  familyText: { fontSize: 10, color: CINZA },
  familyCount: { fontSize: 10, color: AZUL_ESCURO, fontWeight: "700" },

  tabsRow: { flexDirection: "row", backgroundColor: "#F7F9FC", borderRadius: 12, padding: 4, marginBottom: 20 },
  tabButton: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10 },
  tabButtonActive: { backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, elevation: 1 },
  tabButtonText: { fontSize: 13, fontWeight: "600", color: CINZA },
  tabButtonTextActive: { color: AZUL },

  summaryCard: { backgroundColor: "#F7F9FC", borderRadius: 16, padding: 16, marginBottom: 20 },
  summaryHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  summaryTitle: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO },
  summaryDoneBadge: { backgroundColor: "#EAF1FF", borderRadius: 20, paddingVertical: 4, paddingHorizontal: 10 },
  summaryDoneBadgeText: { fontSize: 11, fontWeight: "600", color: AZUL },
  summaryStatsRow: { flexDirection: "row", gap: 8 },
  summaryStatCard: { flex: 1, alignItems: "center", borderRadius: 12, paddingVertical: 10, gap: 2 },
  summaryStatNumber: { fontSize: 18, fontWeight: "700", color: "#1A1A1A" },
  summaryStatLabel: { fontSize: 10, color: CINZA, fontWeight: "600" },

  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionLabel: { fontSize: 16, fontWeight: "700", color: AZUL_ESCURO },

  listCard: { marginBottom: 20 },
  emptyText: { fontSize: 13, color: CINZA, textAlign: "center", marginVertical: 12 },

  doseRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#F7F9FC",
    borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: "#EAF1FF",
  },
  doseContentWrapper: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  doseIconCircle: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  doseTextWrapper: { flex: 1 },
  doseName: { fontSize: 14, fontWeight: "700", color: AZUL_ESCURO },
  doseSubtitle: { fontSize: 12, color: CINZA, marginTop: 2 },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 16, paddingVertical: 5, paddingHorizontal: 10 },
  statusBadgeText: { fontSize: 11, fontWeight: "700" },

  smallActionButton: { padding: 4 },

  manageRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12 },
  manageRowBorder: { borderBottomWidth: 1, borderBottomColor: "#EDEDED" },
  manageName: { fontSize: 14, fontWeight: "600", color: "#1A1A1A" },
  manageActions: { flexDirection: "row", gap: 16 },

  addFullWidthButton: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: "#EAF1FF", borderRadius: 14, paddingVertical: 14, marginTop: 4,
  },
  addFullWidthButtonText: { fontSize: 14, fontWeight: "600", color: AZUL },

  importantNoticeCard: {
    flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#EAF6EE",
    borderRadius: 16, padding: 16, marginBottom: 10,
  },
  importantNoticeTextWrapper: { flex: 1 },
  importantNoticeTitle: { fontSize: 15, fontWeight: "700", color: VERDE, marginBottom: 4 },
  importantNoticeText: { fontSize: 12, fontWeight: "600", color: AZUL, lineHeight: 18 },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  dismissArea: { flex: 1 },
  modalContent: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: "80%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, flex: 1 },
  caregiverRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 12 },
  caregiverAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#EAF1FF", alignItems: "center", justifyContent: "center" },
  caregiverName: { fontSize: 14, fontWeight: "600", color: "#1A1A1A" },
  caregiverVinculo: { fontSize: 12, color: CINZA, marginTop: 2 },
  separator: { height: 1, backgroundColor: "#EDEDED" },

  modalOverlayCentered: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center" },
  dismissAreaCenter: { ...StyleSheet.absoluteFill },
  centeredModalContent: { width: "88%", maxHeight: "85%", backgroundColor: "#fff", borderRadius: 20, padding: 24 },

  fieldLabel: { fontSize: 13, fontWeight: "600", color: AZUL_ESCURO, marginBottom: 6 },
  inputContainer: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: CINZA_BORDA,
    borderRadius: 12, paddingHorizontal: 14, marginBottom: 14, height: 52,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, color: "#1A1A1A" },
  textAreaContainer: { height: "auto", minHeight: 90, alignItems: "flex-start", paddingVertical: 12 },
  textArea: { minHeight: 66, textAlignVertical: "top" },
  dropdown: { flex: 1, height: "100%" },
  dropdownPlaceholder: { color: CINZA_PLACEHOLDER, fontSize: 15 },
  dropdownText: { color: "#1A1A1A", fontSize: 15 },

  timeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  timeInputContainer: { flex: 1 },
  timeSeparator: { fontSize: 16, fontWeight: "700", color: CINZA, marginBottom: 14 },
  addTimeButton: {
    width: 52, height: 52, borderRadius: 12, backgroundColor: AZUL,
    alignItems: "center", justifyContent: "center", marginBottom: 14,
  },

  timesChipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  timeChip: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#EAF1FF",
    borderRadius: 16, paddingVertical: 6, paddingHorizontal: 10,
  },
  timeChipText: { fontSize: 12, fontWeight: "600", color: AZUL },

  daysGridContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    marginTop: 2,
  },
  dayGridSquare: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CINZA_BORDA,
    backgroundColor: "#F7F9FC",
    alignItems: "center",
    justifyContent: "center",
  },
  dayGridSquareSelected: {
    backgroundColor: AZUL,
    borderColor: AZUL,
    shadowColor: AZUL,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  dayGridSquareText: {
    fontSize: 12,
    fontWeight: "700",
    color: CINZA,
  },
  dayGridSquareTextSelected: {
    color: "#FFFFFF",
  },

  infoNoticeBox: {
    flexDirection: "row", gap: 8, backgroundColor: "#EAF1FF", borderRadius: 10,
    padding: 10, marginBottom: 16, alignItems: "flex-start",
  },
  infoNoticeText: { flex: 1, fontSize: 11, color: AZUL_ESCURO, lineHeight: 15 },

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center", marginBottom: 12, width: "100%" },
  formButtonContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

  confirmModalContent: { width: "85%", backgroundColor: "#fff", borderRadius: 20, padding: 24, alignItems: "center" },
  confirmSubtitle: { fontSize: 13, color: CINZA, marginBottom: 16 },
  confirmQuestion: { fontSize: 14, fontWeight: "600", color: "#1A1A1A", marginBottom: 20, textAlign: "center" },
  confirmCancelText: { fontSize: 14, color: CINZA, marginTop: 4 },

  modalOverlayCenter: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center", paddingHorizontal: 24 },
  customInfoModalContent: {
    width: "88%", backgroundColor: "#fff", borderRadius: 20, padding: 24, alignItems: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 10, elevation: 5,
  },
  infoIconContainer: { marginBottom: 12 },
  dangerIconContainer: { marginBottom: 12 },
  infoModalTitle: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 8, textAlign: "center" },
  infoModalDescription: { fontSize: 14, color: CINZA, textAlign: "center", lineHeight: 20, marginBottom: 20 },
  primaryModalButton: { backgroundColor: AZUL, paddingVertical: 12, paddingHorizontal: 32, borderRadius: 25, width: "100%", alignItems: "center" },
  primaryModalButtonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },

  actionButtonsRow: { flexDirection: "row", gap: 12, width: "100%" },
  cancelModalButton: { flex: 1, backgroundColor: "#F7F9FC", paddingVertical: 12, borderRadius: 25, alignItems: "center", borderWidth: 1, borderColor: "#E2E8F0" },
  cancelModalButtonText: { color: CINZA, fontSize: 15, fontWeight: "600" },
  dangerModalButton: { flex: 1, backgroundColor: VERMELHO, paddingVertical: 12, borderRadius: 25, alignItems: "center" },
  dangerModalButtonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },
});