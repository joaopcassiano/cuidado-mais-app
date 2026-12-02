import React, { useState, useCallback } from "react";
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
  Share,
  Linking,
} from "react-native";
import Modal from "../components/FramedModal";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import { Dropdown } from "react-native-element-dropdown";
import * as Clipboard from "expo-clipboard";
import {
  doc,
  getDoc,
  addDoc,
  collection,
  updateDoc,
  arrayUnion,
  query,
  where,
  getDocs,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import { logError, errorSuffix } from "../utils/errors";
import { ensureAccessCode, findPatientIdByCode } from "../utils/accessCodes";
import { resetToRoot } from "../utils/navigation";
import { usePatient } from "../context/PatientContext";
import { generateAccessCode } from "../utils/generateAccessCode";
import { todayKeyISO, todayKeyBR, todayWeekday } from "../utils/dateKeys";
import { useNavigation, useFocusEffect } from "@react-navigation/native";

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

const genderOptions = [
  { label: "Outro", value: "Outro" },
  { label: "Feminino", value: "Feminino" },
  { label: "Masculino", value: "Masculino" },
];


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

interface ActivityDoc {
  id: string;
  name?: string;
  time?: string;
  daysOfWeek?: string[];
  [key: string]: any;
}

interface MedicationDoc {
  id: string;
  name: string;
  times?: string[];
  daysOfWeek?: string[];
  status?: string;
  [key: string]: any;
}

interface ConsultationDoc {
  id: string;
  name?: string;
  specialty?: string;
  date?: string;
  time?: string;
  status?: string;
  [key: string]: any;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  type: "med" | "act" | "consult";
}

function getFirstName(fullName: string): string {
  if (!fullName) return "";
  return fullName.trim().split(" ")[0];
}

function capitalizeName(text: string): string {
  return text
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function maskDate(value: string): string {
  const cleaned = value.replace(/\D/g, "").slice(0, 8);
  if (cleaned.length <= 2) return cleaned;
  if (cleaned.length <= 4) return `${cleaned.slice(0, 2)}/${cleaned.slice(2)}`;
  return `${cleaned.slice(0, 2)}/${cleaned.slice(2, 4)}/${cleaned.slice(4, 8)}`;
}

function isValidDate(dateString: string): boolean {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dateString)) return false;

  const [dayStr, monthStr, yearStr] = dateString.split("/");
  const day = parseInt(dayStr, 10);
  const month = parseInt(monthStr, 10);
  const year = parseInt(yearStr, 10);

  const currentYear = new Date().getFullYear();
  if (year < 1900 || year > currentYear) return false;
  if (month < 1 || month > 12) return false;

  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date <= new Date()
  );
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

function parseToComparableDate(dateStr?: string, timeStr?: string): Date {
  if (!dateStr) return new Date(8640000000000000);
  let year = 1970;
  let month = 0;
  let day = 1;

  if (dateStr.includes("/")) {
    const [d, m, y] = dateStr.split("/").map(Number);
    day = d;
    month = m - 1;
    year = y;
  } else if (dateStr.includes("-")) {
    const [y, m, d] = dateStr.split("-").map(Number);
    year = y;
    month = m - 1;
    day = d;
  }

  let hours = 0;
  let minutes = 0;
  if (timeStr && timeStr.includes(":")) {
    const [h, min] = timeStr.split(":").map(Number);
    hours = h;
    minutes = min;
  }

  return new Date(year, month, day, hours, minutes);
}

function agoraHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const { patientId, patientIds, setPatientId, addPatientId, removePatientId } = usePatient();
  const [patient, setPatient] = useState<PatientData | null>(null);
  const [caregivers, setCaregivers] = useState<CaregiverData[]>([]);
  const [caregiverName, setCaregiverName] = useState("");
  const [allPatients, setAllPatients] = useState<{ id: string; name: string; avatarId: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const [nextActivityText, setNextActivityText] = useState("Nenhuma cadastrada");
  const [activityStatusText, setActiveStatusText] = useState("0 cadastradas");

  const [nextMedicationText, setNextMedicationText] = useState("Nenhum cadastrado");
  const [medicationStatusText, setMedicationStatusText] = useState("0 cadastrados");

  const [nextConsultationText, setNextConsultationText] = useState("Nenhuma cadastrada");
  const [consultationStatusText, setConsultationStatusText] = useState("0 cadastradas");

  // Notificações
  const [notificationsList, setNotificationsList] = useState<NotificationItem[]>([]);
  const [notificationsModalVisible, setNotificationsModalVisible] = useState(false);

  const [familyModalVisible, setFamilyModalVisible] = useState(false);
  const [helpModalVisible, setHelpModalVisible] = useState(false);
  const [patientSwitcherVisible, setPatientSwitcherVisible] = useState(false);
  const [addPatientModalVisible, setAddPatientModalVisible] = useState(false);
  const [joinCodeModalVisible, setJoinCodeModalVisible] = useState(false);

  const [successModalVisible, setSuccessModalVisible] = useState(false);
  const [successName, setSuccessName] = useState("");
  const [successAccessCode, setSuccessAccessCode] = useState("");
  const [successAvatarId, setSuccessAvatarId] = useState("");
  const [successWasJoin, setSuccessWasJoin] = useState(false);

  const [newName, setNewName] = useState("");
  const [newBirthDate, setNewBirthDate] = useState("");
  const [newGender, setNewGender] = useState("");
  const [newAvatarId, setNewAvatarId] = useState("");
  const [savingNewPatient, setSavingNewPatient] = useState(false);

  const [joinCode, setJoinCode] = useState("");
  const [joiningPatient, setJoiningPatient] = useState(false);

  // Estados do Modal de Alerta Padronizado

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(helpModalVisible || notificationsModalVisible || familyModalVisible || patientSwitcherVisible || addPatientModalVisible || joinCodeModalVisible || successModalVisible);

  // Confirma se o cuidador ainda acompanha o idoso (pela lista de vínculos dele).
  // Só devolve false com certeza; em caso de dúvida (erro de rede etc.) lança o erro.
  async function stillCaregiverOf(id: string): Promise<boolean> {
    const uid = auth.currentUser?.uid;
    if (!uid) return true;
    const mine = await getDocs(
      query(collection(db, "patients"), where("caregiverIds", "array-contains", uid))
    );
    return mine.docs.some((d) => d.id === id);
  }

  // Foi removido deste idoso por outro cuidador: tira o idoso da lista
  function handleAccessLost() {
    const remaining = removePatientId(patientId);
    if (remaining.length === 0) {
      // Não acompanha mais ninguém: vai para "criar perfil / entrar com código"
      resetToRoot(navigation, "SignUp");
    } else {
      showAlert(
        "Acesso removido",
        "Você não acompanha mais um dos idosos. Mostrando o próximo da sua lista.",
        "information-circle",
        AZUL
      );
    }
  }

  async function loadPatientData() {
    try {
      let snapshot;
      try {
        snapshot = await getDoc(doc(db, "patients", patientId));
      } catch (e: any) {
        // Sem permissão para ler: provavelmente foi removido. Confirma antes de agir.
        if (e?.code === "permission-denied" && !(await stillCaregiverOf(patientId))) {
          handleAccessLost();
          return;
        }
        throw e;
      }
      const uid = auth.currentUser?.uid;
      const ids: string[] = snapshot.exists() ? (snapshot.data() as any).caregiverIds ?? [] : [];
      if (uid && !ids.includes(uid) && !(await stillCaregiverOf(patientId))) {
        handleAccessLost();
        return;
      }

      if (snapshot.exists()) {
        const data = snapshot.data() as PatientData;
        setPatient(data);
        // Idosos criados antes desta versão ganham o registro do código aqui
        ensureAccessCode(patientId, (data as any).accessCode);

        const caregiverDocs = await Promise.all(
          (data.caregiverIds ?? []).map((id) => getDoc(doc(db, "caregivers", id)))
        );
        const caregiversList = caregiverDocs
          .filter((d) => d.exists())
          .map((d) => ({
            id: d.id,
            name: (d.data() as any).name,
            vinculo: (d.data() as any).vinculo,
          }));
        setCaregivers(caregiversList);

        const currentUid = auth.currentUser?.uid;
        if (currentUid) {
          const currentCaregiverDoc = await getDoc(doc(db, "caregivers", currentUid));
          if (currentCaregiverDoc.exists()) {
            setCaregiverName((currentCaregiverDoc.data() as any).name);
          }
        }

        // Um idoso sem acesso não pode derrubar a lista inteira
        const otherPatientDocs = await Promise.all(
          patientIds.map((id) => getDoc(doc(db, "patients", id)).catch(() => null))
        );
        const otherPatientsList = otherPatientDocs
          .filter((d): d is NonNullable<typeof d> => !!d && d.exists())
          .map((d) => ({
            id: d.id,
            name: (d.data() as any).name,
            avatarId: (d.data() as any).avatarId,
          }));
        setAllPatients(otherPatientsList);

        await loadRealSummaryData(patientId);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadRealSummaryData(currentPatientId: string) {
    try {
      const horaAtual = agoraHHMM();
      const agoraDate = new Date();
      const notifs: NotificationItem[] = [];

      // 1. ATIVIDADES
      const actQuery = query(collection(db, "activities"), where("patientId", "==", currentPatientId));
      const actSnap = await getDocs(actQuery);
      const allRegisteredActs: ActivityDoc[] = actSnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) } as ActivityDoc));
      const todayActs = allRegisteredActs.filter((a) => !a.daysOfWeek || a.daysOfWeek.includes(todayWeekday()));

      const actLogsQuery = query(
        collection(db, "activityLogs"),
        where("patientId", "==", currentPatientId),
        where("date", "in", [todayKeyISO(), todayKeyBR()])
      );
      const actLogsSnap = await getDocs(actLogsQuery);
      const actLogs = actLogsSnap.docs.map((d) => d.data());
      const doneActIds = new Set(
        actLogs
          .filter((l: any) => l.status === "done" || l.status === "completed" || !l.status)
          .map((l: any) => l.activityId)
      );

      const pendingActs = todayActs.filter((a) => !doneActIds.has(a.id));

      // Lista de notificações: só atividades de hoje ainda sem registro (nem concluída, nem ausente)
      const loggedActIds = new Set(actLogs.map((l: any) => l.activityId));
      todayActs.filter((a) => !loggedActIds.has(a.id)).forEach((act) => {
        notifs.push({
          id: `act_${act.id}_${act.time}`,
          title: "Atividade Física",
          message: `${act.name || "Exercício"} às ${act.time || "horário previsto"}`,
          time: act.time || "Hoje",
          type: "act",
        });
      });

      if (allRegisteredActs.length === 0) {
        setNextActivityText("Nenhuma cadastrada");
        setActiveStatusText("0 cadastradas");
      } else if (todayActs.length === 0) {
        setNextActivityText("Nenhuma hoje");
        setActiveStatusText("0 pendentes");
      } else if (pendingActs.length === 0) {
        setNextActivityText("Tudo concluído!");
        setActiveStatusText("0 pendentes");
      } else {
        setActiveStatusText(`${pendingActs.length} pendente${pendingActs.length === 1 ? "" : "s"}`);
        const nextPendingAct =
          pendingActs.filter((a) => a.time && a.time >= horaAtual).sort((a, b) => (a.time || "").localeCompare(b.time || ""))[0] ||
          pendingActs.sort((a, b) => (a.time || "").localeCompare(b.time || ""))[0];
        setNextActivityText(`${nextPendingAct.name || "Atividade"} às ${nextPendingAct.time || "12:00"}`);
      }

      // 2. MEDICAMENTOS
      const medQuery = query(collection(db, "medications"), where("patientId", "==", currentPatientId), where("status", "==", "active"));
      const medSnap = await getDocs(medQuery);
      const activeMeds: MedicationDoc[] = medSnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) } as MedicationDoc));

      const medLogsQuery = query(
        collection(db, "medicationLogs"),
        where("patientId", "==", currentPatientId),
        where("date", "in", [todayKeyISO(), todayKeyBR()])
      );
      const medLogsSnap = await getDocs(medLogsQuery);
      const medLogs = medLogsSnap.docs.map((d) => d.data());
      const loggedKeys = new Set(medLogs.map((l: any) => `${l.medicationId}_${l.time}`));

      const todayDoses = activeMeds
        .filter((m) => !m.daysOfWeek || m.daysOfWeek.includes(todayWeekday()))
        .flatMap((m) => (m.times || []).map((t: string) => ({ medicationId: m.id, time: t, name: m.name })));

      // Lista de notificações: só doses de hoje ainda sem registro (nem tomada, nem não tomada)
      todayDoses.filter((d) => !loggedKeys.has(`${d.medicationId}_${d.time}`)).forEach((dose) => {
        notifs.push({
          id: `med_${dose.medicationId}_${dose.time}`,
          title: "Medicamento",
          message: `Dose de ${dose.name} às ${dose.time}`,
          time: dose.time,
          type: "med",
        });
      });

      const pendingDoses = todayDoses.filter((d) => !loggedKeys.has(`${d.medicationId}_${d.time}`));

      if (activeMeds.length === 0) {
        setNextMedicationText("Nenhum cadastrado");
        setMedicationStatusText("0 cadastrados");
      } else if (todayDoses.length === 0) {
        setNextMedicationText("Nenhum hoje");
        setMedicationStatusText("0 pendentes");
      } else if (pendingDoses.length === 0) {
        setNextMedicationText("Todos tomados!");
        setMedicationStatusText("0 pendentes");
      } else {
        setMedicationStatusText(`${pendingDoses.length} pendente${pendingDoses.length === 1 ? "" : "s"}`);
        const nextPendingMed =
          pendingDoses.filter((d) => d.time >= horaAtual).sort((a, b) => a.time.localeCompare(b.time))[0] ||
          pendingDoses.sort((a, b) => a.time.localeCompare(b.time))[0];
        setNextMedicationText(`${nextPendingMed.name} às ${nextPendingMed.time}`);
      }

      // 3. CONSULTAS
      const consQuery = query(
        collection(db, "consultations"),
        where("patientId", "==", currentPatientId),
        where("status", "==", "scheduled")
      );
      const consSnap = await getDocs(consQuery);
      const allScheduledConsults: ConsultationDoc[] = consSnap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as object) } as ConsultationDoc)
      );

      allScheduledConsults.forEach((c) => {
        const consName = c.name || c.specialty || "Consulta";
        const consDateFormatted = formatDisplayDate(c.date || "");
        notifs.push({
          id: `consult_${c.id}`,
          title: "Consulta Médica",
          message: `${consName} agendada para ${consDateFormatted} às ${c.time || ""}`,
          time: c.time || "Agendada",
          type: "consult",
        });
      });

      // Ordena notificações por horário
      notifs.sort((a, b) => a.time.localeCompare(b.time));
      setNotificationsList(notifs);

      if (allScheduledConsults.length === 0) {
        setNextConsultationText("Nenhuma cadastrada");
        setConsultationStatusText("0 cadastradas");
      } else {
        setConsultationStatusText(`${allScheduledConsults.length} agendada${allScheduledConsults.length === 1 ? "" : "s"}`);

        const sortedConsults = allScheduledConsults.sort((a, b) => {
          const dateA = parseToComparableDate(a.date, a.time);
          const dateB = parseToComparableDate(b.date, b.time);
          return dateA.getTime() - dateB.getTime();
        });

        const nextUpcomingCons =
          sortedConsults.find((c) => parseToComparableDate(c.date, c.time) >= agoraDate) ||
          sortedConsults[0];

        const consName = nextUpcomingCons.name || nextUpcomingCons.specialty || "Consulta";
        const consDateFormatted = formatDisplayDate(nextUpcomingCons.date || "");
        const isToday =
          nextUpcomingCons.date === todayKeyISO() ||
          nextUpcomingCons.date === todayKeyBR() ||
          consDateFormatted === todayKeyBR();

        if (isToday) {
          setNextConsultationText(`${consName} às ${nextUpcomingCons.time || ""}`);
        } else {
          // Data curta (dd/mm) para caber no cartão junto com o horário
          const shortDate = consDateFormatted.split("/").slice(0, 2).join("/");
          setNextConsultationText(`${consName}\n${shortDate} às ${nextUpcomingCons.time || ""}`);
        }
      }
    } catch {
      // Falha silenciosa
    }
  }

  // Recarrega os dados sempre que a tela ganha foco
  useFocusEffect(
    useCallback(() => {
      loadPatientData().catch((e) => logError("Carregar dados (HomeScreen)", e));
    }, [patientId])
  );

  function resetAddPatientForm() {
    setNewName("");
    setNewBirthDate("");
    setNewGender("");
    setNewAvatarId("");
  }

  function handleNameChange(text: string) {
    const formattedName = capitalizeName(text);
    setNewName(formattedName);
  }

  function handleBirthDateChange(text: string) {
    const masked = maskDate(text);
    setNewBirthDate(masked);
  }

  async function handleCreateNewPatient() {
    if (!newName || !newBirthDate || !newGender || !newAvatarId) {
      showAlert("Atenção", "Preencha nome, data de nascimento, gênero e escolha um avatar.");
      return;
    }

    if (!isValidDate(newBirthDate)) {
      showAlert("Data inválida", "Informe uma data de nascimento real no formato DD/MM/AAAA.");
      return;
    }

    const currentUid = auth.currentUser?.uid;
    if (!currentUid) return;

    setSavingNewPatient(true);
    try {
      const accessCode = generateAccessCode();
      const formattedPatientName = capitalizeName(newName.trim());

      const newPatientRef = await addDoc(collection(db, "patients"), {
        name: formattedPatientName,
        birthDate: newBirthDate,
        gender: newGender,
        avatarId: newAvatarId,
        accessCode,
        caregiverIds: [currentUid],
        createdAt: serverTimestamp(),
      });
      // Registra o código para outros cuidadores poderem entrar com ele
      await ensureAccessCode(newPatientRef.id, accessCode);

      addPatientId(newPatientRef.id);
      resetAddPatientForm();
      setAddPatientModalVisible(false);
      setPatientSwitcherVisible(false);

      setSuccessName(formattedPatientName);
      setSuccessAccessCode(accessCode);
      setSuccessAvatarId(newAvatarId);
      setSuccessWasJoin(false);
      // No iOS, abrir um Modal enquanto outro ainda fecha faz o novo não aparecer
      setTimeout(() => setSuccessModalVisible(true), 450);
    } catch (error) {
      logError("Criar perfil", error);
      showAlert("Erro", "Não foi possível criar o perfil. Tente novamente." + errorSuffix(error));
    } finally {
      setSavingNewPatient(false);
    }
  }

  async function handleJoinWithCode() {
    if (!joinCode) {
      showAlert("Atenção", "Digite o código de acesso.");
      return;
    }
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) return;

    setJoiningPatient(true);
    try {
      const foundId = await findPatientIdByCode(joinCode);

      if (!foundId) {
        showAlert("Código não encontrado", "Confira o código de acesso e tente novamente.");
        setJoiningPatient(false);
        return;
      }

      // Entra como cuidador primeiro; só então pode ler os dados do idoso
      await updateDoc(doc(db, "patients", foundId), {
        caregiverIds: arrayUnion(currentUid),
      });
      const foundData: any = (await getDoc(doc(db, "patients", foundId))).data() ?? {};

      addPatientId(foundId);
      setJoinCode("");
      setJoinCodeModalVisible(false);
      setPatientSwitcherVisible(false);

      setSuccessName(foundData.name);
      setSuccessAccessCode(foundData.accessCode);
      setSuccessAvatarId(foundData.avatarId);
      setSuccessWasJoin(true);
      setTimeout(() => setSuccessModalVisible(true), 450);
    } catch (error) {
      logError("Vincular perfil", error);
      showAlert("Erro", "Não foi possível vincular o perfil. Tente novamente." + errorSuffix(error));
    } finally {
      setJoiningPatient(false);
    }
  }

  async function handleCopySuccessCode() {
    await Clipboard.setStringAsync(successAccessCode);
    showAlert("Copiado!", "O código de acesso foi copiado.", "copy-outline", AZUL);
  }

  async function handleShareWhatsApp() {
    const message = `Você foi convidado a acompanhar ${successName} no Cuidado+. Use o código de acesso: ${successAccessCode}`;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;

    try {
      await Linking.openURL(url);
    } catch (error) {
      showAlert("Atenção", "Não foi possível abrir o WhatsApp neste dispositivo.");
    }
  }

  async function handleShareMore() {
    await Share.share({
      message: `Você foi convidado a acompanhar ${successName} no Cuidado+. Use o código de acesso: ${successAccessCode}`,
    });
  }

  function navigateToTab(tabName: string) {
    const parent = navigation.getParent();
    if (parent) {
      parent.navigate(tabName);
    } else {
      navigation.navigate(tabName);
    }
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  if (!patient) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>Não foi possível carregar os dados do idoso.</Text>
      </View>
    );
  }

  const age = calculateAgeFromFormattedDate(patient.birthDate);
  const formattedDate = formatDisplayDate(patient.birthDate);
  const familiaresCount = patient.caregiverIds?.length ?? 0;
  const firstName = getFirstName(caregiverName);

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setHelpModalVisible(true)}>
          <Ionicons name="help-circle-outline" size={26} color={AZUL} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={styles.greeting}>Olá, {firstName}! 👋</Text>
          <Text style={styles.headerSubtitle}>Bem vindo(a) ao Cuidado+</Text>
        </View>
        <TouchableOpacity
          style={styles.notificationIconButton}
          onPress={() => setNotificationsModalVisible(true)}
        >
          <Ionicons name="notifications-outline" size={24} color="#1A1A1A" />
          {notificationsList.length > 0 && (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationBadgeText}>
                {notificationsList.length > 9 ? "9+" : notificationsList.length}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Card do idoso */}
      <View style={styles.patientCard}>
        <Image source={AVATARS[patient.avatarId]} style={styles.patientAvatar} />
        <View style={styles.patientInfo}>
          <TouchableOpacity style={styles.patientNameRow} onPress={() => setPatientSwitcherVisible(true)}>
            <Text style={styles.patientName}>{patient.name}</Text>
            <Ionicons name="chevron-down" size={16} color={AZUL_ESCURO} style={{ marginLeft: 4 }} />
          </TouchableOpacity>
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

      {/* Resumo de hoje — Imagem Banner */}
      <View style={styles.summaryImageCard}>
        <Image
          source={require("../../assets/casa-dados-homescreen.png")}
          style={styles.summaryImage}
          resizeMode="cover"
        />
      </View>

      {/* Atalhos Clicáveis - Cards Quadrados e Proporcionais */}
      <View style={styles.shortcutsRow}>
        <TouchableOpacity
          style={styles.shortcutCard}
          onPress={() => navigateToTab("Atividades Físicas")}
          activeOpacity={0.7}
        >
          <View>
            <Ionicons name="walk-outline" size={24} color={LARANJA} />
            <Text style={styles.shortcutTitle} numberOfLines={1} adjustsFontSizeToFit>
              Atividades
            </Text>
            <Text style={styles.shortcutSubtitle} numberOfLines={2}>
              {nextActivityText}
            </Text>
          </View>
          <View style={styles.shortcutBottomRow}>
            <Text style={[styles.shortcutStatusText, { color: AZUL }]}>{activityStatusText}</Text>
            <Ionicons name="chevron-forward" size={14} color={AZUL} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.shortcutCard}
          onPress={() => navigateToTab("Medicamentos")}
          activeOpacity={0.7}
        >
          <View>
            <Ionicons name="medkit-outline" size={24} color={AZUL} />
            <Text style={styles.shortcutTitle} numberOfLines={1} adjustsFontSizeToFit>
              Medicamentos
            </Text>
            <Text style={styles.shortcutSubtitle} numberOfLines={2}>
              {nextMedicationText}
            </Text>
          </View>
          <View style={styles.shortcutBottomRow}>
            <Text style={[styles.shortcutStatusText, { color: AZUL }]}>{medicationStatusText}</Text>
            <Ionicons name="chevron-forward" size={14} color={AZUL} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.shortcutCard}
          onPress={() => navigateToTab("Consultas")}
          activeOpacity={0.7}
        >
          <View>
            <Ionicons name="calendar-outline" size={24} color={ROXO} />
            <Text style={styles.shortcutTitle} numberOfLines={1} adjustsFontSizeToFit>
              Consultas
            </Text>
            <Text style={styles.shortcutSubtitle} numberOfLines={2}>
              {nextConsultationText}
            </Text>
          </View>
          <View style={styles.shortcutBottomRow}>
            <Text style={[styles.shortcutStatusText, { color: ROXO }]}>{consultationStatusText}</Text>
            <Ionicons name="chevron-forward" size={14} color={ROXO} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Assistente Cuidado+ */}
      <TouchableOpacity
        style={styles.assistantCard}
        onPress={() => navigation.navigate("AssistenteCuidadoMais")}
        activeOpacity={0.8}
      >
        <Image
          source={require("../../assets/assistente-robo.png")}
          style={styles.assistantImage}
          resizeMode="contain"
        />
        <View style={styles.assistantTextWrapper}>
          <Text style={styles.assistantTitle}>Assistente Cuidado+</Text>
          <Text style={styles.assistantSubtitle}>Tire suas dúvidas com nosso assistente inteligente</Text>
        </View>
      </TouchableOpacity>

      {/* Emergências */}
      <View style={styles.emergencyRow}>
        <TouchableOpacity
          style={styles.emergencyCard}
          onPress={() => navigation.navigate("Emergencias")}
        >
          <View style={styles.emergencyIconCircle}>
            <Ionicons name="alert-circle" size={28} color="#D9455F" />
          </View>
          <Text style={styles.emergencyTitle}>Emergências</Text>
          <Text style={styles.emergencySubtitle}>Contatos e telefones úteis de emergência</Text>
          <View style={styles.emergencyBadge}>
            <Ionicons name="call-outline" size={14} color="#D9455F" />
            <Text style={styles.emergencyBadgeText}>Acessar Contatos</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Pop-up de Ajuda */}
      <Modal visible={helpModalVisible} animationType="fade" transparent onRequestClose={() => setHelpModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.helpModalContent}>
            <View style={styles.helpIconContainer}>
              <Ionicons name="information-circle" size={48} color={AZUL} />
            </View>
            <Text style={styles.helpModalTitle}>Tela Inicial</Text>
            <Text style={styles.helpModalDescription}>
              Esta é a sua central principal. Aqui você tem acesso rápido a todas as informações e recursos essenciais do aplicativo para gerenciar os cuidados diários com facilidade.
            </Text>
            <TouchableOpacity style={styles.helpModalButton} onPress={() => setHelpModalVisible(false)}>
              <Text style={styles.helpModalButtonText}>Entendi</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal — Notificações Recentes */}
      <Modal
        visible={notificationsModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setNotificationsModalVisible(false)}
      >
        <View style={styles.modalOverlayCentered}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setNotificationsModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="notifications" size={20} color={AZUL} />
                <Text style={styles.modalTitle}>Lembretes e avisos</Text>
              </View>
              <TouchableOpacity onPress={() => setNotificationsModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={notificationsList}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 320 }}
              ListEmptyComponent={
                <View style={{ paddingVertical: 24, alignItems: "center" }}>
                  <Ionicons name="notifications-off-outline" size={36} color={CINZA} style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyText}>Nenhum lembrete ou notificação recente.</Text>
                </View>
              }
              renderItem={({ item }) => {
                const iconName =
                  item.type === "med"
                    ? "medkit-outline"
                    : item.type === "act"
                    ? "walk-outline"
                    : "calendar-outline";
                const iconColor =
                  item.type === "med"
                    ? AZUL
                    : item.type === "act"
                    ? LARANJA
                    : ROXO;
                const iconBg =
                  item.type === "med"
                    ? "#EAF1FF"
                    : item.type === "act"
                    ? "#FFF4E5"
                    : "#F3EEFF";

                return (
                  <View style={styles.notificationItemRow}>
                    <View style={[styles.notificationItemIcon, { backgroundColor: iconBg }]}>
                      <Ionicons name={iconName} size={20} color={iconColor} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.notificationItemTitle}>{item.title}</Text>
                      <Text style={styles.notificationItemMessage}>{item.message}</Text>
                    </View>
                  </View>
                );
              }}
              ItemSeparatorComponent={() => <View style={styles.separator} />}
            />

            <TouchableOpacity
              style={[styles.formButton, { marginTop: 16 }]}
              onPress={() => setNotificationsModalVisible(false)}
            >
              <Text style={styles.formButtonText}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal de familiares conectados */}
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

      {/* Modal de troca / gerenciamento de perfis de idoso */}
      <Modal visible={patientSwitcherVisible} animationType="fade" transparent onRequestClose={() => setPatientSwitcherVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.dismissArea} onPress={() => setPatientSwitcherVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Escolher perfil</Text>
              <TouchableOpacity onPress={() => setPatientSwitcherVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={allPatients}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.caregiverRow}
                  onPress={() => {
                    setPatientId(item.id);
                    setPatientSwitcherVisible(false);
                  }}
                >
                  <Image source={AVATARS[item.avatarId]} style={styles.switcherAvatar} />
                  <Text style={styles.caregiverName}>{item.name}</Text>
                  {item.id === patientId && (
                    <Ionicons name="checkmark-circle" size={20} color={VERDE} style={{ marginLeft: "auto" }} />
                  )}
                </TouchableOpacity>
              )}
              ItemSeparatorComponent={() => <View style={styles.separator} />}
            />

            <View style={styles.switcherActionsWrapper}>
              <TouchableOpacity
                style={styles.switcherActionButton}
                onPress={() => {
                  setPatientSwitcherVisible(false);
                  setAddPatientModalVisible(true);
                }}
              >
                <Ionicons name="person-add-outline" size={18} color={AZUL} />
                <Text style={styles.switcherActionText}>Criar novo perfil de idoso</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.switcherActionButton}
                onPress={() => {
                  setPatientSwitcherVisible(false);
                  setJoinCodeModalVisible(true);
                }}
              >
                <Ionicons name="key-outline" size={18} color={AZUL} />
                <Text style={styles.switcherActionText}>Entrar com código de acesso</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal — criar novo perfil de idoso */}
      <Modal visible={addPatientModalVisible} animationType="fade" transparent onRequestClose={() => setAddPatientModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCentered}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setAddPatientModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Criar perfil de idoso</Text>
                <TouchableOpacity onPress={() => setAddPatientModalVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>

              <View style={styles.avatarRow}>
                {Object.entries(AVATARS).map(([id, source]) => (
                  <TouchableOpacity
                    key={id}
                    onPress={() => setNewAvatarId(id)}
                    style={[styles.avatarWrapper, newAvatarId === id && styles.avatarWrapperSelected]}
                  >
                    <Image source={source} style={styles.avatarImage} resizeMode="cover" />
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Nome completo do idoso"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={newName}
                  onChangeText={handleNameChange}
                  autoCapitalize="words"
                />
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="calendar-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  keyboardType="numeric"
                  maxLength={10}
                  value={newBirthDate}
                  onChangeText={handleBirthDateChange}
                />
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="transgender-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <Dropdown
                  style={styles.dropdown}
                  placeholderStyle={styles.dropdownPlaceholder}
                  selectedTextStyle={styles.dropdownText}
                  data={genderOptions}
                  labelField="label"
                  valueField="value"
                  placeholder="Selecione o gênero"
                  value={newGender}
                  onChange={(item) => setNewGender(item.value)}
                />
              </View>

              <TouchableOpacity style={styles.formButton} onPress={handleCreateNewPatient} disabled={savingNewPatient}>
                {savingNewPatient ? <ActivityIndicator color="#fff" /> : <Text style={styles.formButtonText}>Criar perfil</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
        {modalAlert}
      </Modal>

      {/* Modal — entrar com código de acesso */}
      <Modal visible={joinCodeModalVisible} animationType="fade" transparent onRequestClose={() => setJoinCodeModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCentered}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setJoinCodeModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Entrar com código de acesso</Text>
              <TouchableOpacity onPress={() => setJoinCodeModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>

            <View style={styles.inputContainer}>
              <Ionicons name="key-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Digite o código de acesso"
                placeholderTextColor={CINZA_PLACEHOLDER}
                autoCapitalize="characters"
                value={joinCode}
                onChangeText={setJoinCode}
              />
            </View>

            <TouchableOpacity style={styles.formButton} onPress={handleJoinWithCode} disabled={joiningPatient}>
              {joiningPatient ? <ActivityIndicator color="#fff" /> : <Text style={styles.formButtonText}>Vincular perfil</Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
        {modalAlert}
      </Modal>

      {/* Popup de sucesso */}
      <Modal visible={successModalVisible} animationType="fade" transparent onRequestClose={() => setSuccessModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.successModalContent}>
            <TouchableOpacity style={styles.successCloseButton} onPress={() => setSuccessModalVisible(false)}>
              <Ionicons name="close" size={22} color={CINZA} />
            </TouchableOpacity>

            <Ionicons name="checkmark-circle" size={56} color={VERDE} style={{ marginBottom: 12 }} />

            <Text style={styles.helpModalTitle}>
              {successWasJoin ? "Perfil vinculado com sucesso!" : "Perfil criado com sucesso!"}
            </Text>
            <Text style={styles.helpModalDescription}>
              {successWasJoin
                ? "O perfil do idoso foi encontrado e seu acesso está pronto."
                : "O perfil do idoso foi criado com sucesso e já está pronto."}
            </Text>

            <View style={styles.successPatientRow}>
              {successAvatarId ? (
                <Image source={AVATARS[successAvatarId]} style={styles.successAvatar} />
              ) : null}
              <Text style={styles.successPatientName}>{successName}</Text>
            </View>

            <Text style={styles.codeLabel}>Código de acesso</Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{successAccessCode}</Text>
              <TouchableOpacity onPress={handleCopySuccessCode}>
                <Ionicons name="copy-outline" size={20} color={AZUL} />
              </TouchableOpacity>
            </View>

            <View style={styles.successShareRow}>
              <TouchableOpacity style={styles.shareButton} onPress={handleShareWhatsApp}>
                <Ionicons name="logo-whatsapp" size={22} color="#25D366" />
                <Text style={styles.shareButtonText}>WhatsApp</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.shareButton} onPress={handleCopySuccessCode}>
                <Ionicons name="copy-outline" size={22} color={AZUL} />
                <Text style={styles.shareButtonText}>Copiar código</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.shareButton} onPress={handleShareMore}>
                <Ionicons name="ellipsis-horizontal-circle-outline" size={22} color={CINZA} />
                <Text style={styles.shareButtonText}>Mais opções</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.formButton} onPress={() => setSuccessModalVisible(false)}>
              <Text style={styles.formButtonText}>Continuar</Text>
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal de Alerta Customizado Padronizado */}
      {rootAlert}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
  },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  errorText: { color: CINZA, fontSize: 14 },

  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24 },
  headerTextWrapper: { alignItems: "center" },
  greeting: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO },
  headerSubtitle: { fontSize: 13, color: CINZA },

  /* Botão e Badge do Ícone de Notificação */
  notificationIconButton: {
    position: "relative",
    padding: 4,
  },
  notificationBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    backgroundColor: VERMELHO,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  notificationBadgeText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "700",
  },

  /* Itens da Lista de Notificações */
  notificationItemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  notificationItemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationItemTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: AZUL_ESCURO,
  },
  notificationItemMessage: {
    fontSize: 12,
    color: CINZA,
    marginTop: 2,
  },

  patientCard: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#F7F9FC",
    borderRadius: 16, padding: 14, marginBottom: 20,
  },
  patientAvatar: { width: 52, height: 52, borderRadius: 26 },
  patientInfo: { flex: 1, marginLeft: 12 },
  patientNameRow: { flexDirection: "row", alignItems: "center" },
  patientName: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO },
  patientDetails: { fontSize: 12, color: CINZA, marginTop: 2 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  activeBadgeText: { fontSize: 11, color: VERDE, fontWeight: "600" },
  familyWrapper: { alignItems: "center", marginRight: 6 },
  familyText: { fontSize: 10, color: CINZA },
  familyCount: { fontSize: 10, color: AZUL_ESCURO, fontWeight: "700" },

  summaryImageCard: { borderRadius: 16, overflow: "hidden", marginBottom: 20 },
  summaryImage: { width: "100%", height: 140 },

  shortcutsRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  shortcutCard: {
    flex: 1,
    backgroundColor: "#F2F5FA",
    borderRadius: 16,
    padding: 10,
    minHeight: 140,
    justifyContent: "space-between",
  },
  shortcutTitle: { fontSize: 12, fontWeight: "700", color: AZUL_ESCURO, marginTop: 4 },
  shortcutSubtitle: { fontSize: 10.5, color: CINZA, marginTop: 3, lineHeight: 14 },
  shortcutBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
  },
  shortcutStatusText: { fontSize: 9.5, fontWeight: "700" },

  assistantCard: {
    flexDirection: "row", alignItems: "stretch", backgroundColor: AZUL,
    borderRadius: 16, overflow: "hidden", height: 130, marginBottom: 16,
  },
  assistantImage: { width: 130, height: "100%" },
  assistantTextWrapper: { flex: 1, justifyContent: "center", paddingHorizontal: 16 },
  assistantTitle: { fontSize: 16, fontWeight: "700", color: "#fff" },
  assistantSubtitle: { fontSize: 12, color: "#DCE6FF", marginTop: 6, lineHeight: 16 },

  emergencyRow: { marginBottom: 8 },
  emergencyCard: {
    backgroundColor: "#FDECEC", borderRadius: 16, paddingVertical: 18, paddingHorizontal: 16,
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#F8C4C4",
  },
  emergencyIconCircle: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: "#FAD7D7",
    alignItems: "center", justifyContent: "center", marginBottom: 6,
  },
  emergencyTitle: { fontSize: 16, fontWeight: "700", color: "#B3273D", textAlign: "center" },
  emergencySubtitle: { fontSize: 12, color: "#8A4A53", textAlign: "center", marginTop: 2 },
  emergencyBadge: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFFFF",
    paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, marginTop: 10,
    borderWidth: 1, borderColor: "#FAD7D7",
  },
  emergencyBadgeText: { fontSize: 12, fontWeight: "600", color: "#D9455F" },

  modalOverlayCenter: {
    flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center",
    alignItems: "center", paddingHorizontal: 24,
  },
  helpModalContent: {
    width: "100%", backgroundColor: "#fff", borderRadius: 20, padding: 24, alignItems: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 10, elevation: 5,
  },
  helpIconContainer: { marginBottom: 12 },
  helpModalTitle: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 8, textAlign: "center" },
  helpModalDescription: { fontSize: 14, color: CINZA, textAlign: "center", lineHeight: 20, marginBottom: 20 },
  helpModalButton: { backgroundColor: AZUL, paddingVertical: 12, paddingHorizontal: 32, borderRadius: 25, width: "100%", alignItems: "center" },
  helpModalButtonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  dismissArea: { flex: 1 },
  modalContent: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: "80%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, flex: 1 },
  caregiverRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 12 },
  caregiverAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#EAF1FF", alignItems: "center", justifyContent: "center" },
  caregiverName: { fontSize: 14, fontWeight: "600", color: "#1A1A1A" },
  caregiverVinculo: { fontSize: 12, color: CINZA, marginTop: 2 },
  switcherAvatar: { width: 40, height: 40, borderRadius: 20 },
  separator: { height: 1, backgroundColor: "#EDEDED" },

  switcherActionsWrapper: { marginTop: 12, borderTopWidth: 1, borderTopColor: "#EDEDED", paddingTop: 12, gap: 4 },
  switcherActionButton: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  switcherActionText: { fontSize: 14, fontWeight: "600", color: AZUL },

  modalOverlayCentered: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  dismissAreaCenter: { ...StyleSheet.absoluteFill },
  centeredModalContent: {
    width: "88%",
    maxHeight: "80%",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 24,
  },

  avatarRow: { flexDirection: "row", justifyContent: "center", gap: 20, marginBottom: 16 },
  avatarWrapper: { width: 64, height: 64, borderRadius: 32, padding: 2, borderWidth: 2, borderColor: "transparent" },
  avatarWrapperSelected: { borderColor: AZUL },
  avatarImage: { width: "100%", height: "100%", borderRadius: 32 },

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

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center", marginBottom: 8, width: "100%" },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

  successModalContent: {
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
  successCloseButton: { position: "absolute", top: 16, right: 16, zIndex: 1 },
  successPatientRow: { alignItems: "center", marginTop: 8, marginBottom: 16 },
  successAvatar: { width: 64, height: 64, borderRadius: 32, marginBottom: 8 },
  successPatientName: { fontSize: 16, fontWeight: "700", color: AZUL_ESCURO },
  codeLabel: { fontSize: 13, color: CINZA, marginBottom: 8, alignSelf: "flex-start" },
  codeBox: {
    flexDirection: "row", width: "100%", justifyContent: "space-between", alignItems: "center",
    borderWidth: 1, borderColor: CINZA_BORDA, borderRadius: 12,
    paddingVertical: 14, paddingHorizontal: 18, marginBottom: 20,
  },
  codeText: { fontSize: 20, fontWeight: "bold", color: AZUL, letterSpacing: 3 },
  successShareRow: { flexDirection: "row", justifyContent: "space-between", width: "100%", marginBottom: 20 },
  shareButton: { alignItems: "center", gap: 4 },
  shareButtonText: { fontSize: 11, color: CINZA },

  /* Estilos do Modal de Alerta Padronizado */
  customAlertContent: {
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
  customAlertTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 8,
    textAlign: "center",
  },
  customAlertDescription: {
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
  emptyText: {
    fontSize: 13,
    color: CINZA,
    textAlign: "center",
  },
});