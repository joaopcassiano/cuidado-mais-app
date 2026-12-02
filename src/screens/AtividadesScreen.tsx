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

const tipoOptions = [
  { label: "Caminhada", value: "Caminhada" },
  { label: "Alongamento", value: "Alongamento" },
  { label: "Academia", value: "Academia" },
  { label: "Natação", value: "Natação" },
  { label: "Fisioterapia", value: "Fisioterapia" },
  { label: "Yoga", value: "Yoga" },
  { label: "Dança", value: "Dança" },
  { label: "Outro", value: "Outro" },
];

const intensidadeOptions = [
  { label: "Leve", value: "Leve" },
  { label: "Moderada", value: "Moderada" },
  { label: "Intensa", value: "Intensa" },
];

const duracaoHorasOptions = Array.from({ length: 5 }, (_, h) => ({
  label: `${h}h`,
  value: String(h),
}));
const duracaoMinutosOptions = ["00", "15", "30", "45"].map((m) => ({
  label: `${m}min`,
  value: m,
}));

const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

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

interface ActivityItem {
  id: string;
  name: string;
  type: string;
  duration: string;
  intensity: string;
  time: string;
  daysOfWeek: string[];
}

type LogStatus = "completed" | "absent";

function capitalizeFirstLetter(text: string): string {
  if (!text) return "";
  const trimmed = text.trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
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

function getActivityIcon(type: string): keyof typeof Ionicons.glyphMap {
  switch (type?.toLowerCase()) {
    case "caminhada":
      return "walk-outline";
    case "alongamento":
      return "body-outline";
    case "academia":
      return "barbell-outline";
    case "natação":
      return "water-outline";
    case "fisioterapia":
      return "medical-outline";
    case "yoga":
      return "leaf-outline";
    case "dança":
      return "musical-notes-outline";
    default:
      return "fitness-outline";
  }
}

function maskTime(text: string): string {
  const cleaned = text.replace(/\D/g, "").slice(0, 4);
  if (cleaned.length <= 2) return cleaned;
  return `${cleaned.slice(0, 2)}:${cleaned.slice(2, 4)}`;
}

function isValidTime(timeString: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(timeString)) return false;
  const [hours, minutes] = timeString.split(":").map((num) => parseInt(num, 10));
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export default function AtividadesScreen() {
  const navigation = useNavigation<any>();
  const { patientId, refreshNotifications } = usePatient();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [caregivers, setCaregivers] = useState<CaregiverData[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [todayLogs, setTodayLogs] = useState<Record<string, LogStatus>>({});
  const [loading, setLoading] = useState(true);

  // Modais
  const [familyModalVisible, setFamilyModalVisible] = useState(false);
  const [infoModalVisible, setInfoModalVisible] = useState(false);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  // Estados do Modal de Alerta Padronizado

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(infoModalVisible || familyModalVisible || addModalVisible || confirmModalVisible || deleteModalVisible);

  const [selectedActivity, setSelectedActivity] = useState<ActivityItem | null>(null);
  const [deletingActivity, setDeletingActivity] = useState<ActivityItem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Campos do Formulário
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [duracaoHoras, setDuracaoHoras] = useState("0");
  const [duracaoMinutos, setDuracaoMinutos] = useState("30");
  const [intensity, setIntensity] = useState("");
  const [timeInput, setTimeInput] = useState("");
  const [selectedDays, setSelectedDays] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  async function loadData() {
    let pData: PatientData | null = null;
    try {
      // Os três pedidos saem juntos (antes era um depois do outro, mais lento no celular)
      const [patientSnap, snapshot, logsSnapshot] = await Promise.all([
        getDoc(doc(db, "patients", patientId)),
        getDocs(query(collection(db, "activities"), where("patientId", "==", patientId))),
        getDocs(
          query(
            collection(db, "activityLogs"),
            where("patientId", "==", patientId),
            where("date", "==", todayKeyISO())
          )
        ),
      ]);

      if (patientSnap.exists()) {
        pData = patientSnap.data() as PatientData;
        setPatient(pData);
      }

      const list = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as ActivityItem[];
      setActivities(list);

      const logsMap: Record<string, LogStatus> = {};
      logsSnapshot.docs.forEach((d) => {
        const data = d.data();
        logsMap[data.activityId] = data.status;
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
      loadData().catch((e) => logError("Carregar dados (AtividadesScreen)", e));
    }, [patientId])
  );

  function resetForm() {
    setName("");
    setType("");
    setDuracaoHoras("0");
    setDuracaoMinutos("30");
    setIntensity("");
    setTimeInput("");
    setSelectedDays([]);
  }

  function toggleDay(day: string) {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  function handleNameChange(text: string) {
    setName(text);
  }

  async function handleSaveActivity() {
    const missing: string[] = [];
    if (!name.trim()) missing.push("nome");
    if (!type) missing.push("tipo");
    if (!intensity) missing.push("intensidade");
    if (!timeInput) missing.push("horário");
    if (selectedDays.length === 0) missing.push("dias da semana");
    if (missing.length > 0) {
      showAlert("Atenção", `Falta preencher: ${missing.join(", ")}.`);
      return;
    }

    if (!isValidTime(timeInput)) {
      showAlert("Horário inválido", "Por favor, digite um horário válido no formato HH:MM (ex: 10:00).");
      return;
    }

    const hrs = parseInt(duracaoHoras, 10);
    const mins = parseInt(duracaoMinutos, 10);

    if (hrs === 0 && mins === 0) {
      showAlert("Duração inválida", "A duração da atividade deve ser maior que 0 minutos.");
      return;
    }

    let durationText = "";
    if (hrs > 0 && mins > 0) {
      durationText = `${hrs}h ${mins}min`;
    } else if (hrs > 0) {
      durationText = hrs === 1 ? "1 hora" : `${hrs} horas`;
    } else {
      durationText = `${mins} minutos`;
    }

    const formattedActivityName = capitalizeFirstLetter(name);

    setSaving(true);
    try {
      await addDoc(collection(db, "activities"), {
        patientId,
        name: formattedActivityName,
        type,
        duration: durationText,
        intensity,
        time: timeInput,
        daysOfWeek: selectedDays,
        createdAt: serverTimestamp(),
      });
      resetForm();
      setAddModalVisible(false);
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível salvar a atividade. Tente novamente.", e);
      showAlert("Erro", "Não foi possível salvar a atividade. Tente novamente." + errorSuffix(e));
    } finally {
      setSaving(false);
    }
  }

  function handleOpenConfirm(activity: ActivityItem) {
    setSelectedActivity(activity);
    setConfirmModalVisible(true);
  }

  async function handleConfirmStatus(status: LogStatus) {
    if (!selectedActivity) return;
    setConfirming(true);
    try {
      const logId = `${selectedActivity.id}_${todayKeyISO()}`;
      await setDoc(doc(db, "activityLogs", logId), {
        activityId: selectedActivity.id,
        patientId,
        date: todayKeyISO(),
        status,
        confirmedAt: serverTimestamp(),
      });
      setConfirmModalVisible(false);
      setSelectedActivity(null);
      await loadData();
    } catch (e) {
      logError("Não foi possível confirmar. Tente novamente.", e);
      showAlert("Erro", "Não foi possível confirmar. Tente novamente." + errorSuffix(e));
    } finally {
      setConfirming(false);
    }
  }

  function handleOpenDeleteModal(activity: ActivityItem) {
    setDeletingActivity(activity);
    setDeleteModalVisible(true);
  }

  async function confirmDeleteActivity() {
    if (!deletingActivity) return;
    const actId = deletingActivity.id;
    setDeleteModalVisible(false);
    setDeletingId(actId);

    try {
      await deleteDoc(doc(db, "activities", actId));
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível apagar a atividade. Tente novamente.", e);
      showAlert("Erro", "Não foi possível apagar a atividade. Tente novamente." + errorSuffix(e));
    } finally {
      setDeletingId(null);
      setDeletingActivity(null);
    }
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

  // Em ordem de horário (09:00 antes de 16:00)
  const byTime = (a: ActivityItem, b: ActivityItem) => (a.time || "").localeCompare(b.time || "");
  const todayActivities = activities.filter((a) => (a.daysOfWeek ?? []).includes(todayWeekday())).sort(byTime);
  const otherDaysActivities = activities.filter((a) => !(a.daysOfWeek ?? []).includes(todayWeekday())).sort(byTime);
  const sortDays = (days: string[] = []) =>
    [...days].sort((a, b) => DIAS_SEMANA.indexOf(a) - DIAS_SEMANA.indexOf(b));
  const concluidas = todayActivities.filter((a) => todayLogs[a.id] === "completed").length;
  const ausentes = todayActivities.filter((a) => todayLogs[a.id] === "absent").length;
  const pendentes = todayActivities.length - concluidas - ausentes;
  const total = todayActivities.length;

  return (
    <ScrollView style={styles.scrollWrapper} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate("Início")}>
          <Ionicons name="chevron-back" size={22} color={AZUL} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={styles.title}>Atividades Físicas</Text>
          <Text style={styles.subtitle}>Acompanhe seus movimentos</Text>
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
              {age !== null ? `${age} anos` : ""} {age !== null && formattedDate ? "· " : ""}{formattedDate}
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

      {/* Resumo de Hoje */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryHeaderRow}>
          <Text style={styles.summaryTitle}>Resumo de hoje</Text>
          <View style={styles.summaryDoneBadge}>
            <Text style={styles.summaryDoneBadgeText}>{concluidas} de {total} concluídas</Text>
          </View>
        </View>

        <View style={styles.summaryStatsRow}>
          <View style={[styles.summaryStatCard, { backgroundColor: "#E3F6E9" }]}>
            <Ionicons name="checkmark-circle" size={20} color={VERDE} />
            <Text style={styles.summaryStatNumber}>{concluidas}</Text>
            <Text style={styles.summaryStatLabel}>Concluída</Text>
          </View>

          <View style={[styles.summaryStatCard, { backgroundColor: "#FDECEC" }]}>
            <Ionicons name="close-circle" size={20} color={VERMELHO} />
            <Text style={styles.summaryStatNumber}>{ausentes}</Text>
            <Text style={styles.summaryStatLabel}>Ausente</Text>
          </View>

          <View style={[styles.summaryStatCard, { backgroundColor: "#FFF4E5" }]}>
            <Ionicons name="time" size={20} color={LARANJA} />
            <Text style={styles.summaryStatNumber}>{pendentes}</Text>
            <Text style={styles.summaryStatLabel}>Pendente</Text>
          </View>

          <View style={[styles.summaryStatCard, { backgroundColor: "#EAF1FF" }]}>
            <Ionicons name="barbell-outline" size={20} color={AZUL} />
            <Text style={styles.summaryStatNumber}>{total}</Text>
            <Text style={styles.summaryStatLabel}>Total</Text>
          </View>
        </View>

        <View style={styles.blueNoticeBox}>
          <Ionicons name="fitness" size={24} color={AZUL} />
          <Text style={styles.blueNoticeText}>
            Mexer o corpo todos os dias traz mais disposição, melhora o humor e a qualidade de vida.
          </Text>
        </View>
      </View>

      {/* Seção das Atividades */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionLabel}>Atividades de hoje</Text>
        <TouchableOpacity style={styles.addPillButton} onPress={() => setAddModalVisible(true)}>
          <Ionicons name="add" size={16} color={AZUL} />
          <Text style={styles.addPillButtonText}>Adicionar atividade</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.listCard}>
        {todayActivities.length === 0 ? (
          <Text style={styles.emptyText}>Nenhuma atividade cadastrada para hoje.</Text>
        ) : (
          todayActivities.map((activity) => {
            const status = todayLogs[activity.id];
            const iconName = getActivityIcon(activity.type);

            return (
              <View key={activity.id} style={styles.activityRow}>
                <TouchableOpacity 
                  style={styles.activityContentWrapper}
                  onPress={() => handleOpenConfirm(activity)}
                >
                  <View style={styles.activityIconCircle}>
                    <Ionicons name={iconName} size={22} color={AZUL_ESCURO} />
                  </View>
                  <View style={styles.activityTextWrapper}>
                    <Text style={styles.activityName}>{activity.name}</Text>
                    <Text style={styles.activitySubtitle}>{activity.duration}</Text>
                  </View>

                  {status === "completed" ? (
                    <View style={[styles.statusBadge, { backgroundColor: "#E3F6E9" }]}>
                      <Ionicons name="checkmark" size={14} color={VERDE} />
                      <Text style={[styles.statusBadgeText, { color: VERDE }]}>Concluída</Text>
                    </View>
                  ) : status === "absent" ? (
                    <View style={[styles.statusBadge, { backgroundColor: "#FDECEC" }]}>
                      <Ionicons name="close" size={14} color={VERMELHO} />
                      <Text style={[styles.statusBadgeText, { color: VERMELHO }]}>Ausente</Text>
                    </View>
                  ) : (
                    <View style={[styles.statusBadge, { backgroundColor: "#EAF1FF" }]}>
                      <Ionicons name="time-outline" size={14} color={AZUL} />
                      <Text style={[styles.statusBadgeText, { color: AZUL }]}>{activity.time}</Text>
                      <Ionicons name="chevron-forward" size={14} color={AZUL} />
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity 
                  style={styles.deleteButton} 
                  onPress={() => handleOpenDeleteModal(activity)}
                  disabled={deletingId === activity.id}
                >
                  {deletingId === activity.id ? (
                    <ActivityIndicator size="small" color={VERMELHO} />
                  ) : (
                    <Ionicons name="trash-outline" size={18} color={VERMELHO} />
                  )}
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </View>

      {/* Atividades cadastradas para outros dias da semana */}
      {otherDaysActivities.length > 0 && (
        <>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>Outros dias</Text>
          </View>
          <View style={styles.listCard}>
            {otherDaysActivities.map((activity) => (
              <View key={activity.id} style={styles.activityRow}>
                <View style={styles.activityContentWrapper}>
                  <View style={styles.activityIconCircle}>
                    <Ionicons name={getActivityIcon(activity.type)} size={22} color={AZUL_ESCURO} />
                  </View>
                  <View style={styles.activityTextWrapper}>
                    <Text style={styles.activityName}>{activity.name}</Text>
                    <Text style={styles.activitySubtitle}>
                      {activity.duration} · {activity.time} · {sortDays(activity.daysOfWeek).join(", ")}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.deleteButton}
                  onPress={() => handleOpenDeleteModal(activity)}
                  disabled={deletingId === activity.id}
                >
                  {deletingId === activity.id ? (
                    <ActivityIndicator size="small" color={VERMELHO} />
                  ) : (
                    <Ionicons name="trash-outline" size={18} color={VERMELHO} />
                  )}
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Card de Aviso "Importante" */}
      <View style={styles.importantNoticeCard}>
        <Ionicons name="shield-checkmark-outline" size={32} color={VERDE} />
        <View style={styles.importantNoticeTextWrapper}>
          <Text style={styles.importantNoticeTitle}>Importante</Text>
          <Text style={styles.importantNoticeText}>
            Mantenha as atividades sempre atualizadas.{"\n"}Em caso de dúvidas, consulte um profissional de saúde.
          </Text>
        </View>
      </View>

      {/* Modal — Informações da tela ("i") */}
      <Modal visible={infoModalVisible} animationType="fade" transparent onRequestClose={() => setInfoModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.infoIconContainer}>
              <Ionicons name="information-circle" size={48} color={AZUL} />
            </View>
            <Text style={styles.infoModalTitle}>Atividades Físicas</Text>
            <Text style={styles.infoModalDescription}>
              Acompanhe e gerencie as rotinas de exercícios diários do idoso para garantir mais saúde, estabilidade e bem-estar.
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

      {/* Modal — Familiares Conectados */}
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

      {/* Modal — Adicionar Atividade */}
      <Modal visible={addModalVisible} animationType="fade" transparent onRequestClose={() => setAddModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCentered}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setAddModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Adicionar atividade</Text>
                <TouchableOpacity onPress={() => setAddModalVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Nome da atividade</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="walk-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Caminhada leve"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={name}
                  onChangeText={handleNameChange}
                />
              </View>

              <Text style={styles.fieldLabel}>Tipo de atividade</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="fitness-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <Dropdown
                  style={styles.dropdown}
                  placeholderStyle={styles.dropdownPlaceholder}
                  selectedTextStyle={styles.dropdownText}
                  data={tipoOptions}
                  labelField="label"
                  valueField="value"
                  placeholder="Selecione o tipo"
                  value={type}
                  onChange={(item) => setType(item.value)}
                />
              </View>

              <Text style={styles.fieldLabel}>Duração</Text>
              <View style={styles.timeRow}>
                <View style={[styles.inputContainer, styles.timeInputContainer]}>
                  <Ionicons name="hourglass-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                  <Dropdown
                    style={styles.dropdown}
                    placeholderStyle={styles.dropdownPlaceholder}
                    selectedTextStyle={styles.dropdownText}
                    data={duracaoHorasOptions}
                    labelField="label"
                    valueField="value"
                    placeholder="Hora"
                    value={duracaoHoras}
                    onChange={(item) => setDuracaoHoras(item.value)}
                  />
                </View>
                <Text style={styles.timeSeparator}>:</Text>
                <View style={[styles.inputContainer, styles.timeInputContainer]}>
                  <Dropdown
                    style={styles.dropdown}
                    placeholderStyle={styles.dropdownPlaceholder}
                    selectedTextStyle={styles.dropdownText}
                    data={duracaoMinutosOptions}
                    labelField="label"
                    valueField="value"
                    placeholder="Minuto"
                    value={duracaoMinutos}
                    onChange={(item) => setDuracaoMinutos(item.value)}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Intensidade</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="pulse-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <Dropdown
                  style={styles.dropdown}
                  placeholderStyle={styles.dropdownPlaceholder}
                  selectedTextStyle={styles.dropdownText}
                  data={intensidadeOptions}
                  labelField="label"
                  valueField="value"
                  placeholder="Selecione a intensidade"
                  value={intensity}
                  onChange={(item) => setIntensity(item.value)}
                />
              </View>

              <Text style={styles.fieldLabel}>Horário</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="time-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="10:00"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  keyboardType="numeric"
                  maxLength={5}
                  value={timeInput}
                  onChangeText={(text) => setTimeInput(maskTime(text))}
                />
              </View>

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

              <TouchableOpacity style={styles.formButton} onPress={handleSaveActivity} disabled={saving}>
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

      {/* Modal — Confirmar Presença/Ausência */}
      <Modal visible={confirmModalVisible} animationType="fade" transparent onRequestClose={() => setConfirmModalVisible(false)}>
        <View style={styles.modalOverlayCentered}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setConfirmModalVisible(false)} />
          <View style={styles.confirmModalContent}>
            <Text style={styles.modalTitle}>{selectedActivity?.name}</Text>
            <Text style={styles.confirmSubtitle}>
              {selectedActivity?.duration} · {selectedActivity?.time}
            </Text>
            <Text style={styles.confirmQuestion}>O idoso realizou essa atividade hoje?</Text>

            <TouchableOpacity
              style={[styles.formButton, { backgroundColor: VERDE }]}
              onPress={() => handleConfirmStatus("completed")}
              disabled={confirming}
            >
              {confirming ? <ActivityIndicator color="#fff" /> : (
                <View style={styles.formButtonContent}>
                  <Ionicons name="checkmark-circle" size={18} color="#fff" />
                  <Text style={styles.formButtonText}>Confirmar presença</Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.formButton, { backgroundColor: VERMELHO }]}
              onPress={() => handleConfirmStatus("absent")}
              disabled={confirming}
            >
              <View style={styles.formButtonContent}>
                <Ionicons name="close-circle" size={18} color="#fff" />
                <Text style={styles.formButtonText}>Confirmar ausência</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setConfirmModalVisible(false)}>
              <Text style={styles.confirmCancelText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal Padronizado — Confirmação de Remoção de Atividade */}
      <Modal
        visible={deleteModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setDeleteModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.dangerIconContainer}>
              <Ionicons name="alert-circle" size={48} color={VERMELHO} />
            </View>
            <Text style={styles.infoModalTitle}>Remover atividade</Text>
            <Text style={styles.infoModalDescription}>
              Tem certeza que deseja remover a atividade{" "}
              <Text style={{ fontWeight: "700", color: "#1A1A1A" }}>{deletingActivity?.name}</Text>?
            </Text>

            <View style={styles.actionButtonsRow}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setDeleteModalVisible(false)}
              >
                <Text style={styles.cancelModalButtonText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.dangerModalButton}
                onPress={confirmDeleteActivity}
              >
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
    borderRadius: 16, padding: 14, marginBottom: 24,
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

  summaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "#EEF2F6",
  },
  summaryHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  summaryTitle: { fontSize: 16, fontWeight: "700", color: AZUL_ESCURO },
  summaryDoneBadge: { backgroundColor: "#E3F6E9", borderRadius: 20, paddingVertical: 4, paddingHorizontal: 12 },
  summaryDoneBadgeText: { fontSize: 11, fontWeight: "700", color: VERDE },
  summaryStatsRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  summaryStatCard: { flex: 1, alignItems: "center", borderRadius: 14, paddingVertical: 12, gap: 2 },
  summaryStatNumber: { fontSize: 18, fontWeight: "700", color: "#1A1A1A" },
  summaryStatLabel: { fontSize: 10, color: CINZA, fontWeight: "600" },

  blueNoticeBox: {
    flexDirection: "row",
    backgroundColor: "#F2F6FF",
    borderRadius: 14,
    padding: 14,
    alignItems: "center",
    gap: 12,
  },
  blueNoticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: AZUL,
    lineHeight: 18,
  },

  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionLabel: { fontSize: 16, fontWeight: "700", color: AZUL_ESCURO },
  addPillButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EAF1FF",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  addPillButtonText: { fontSize: 12, fontWeight: "600", color: AZUL },

  listCard: { marginBottom: 20 },
  emptyText: { fontSize: 13, color: CINZA, textAlign: "center", marginVertical: 12 },
  activityRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F7F9FC",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#EAF1FF",
  },
  activityContentWrapper: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  activityIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  activityTextWrapper: { flex: 1 },
  activityName: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO },
  activitySubtitle: { fontSize: 12, color: CINZA, marginTop: 2 },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 12 },
  statusBadgeText: { fontSize: 12, fontWeight: "700" },
  deleteButton: { padding: 6, marginLeft: 6 },

  importantNoticeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "#EAF6EE",
    borderRadius: 16,
    padding: 16,
    marginTop: 4,
    marginBottom: 10,
  },
  importantNoticeTextWrapper: {
    flex: 1,
  },
  importantNoticeTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: VERDE,
    marginBottom: 4,
  },
  importantNoticeText: {
    fontSize: 12,
    fontWeight: "600",
    color: AZUL,
    lineHeight: 18,
  },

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
  dropdown: { flex: 1, height: "100%" },
  dropdownPlaceholder: { color: CINZA_PLACEHOLDER, fontSize: 15 },
  dropdownText: { color: "#1A1A1A", fontSize: 15 },

  timeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  timeInputContainer: { flex: 1 },
  timeSeparator: { fontSize: 16, fontWeight: "700", color: CINZA, marginBottom: 14 },

  daysGridContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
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

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center", marginBottom: 12, width: "100%" },
  formButtonContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

  confirmModalContent: { width: "85%", backgroundColor: "#fff", borderRadius: 20, padding: 24, alignItems: "center" },
  confirmSubtitle: { fontSize: 13, color: CINZA, marginBottom: 16 },
  confirmQuestion: { fontSize: 14, fontWeight: "600", color: "#1A1A1A", marginBottom: 20, textAlign: "center" },
  confirmCancelText: { fontSize: 14, color: CINZA, marginTop: 4 },

  modalOverlayCenter: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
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
  infoIconContainer: { marginBottom: 12 },
  dangerIconContainer: { marginBottom: 12 },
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