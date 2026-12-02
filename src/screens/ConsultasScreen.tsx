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
  updateDoc,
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
const ROXO = "#7B4FE0";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#8A93A6";
const VERMELHO = "#D9455F";

const AVATARS: Record<string, any> = {
  "avatar-1": require("../../assets/avatar-1.png"),
  "avatar-2": require("../../assets/avatar-2.png"),
};

const horasOptions = Array.from({ length: 24 }, (_, h) => ({
  label: String(h).padStart(2, "0"),
  value: String(h).padStart(2, "0"),
}));
const minutosOptions = ["00", "15", "30", "45"].map((m) => ({ label: m, value: m }));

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

interface ConsultationItem {
  id: string;
  specialty: string;
  doctor?: string;
  date: string;
  time: string;
  location: string;
  reason?: string;
  status: "scheduled" | "completed" | "missed";
}

function capitalizeWords(text: string): string {
  if (!text) return "";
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

function weekdayFromDate(dateString: string): string {
  const parts = dateString.split("/");
  if (parts.length !== 3) return "";
  const [day, month, year] = parts.map(Number);
  const date = new Date(year, month - 1, day);
  if (isNaN(date.getTime())) return "";
  const names = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
  return names[date.getDay()];
}

function parseFormattedDate(dateString: string): Date | null {
  const parts = dateString.split("/");
  if (parts.length !== 3) return null;
  const [day, month, year] = parts.map(Number);
  const date = new Date(year, month - 1, day);
  return isNaN(date.getTime()) ? null : date;
}

function isFutureDate(dateString: string): boolean {
  const consultDate = parseFormattedDate(dateString);
  if (!consultDate) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  consultDate.setHours(0, 0, 0, 0);

  return consultDate > today;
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

type Tab = "consultas" | "realizadas" | "ausencias";

export default function ConsultasScreen() {
  const navigation = useNavigation<any>();
  const { patientId, refreshNotifications } = usePatient();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [caregivers, setCaregivers] = useState<CaregiverData[]>([]);
  const [consultations, setConsultations] = useState<ConsultationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("consultas");

  // Modais de Controle
  const [familyModalVisible, setFamilyModalVisible] = useState(false);
  const [infoModalVisible, setInfoModalVisible] = useState(false);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);

  // Estados do Modal de Alerta Padronizado

  // Estados para Modal de Confirmação Customizada de Cancelamento
  const [cancelConfirmModalVisible, setCancelConfirmModalVisible] = useState(false);

  // Modal de "Ver Todas"
  const [viewAllModalVisible, setViewAllModalVisible] = useState(false);
  const [viewAllType, setViewAllType] = useState<"proximas" | "recentes" | "realizadas" | "ausencias">("proximas");

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(infoModalVisible || familyModalVisible || addModalVisible || confirmModalVisible || cancelConfirmModalVisible || viewAllModalVisible);

  const [selectedConsultation, setSelectedConsultation] = useState<ConsultationItem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Formulário de Agendamento
  const [specialty, setSpecialty] = useState("");
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState("");
  const [hora, setHora] = useState("");
  const [minuto, setMinuto] = useState("");
  const [location, setLocation] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadData() {
    let pData: PatientData | null = null;
    try {
      // Os dois pedidos saem juntos (antes era um depois do outro, mais lento no celular)
      const [patientSnap, snapshot] = await Promise.all([
        getDoc(doc(db, "patients", patientId)),
        getDocs(query(collection(db, "consultations"), where("patientId", "==", patientId))),
      ]);

      if (patientSnap.exists()) {
        pData = patientSnap.data() as PatientData;
        setPatient(pData);
      }

      // Consultas antigas podem estar sem algum campo: completa com texto vazio para a tela não quebrar
      const list = snapshot.docs.map((d) => {
        const c = d.data() as any;
        return { ...c, id: d.id, date: c.date ?? "", time: c.time ?? "", specialty: c.specialty ?? "", location: c.location ?? "" };
      }) as ConsultationItem[];
      setConsultations(list);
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
      loadData().catch((e) => logError("Carregar dados (ConsultasScreen)", e));
    }, [patientId])
  );

  function resetForm() {
    setSpecialty("");
    setDoctor("");
    setDate("");
    setHora("");
    setMinuto("");
    setLocation("");
    setReason("");
  }

  async function handleSaveConsultation() {
    const missing: string[] = [];
    if (!specialty.trim()) missing.push("especialidade");
    if (!date) missing.push("data");
    if (!hora || !minuto) missing.push("horário (hora e minuto)");
    if (!location.trim()) missing.push("local");
    if (missing.length > 0) {
      showAlert("Atenção", `Falta preencher: ${missing.join(", ")}.`);
      return;
    }

    // Data completa e real (ex.: 31/02 não existe)
    const [dd, mm, yyyy] = date.split("/").map((p) => parseInt(p, 10));
    const parsed = new Date(yyyy, (mm || 0) - 1, dd || 0);
    if (
      date.length !== 10 ||
      parsed.getFullYear() !== yyyy ||
      parsed.getMonth() !== mm - 1 ||
      parsed.getDate() !== dd
    ) {
      showAlert("Data inválida", "Digite a data completa no formato DD/MM/AAAA (ex: 15/12/2026).");
      return;
    }
    setSaving(true);
    try {
      await addDoc(collection(db, "consultations"), {
        patientId,
        specialty: capitalizeWords(specialty.trim()),
        doctor: doctor ? capitalizeWords(doctor.trim()) : null,
        date,
        time: `${hora}:${minuto}`,
        location: capitalizeWords(location.trim()),
        reason: reason || null,
        status: "scheduled",
        createdAt: serverTimestamp(),
      });
      resetForm();
      setAddModalVisible(false);
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível agendar a consulta. Tente novamente.", e);
      showAlert("Erro", "Não foi possível agendar a consulta. Tente novamente." + errorSuffix(e));
    } finally {
      setSaving(false);
    }
  }

  function handleOpenConfirm(consultation: ConsultationItem) {
    setSelectedConsultation(consultation);
    setConfirmModalVisible(true);
  }

  async function handleConfirmStatus(status: "completed" | "missed") {
    if (!selectedConsultation) return;
    setConfirming(true);
    try {
      await updateDoc(doc(db, "consultations", selectedConsultation.id), { status });
      setConfirmModalVisible(false);
      setSelectedConsultation(null);
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível confirmar. Tente novamente.", e);
      showAlert("Erro", "Não foi possível confirmar. Tente novamente." + errorSuffix(e));
    } finally {
      setConfirming(false);
    }
  }

  function handleCancelConsultation() {
    if (!selectedConsultation) return;
    setCancelConfirmModalVisible(true);
  }

  async function confirmCancelConsultation() {
    if (!selectedConsultation) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, "consultations", selectedConsultation.id));
      setCancelConfirmModalVisible(false);
      setConfirmModalVisible(false);
      setSelectedConsultation(null);
      await loadData();
      refreshNotifications();
    } catch (e) {
      logError("Não foi possível cancelar a consulta. Tente novamente.", e);
      showAlert("Erro", "Não foi possível cancelar a consulta. Tente novamente." + errorSuffix(e));
    } finally {
      setDeleting(false);
    }
  }

  function handleOpenViewAll(type: "proximas" | "recentes" | "realizadas" | "ausencias") {
    setViewAllType(type);
    setViewAllModalVisible(true);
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

  const proximas = consultations.filter((c) => c.status === "scheduled");
  const realizadas = consultations.filter((c) => c.status === "completed");
  const ausencias = consultations.filter((c) => c.status === "missed");
  const recentes = consultations.filter((c) => c.status !== "scheduled");

  const isSelectedFuture = selectedConsultation ? isFutureDate(selectedConsultation.date) : false;

  const getViewAllList = () => {
    switch (viewAllType) {
      case "proximas":
        return { title: "Todas as Próximas Consultas", data: proximas };
      case "recentes":
        return { title: "Todas as Consultas Recentes", data: recentes };
      case "realizadas":
        return { title: "Todas as Consultas Realizadas", data: realizadas };
      case "ausencias":
        return { title: "Todas as Ausências", data: ausencias };
    }
  };

  const viewAllData = getViewAllList();

  return (
    <ScrollView style={styles.scrollWrapper} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate("Início")}>
          <Ionicons name="chevron-back" size={22} color={AZUL} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={styles.title}>Consultas</Text>
          <Text style={styles.subtitle}>Acompanhe as consultas</Text>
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

      {/* Seletor de Abas Padronizado */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "consultas" && styles.tabButtonActive]}
          onPress={() => setActiveTab("consultas")}
        >
          <Text style={[styles.tabButtonText, activeTab === "consultas" && styles.tabButtonTextActive]}>Agendadas</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "realizadas" && styles.tabButtonActive]}
          onPress={() => setActiveTab("realizadas")}
        >
          <Text style={[styles.tabButtonText, activeTab === "realizadas" && styles.tabButtonTextActive]}>Realizadas</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "ausencias" && styles.tabButtonActive]}
          onPress={() => setActiveTab("ausencias")}
        >
          <Text style={[styles.tabButtonText, activeTab === "ausencias" && styles.tabButtonTextActive]}>Ausências</Text>
        </TouchableOpacity>
      </View>

      {/* ABA 1: CONSULTAS PRINCIPAIS */}
      {activeTab === "consultas" && (
        <>
          {/* Seção 1: Próximas Consultas */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>Próximas consultas</Text>
            <TouchableOpacity onPress={() => handleOpenViewAll("proximas")}>
              <Text style={styles.viewAllText}>Ver todas</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.listCard}>
            {proximas.length === 0 ? (
              <Text style={styles.emptyText}>Nenhuma consulta agendada.</Text>
            ) : (
              proximas.slice(0, 3).map((consultation) => (
                <View key={consultation.id} style={styles.consultationRow}>
                  <TouchableOpacity
                    style={styles.consultationContentWrapper}
                    onPress={() => handleOpenConfirm(consultation)}
                  >
                    <View style={[styles.consultationIconCircle, { backgroundColor: "#F2EEFB" }]}>
                      <Ionicons name="calendar-outline" size={22} color={ROXO} />
                    </View>
                    <View style={styles.consultationTextWrapper}>
                      <Text style={[styles.consultationSpecialty, { color: AZUL_ESCURO }]}>
                        {capitalizeWords(consultation.specialty)}
                      </Text>
                      {consultation.doctor && (
                        <Text style={styles.consultationSubtitle}>{capitalizeWords(consultation.doctor)}</Text>
                      )}
                      <Text style={styles.consultationSubtitle}>
                        {consultation.date} · {capitalizeWords(consultation.location)}
                      </Text>
                      <Text style={styles.consultationWeekday}>{weekdayFromDate(consultation.date)}</Text>
                    </View>
                    <View style={styles.timeBadgeContainer}>
                      <View style={styles.timeBadge}>
                        <Ionicons name="time-outline" size={13} color={AZUL} />
                        <Text style={styles.timeBadgeText}>{consultation.time}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={CINZA} style={{ marginTop: 4 }} />
                    </View>
                  </TouchableOpacity>
                </View>
              ))
            )}

            {/* Botão Agendar Consulta abaixo das próximas consultas */}
            <TouchableOpacity style={styles.addFullWidthButton} onPress={() => setAddModalVisible(true)}>
              <Ionicons name="add-circle-outline" size={20} color={AZUL} />
              <Text style={styles.addFullWidthButtonText}>Agendar consulta</Text>
            </TouchableOpacity>
          </View>

          {/* Card Informativo Azul (Abaixo de Próximas Consultas) */}
          <View style={styles.blueNoticeBox}>
            <Ionicons name="information-circle" size={22} color={AZUL} />
            <Text style={styles.blueNoticeText}>
              Não se esqueça de confirmar o comparecimento do idoso nas consultas agendadas.
            </Text>
          </View>

          {/* Seção 2: Consultas Recentes */}
          <View style={[styles.sectionHeaderRow, { marginTop: 12 }]}>
            <Text style={styles.sectionLabel}>Consultas recentes</Text>
            <TouchableOpacity onPress={() => handleOpenViewAll("recentes")}>
              <Text style={styles.viewAllText}>Ver todas</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.listCard}>
            {recentes.length === 0 ? (
              <Text style={styles.emptyText}>Nenhuma consulta recente registrada.</Text>
            ) : (
              recentes.slice(0, 3).map((consultation) => (
                <View key={consultation.id} style={styles.consultationRow}>
                  <View style={styles.consultationContentWrapper}>
                    <View
                      style={[
                        styles.consultationIconCircle,
                        { backgroundColor: consultation.status === "completed" ? "#E3F6E9" : "#FDECEC" },
                      ]}
                    >
                      <Ionicons
                        name={consultation.status === "completed" ? "checkmark-circle" : "close-circle"}
                        size={22}
                        color={consultation.status === "completed" ? VERDE : VERMELHO}
                      />
                    </View>
                    <View style={styles.consultationTextWrapper}>
                      <Text
                        style={[
                          styles.consultationSpecialty,
                          { color: consultation.status === "completed" ? VERDE : VERMELHO },
                        ]}
                      >
                        {capitalizeWords(consultation.specialty)}
                      </Text>
                      {consultation.doctor && (
                        <Text style={styles.consultationSubtitle}>{capitalizeWords(consultation.doctor)}</Text>
                      )}
                      <Text style={styles.consultationSubtitle}>
                        {consultation.date} · {capitalizeWords(consultation.location)}
                      </Text>
                    </View>
                    <View style={styles.timeBadgeContainer}>
                      <View style={styles.timeBadge}>
                        <Ionicons name="time-outline" size={13} color={AZUL} />
                        <Text style={styles.timeBadgeText}>{consultation.time}</Text>
                      </View>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* Card Informativo Verde (Abaixo de Consultas Recentes) */}
          <View style={styles.importantNoticeCard}>
            <Ionicons name="shield-checkmark-outline" size={32} color={VERDE} />
            <View style={styles.importantNoticeTextWrapper}>
              <Text style={styles.importantNoticeTitle}>Importante</Text>
              <Text style={styles.importantNoticeText}>
                Mantenha as consultas sempre atualizadas.{"\n"}Em caso de dúvidas, consulte um profissional de saúde.
              </Text>
            </View>
          </View>
        </>
      )}

      {/* ABA 2: REALIZADAS */}
      {activeTab === "realizadas" && (
        <>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>Consultas realizadas</Text>
            <TouchableOpacity onPress={() => handleOpenViewAll("realizadas")}>
              <Text style={styles.viewAllText}>Ver todas</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.listCard}>
            {realizadas.length === 0 ? (
              <Text style={styles.emptyText}>Nenhuma consulta realizada ainda.</Text>
            ) : (
              realizadas.slice(0, 3).map((consultation) => (
                <View key={consultation.id} style={styles.consultationRow}>
                  <View style={styles.consultationContentWrapper}>
                    <View style={[styles.consultationIconCircle, { backgroundColor: "#E3F6E9" }]}>
                      <Ionicons name="checkmark-circle" size={22} color={VERDE} />
                    </View>
                    <View style={styles.consultationTextWrapper}>
                      <Text style={[styles.consultationSpecialty, { color: VERDE }]}>
                        {capitalizeWords(consultation.specialty)}
                      </Text>
                      {consultation.doctor && (
                        <Text style={styles.consultationSubtitle}>{capitalizeWords(consultation.doctor)}</Text>
                      )}
                      <Text style={styles.consultationSubtitle}>
                        {consultation.date} · {capitalizeWords(consultation.location)}
                      </Text>
                    </View>
                    <View style={styles.timeBadgeContainer}>
                      <View style={styles.timeBadge}>
                        <Ionicons name="time-outline" size={13} color={AZUL} />
                        <Text style={styles.timeBadgeText}>{consultation.time}</Text>
                      </View>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}

      {/* ABA 3: AUSÊNCIAS */}
      {activeTab === "ausencias" && (
        <>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>Ausências em consultas</Text>
            <TouchableOpacity onPress={() => handleOpenViewAll("ausencias")}>
              <Text style={styles.viewAllText}>Ver todas</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.listCard}>
            {ausencias.length === 0 ? (
              <Text style={styles.emptyText}>Nenhuma ausência registrada.</Text>
            ) : (
              ausencias.slice(0, 3).map((consultation) => (
                <View key={consultation.id} style={styles.consultationRow}>
                  <View style={styles.consultationContentWrapper}>
                    <View style={[styles.consultationIconCircle, { backgroundColor: "#FDECEC" }]}>
                      <Ionicons name="close-circle" size={22} color={VERMELHO} />
                    </View>
                    <View style={styles.consultationTextWrapper}>
                      <Text style={[styles.consultationSpecialty, { color: VERMELHO }]}>
                        {capitalizeWords(consultation.specialty)}
                      </Text>
                      {consultation.doctor && (
                        <Text style={styles.consultationSubtitle}>{capitalizeWords(consultation.doctor)}</Text>
                      )}
                      <Text style={styles.consultationSubtitle}>
                        {consultation.date} · {capitalizeWords(consultation.location)}
                      </Text>
                    </View>
                    <View style={styles.timeBadgeContainer}>
                      <View style={styles.timeBadge}>
                        <Ionicons name="time-outline" size={13} color={AZUL} />
                        <Text style={styles.timeBadgeText}>{consultation.time}</Text>
                      </View>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}

      {/* Modal de Informações da Tela ("i") */}
      <Modal visible={infoModalVisible} animationType="fade" transparent onRequestClose={() => setInfoModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={styles.infoIconContainer}>
              <Ionicons name="information-circle" size={48} color={AZUL} />
            </View>
            <Text style={styles.infoModalTitle}>Consultas</Text>
            <Text style={styles.infoModalDescription}>
              Agende e acompanhe as consultas médicas do idoso, e confirme presença ou ausência após cada uma.
            </Text>
            <TouchableOpacity style={styles.primaryModalButton} onPress={() => setInfoModalVisible(false)}>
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

      {/* Modal — Agendar Consulta */}
      <Modal visible={addModalVisible} animationType="fade" transparent onRequestClose={() => setAddModalVisible(false)}>
        <KeyboardAvoidingView style={styles.modalOverlayCentered} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setAddModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Agendar consulta</Text>
                <TouchableOpacity onPress={() => setAddModalVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Especialidade</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="medkit-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Digite a especialidade"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={specialty}
                  onChangeText={(text) => setSpecialty(capitalizeWords(text))}
                  autoCapitalize="words"
                />
              </View>

              <Text style={styles.fieldLabel}>Médico (opcional)</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Digite o nome do médico"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={doctor}
                  onChangeText={(text) => setDoctor(capitalizeWords(text))}
                  autoCapitalize="words"
                />
              </View>

              <Text style={styles.fieldLabel}>Data</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="calendar-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  keyboardType="numeric"
                  maxLength={10}
                  value={date}
                  onChangeText={(text) => setDate(maskDate(text))}
                />
              </View>

              <Text style={styles.fieldLabel}>Horário</Text>
              <View style={styles.timeRow}>
                <View style={[styles.inputContainer, styles.timeInputContainer]}>
                  <Ionicons name="time-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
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
              </View>

              <Text style={styles.fieldLabel}>Local / Clínica / Hospital</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="location-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Digite o local"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={location}
                  onChangeText={(text) => setLocation(capitalizeWords(text))}
                  autoCapitalize="words"
                />
              </View>

              <Text style={styles.fieldLabel}>Motivo da consulta (opcional)</Text>
              <View style={[styles.inputContainer, styles.textAreaContainer]}>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Descreva brevemente o motivo da consulta"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  numberOfLines={3}
                />
              </View>

              <TouchableOpacity style={styles.formButton} onPress={handleSaveConsultation} disabled={saving}>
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

      {/* Modal — Confirmar Presença/Ausência ou Cancelar Consulta */}
      <Modal visible={confirmModalVisible} animationType="fade" transparent onRequestClose={() => setConfirmModalVisible(false)}>
        <View style={styles.modalOverlayCentered}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setConfirmModalVisible(false)} />
          <View style={styles.confirmModalContent}>
            {isSelectedFuture ? (
              <>
                <View style={{ marginBottom: 12 }}>
                  <Ionicons name="alert-circle" size={48} color={VERMELHO} />
                </View>
                <Text style={styles.modalTitle}>{selectedConsultation?.specialty}</Text>
                <Text style={styles.confirmSubtitle}>
                  {selectedConsultation?.date} · {selectedConsultation?.time}
                </Text>
                <Text style={styles.futureNoticeDescription}>
                  Esta consulta está agendada para uma data futura. A confirmação de presença ou ausência só estará disponível na data da consulta.
                </Text>

                <TouchableOpacity
                  style={styles.cancelConsultationButton}
                  onPress={handleCancelConsultation}
                  disabled={deleting}
                >
                  {deleting ? (
                    <ActivityIndicator color={VERMELHO} size="small" />
                  ) : (
                    <View style={styles.formButtonContent}>
                      <Ionicons name="trash-outline" size={18} color={VERMELHO} />
                      <Text style={styles.cancelConsultationButtonText}>Cancelar consulta</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity onPress={() => setConfirmModalVisible(false)} style={{ marginTop: 4 }}>
                  <Text style={styles.confirmCancelText}>Fechar</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>{selectedConsultation?.specialty}</Text>
                <Text style={styles.confirmSubtitle}>
                  {selectedConsultation?.date} · {selectedConsultation?.time}
                </Text>
                <Text style={styles.confirmQuestion}>O idoso compareceu a essa consulta?</Text>

                <TouchableOpacity
                  style={[styles.formButton, { backgroundColor: VERDE }]}
                  onPress={() => handleConfirmStatus("completed")}
                  disabled={confirming || deleting}
                >
                  {confirming ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <View style={styles.formButtonContent}>
                      <Ionicons name="checkmark-circle" size={18} color="#fff" />
                      <Text style={styles.formButtonText}>Confirmar presença</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.formButton, { backgroundColor: VERMELHO }]}
                  onPress={() => handleConfirmStatus("missed")}
                  disabled={confirming || deleting}
                >
                  <View style={styles.formButtonContent}>
                    <Ionicons name="close-circle" size={18} color="#fff" />
                    <Text style={styles.formButtonText}>Confirmar ausência</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.cancelConsultationButton}
                  onPress={handleCancelConsultation}
                  disabled={confirming || deleting}
                >
                  {deleting ? (
                    <ActivityIndicator color={VERMELHO} size="small" />
                  ) : (
                    <View style={styles.formButtonContent}>
                      <Ionicons name="trash-outline" size={18} color={VERMELHO} />
                      <Text style={styles.cancelConsultationButtonText}>Cancelar consulta</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity onPress={() => setConfirmModalVisible(false)} style={{ marginTop: 8 }}>
                  <Text style={styles.confirmCancelText}>Fechar</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal Customizado de Confirmação de Cancelamento */}
      <Modal visible={cancelConfirmModalVisible} animationType="fade" transparent onRequestClose={() => setCancelConfirmModalVisible(false)}>
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={{ marginBottom: 12 }}>
              <Ionicons name="alert-circle" size={48} color={VERMELHO} />
            </View>
            <Text style={styles.infoModalTitle}>Cancelar Consulta</Text>
            <Text style={styles.infoModalDescription}>
              Deseja realmente cancelar e remover a consulta de <Text style={{ fontWeight: "700", color: "#1A1A1A" }}>{selectedConsultation?.specialty}</Text>?
            </Text>
            <View style={styles.actionButtonsRow}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setCancelConfirmModalVisible(false)}
                disabled={deleting}
              >
                <Text style={styles.cancelModalButtonText}>Não</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dangerModalButton}
                onPress={confirmCancelConsultation}
                disabled={deleting}
              >
                {deleting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.dangerModalButtonText}>Sim, Cancelar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal — Ver Todas (Filtrado por Seção) */}
      <Modal visible={viewAllModalVisible} animationType="fade" transparent onRequestClose={() => setViewAllModalVisible(false)}>
        <View style={styles.modalOverlayCentered}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setViewAllModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{viewAllData.title}</Text>
              <TouchableOpacity onPress={() => setViewAllModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={viewAllData.data}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<Text style={styles.emptyText}>Nenhuma consulta nesta categoria.</Text>}
              renderItem={({ item }) => (
                <View style={styles.consultationRow}>
                  <TouchableOpacity
                    style={styles.consultationContentWrapper}
                    onPress={() => {
                      setViewAllModalVisible(false);
                      handleOpenConfirm(item);
                    }}
                    disabled={item.status !== "scheduled"}
                  >
                    <View
                      style={[
                        styles.consultationIconCircle,
                        {
                          backgroundColor:
                            item.status === "completed"
                              ? "#E3F6E9"
                              : item.status === "missed"
                              ? "#FDECEC"
                              : "#F2EEFB",
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          item.status === "completed"
                            ? "checkmark-circle"
                            : item.status === "missed"
                            ? "close-circle"
                            : "calendar-outline"
                        }
                        size={22}
                        color={
                          item.status === "completed"
                            ? VERDE
                            : item.status === "missed"
                            ? VERMELHO
                            : ROXO
                        }
                      />
                    </View>
                    <View style={styles.consultationTextWrapper}>
                      <Text
                        style={[
                          styles.consultationSpecialty,
                          {
                            color:
                              item.status === "completed"
                                ? VERDE
                                : item.status === "missed"
                                ? VERMELHO
                                : AZUL_ESCURO,
                          },
                        ]}
                      >
                        {capitalizeWords(item.specialty)}
                      </Text>
                      {item.doctor && <Text style={styles.consultationSubtitle}>{capitalizeWords(item.doctor)}</Text>}
                      <Text style={styles.consultationSubtitle}>
                        {item.date} · {capitalizeWords(item.location)}
                      </Text>
                      {item.status === "scheduled" && (
                        <Text style={styles.consultationWeekday}>{weekdayFromDate(item.date)}</Text>
                      )}
                    </View>
                    <View style={styles.timeBadgeContainer}>
                      <View style={styles.timeBadge}>
                        <Ionicons name="time-outline" size={13} color={AZUL} />
                        <Text style={styles.timeBadgeText}>{item.time}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            />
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

  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionLabel: { fontSize: 16, fontWeight: "700", color: AZUL_ESCURO },
  viewAllText: { fontSize: 13, fontWeight: "600", color: AZUL },

  listCard: { marginBottom: 16 },
  emptyText: { fontSize: 13, color: CINZA, textAlign: "center", marginVertical: 12 },

  addFullWidthButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#EAF1FF",
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 8,
  },
  addFullWidthButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: AZUL,
  },

  consultationRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#F7F9FC",
    borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: "#EAF1FF",
  },
  consultationContentWrapper: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  consultationIconCircle: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  consultationTextWrapper: { flex: 1, gap: 2 },
  consultationSpecialty: { fontSize: 15, fontWeight: "700" },
  consultationSubtitle: { fontSize: 12, color: CINZA },
  consultationWeekday: { fontSize: 12, fontWeight: "600", color: AZUL },

  timeBadgeContainer: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  timeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EAF1FF",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  timeBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: AZUL,
  },

  blueNoticeBox: {
    flexDirection: "row",
    backgroundColor: "#F2F6FF",
    borderRadius: 14,
    padding: 14,
    alignItems: "center",
    gap: 12,
    marginBottom: 20,
  },
  blueNoticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: AZUL,
    lineHeight: 18,
  },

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

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center", marginBottom: 12, width: "100%" },
  formButtonContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

  cancelConsultationButton: {
    backgroundColor: "#FFF0F0",
    borderRadius: 12,
    height: 52,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
    width: "100%",
    borderWidth: 1,
    borderColor: "#FAD7D7",
  },
  cancelConsultationButtonText: {
    color: VERMELHO,
    fontSize: 16,
    fontWeight: "600",
  },

  confirmModalContent: { width: "85%", backgroundColor: "#fff", borderRadius: 20, padding: 24, alignItems: "center" },
  confirmSubtitle: { fontSize: 13, color: CINZA, marginBottom: 16 },
  confirmQuestion: { fontSize: 14, fontWeight: "600", color: "#1A1A1A", marginBottom: 20, textAlign: "center" },
  futureNoticeDescription: { fontSize: 14, color: CINZA, textAlign: "center", lineHeight: 20, marginBottom: 20 },
  confirmCancelText: { fontSize: 14, color: CINZA, marginTop: 4 },

  modalOverlayCenter: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center", paddingHorizontal: 24 },
  customInfoModalContent: {
    width: "88%", backgroundColor: "#fff", borderRadius: 20, padding: 24, alignItems: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 10, elevation: 5,
  },
  infoIconContainer: { marginBottom: 12 },
  infoModalTitle: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 8, textAlign: "center" },
  infoModalDescription: { fontSize: 14, color: CINZA, textAlign: "center", lineHeight: 20, marginBottom: 20 },
  primaryModalButton: { backgroundColor: AZUL, paddingVertical: 12, paddingHorizontal: 32, borderRadius: 25, width: "100%", alignItems: "center" },
  primaryModalButtonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },

  actionButtonsRow: { flexDirection: "row", gap: 12, width: "100%" },
  cancelModalButton: { flex: 1, backgroundColor: "#F7F9FC", paddingVertical: 12, borderRadius: 25, alignItems: "center", borderWidth: 1, borderColor: "#E2E8F0" },
  cancelModalButtonText: { color: CINZA, fontSize: 15, fontWeight: "600" },
  dangerModalButton: { flex: 1, backgroundColor: VERMELHO, paddingVertical: 12, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  dangerModalButtonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },
});