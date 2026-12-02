import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  type ScrollViewInstance,
} from "react-native";
import Modal from "../components/FramedModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
} from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import { usePatient } from "../context/PatientContext";
import { askAssistant } from "../services/aiAssistant";
import { todayKeyISO, todayKeyBR, todayWeekday } from "../utils/dateKeys";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const ROXO = "#7B4FE0";
const LARANJA = "#E0A030";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#8A93A6";


function agoraHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

interface PatientData {
  name: string;
  birthDate?: string;
  avatarId?: string;
  caregiverIds?: string[];
}

interface ChatMessage {
  id: string;
  from: "user" | "assistant";
  text: string;
}

interface ReminderItem {
  time: string;
  text: string;
  targetTab: "Atividades Físicas" | "Medicamentos" | "Consultas";
}

const EXEMPLOS = [
  "Quais remédios ela tomou hoje?",
  "Quem são os familiares conectados?",
  "Qual a próxima consulta?",
];

export default function AssistenteCuidadoMaisScreen() {
  const navigation = useNavigation<any>();
  const { patientId } = usePatient();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string>("Cuidador");
  const [allPatientsList, setAllPatientsList] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [infoModalVisible, setInfoModalVisible] = useState(false);

  // Listas detalhadas para a IA
  const [medsTakenList, setMedsTakenList] = useState<string[]>([]);
  const [medsPendingList, setMedsPendingList] = useState<string[]>([]);
  const [consultationsList, setConsultationsList] = useState<string[]>([]);
  const [familyMembersList, setFamilyMembersList] = useState<string[]>([]);

  const [medsTakenToday, setMedsTakenToday] = useState(0);
  const [consultationsScheduled, setConsultationsScheduled] = useState(0);
  const [registeredToday, setRegisteredToday] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  const [nextReminder, setNextReminder] = useState<ReminderItem | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();

  function scrollToBottom() {
    scrollRef.current?.scrollToEnd({ animated: true });
  }

  // Quando o teclado abre, a área de mensagens encolhe: mantém a última mensagem visível
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      if (messages.length > 0) scrollToBottom();
    });
    return () => sub.remove();
  }, [messages.length]);

  async function loadData() {
    try {
      // 1. USUÁRIO LOGADO E TODOS OS IDOSOS VINCULADOS
      const currentUid = auth.currentUser?.uid;
      if (currentUid) {
        const currentUserSnap = await getDoc(doc(db, "caregivers", currentUid));
        if (currentUserSnap.exists()) {
          const uData = currentUserSnap.data();
          setCurrentUserName(
            uData.name || uData.userName || uData.fullName || auth.currentUser?.displayName || "Cuidador"
          );
        } else if (auth.currentUser?.displayName) {
          setCurrentUserName(auth.currentUser.displayName);
        }

        // Busca todos os pacientes vinculados ao cuidador
        try {
          const allPatientsQuery = query(
            collection(db, "patients"),
            where("caregiverIds", "array-contains", currentUid)
          );
          const allPatientsSnap = await getDocs(allPatientsQuery);
          const patientsNames = allPatientsSnap.docs.map((d) => d.data().name || "Idoso sem nome");
          setAllPatientsList(patientsNames);
        } catch (err) {
          console.log("Erro ao buscar todos os pacientes:", err);
        }
      }

      // 2. DADOS DO PACIENTE ATUAL
      const patientSnap = await getDoc(doc(db, "patients", patientId));
      let patientData: PatientData | null = null;
      if (patientSnap.exists()) {
        patientData = patientSnap.data() as PatientData;
        setPatient(patientData);
      }

      const agora = agoraHHMM();
      const allUpcomingRemindersToday: ReminderItem[] = [];

      // 3. MEDICAMENTOS E LOGS
      const medsQuery = query(
        collection(db, "medications"),
        where("patientId", "==", patientId),
        where("status", "==", "active")
      );
      const medsSnap = await getDocs(medsQuery);
      const activeMeds = medsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));

      const medLogsQuery = query(
        collection(db, "medicationLogs"),
        where("patientId", "==", patientId),
        where("date", "in", [todayKeyISO(), todayKeyBR()])
      );
      const medLogsSnap = await getDocs(medLogsQuery);
      const medLogs = medLogsSnap.docs.map((d) => d.data() as any);

      const takenLogsKeys = new Set(
        medLogs.filter((l) => l.status === "taken").map((l) => `${l.medicationId}_${l.time}`)
      );
      const loggedKeys = new Set(medLogs.map((l) => `${l.medicationId}_${l.time}`));

      const takenNamesList: string[] = [];
      medLogs.filter((l) => l.status === "taken").forEach((l) => {
        const medObj = activeMeds.find((m) => m.id === l.medicationId);
        const name = medObj?.name || l.medicationName || "Medicamento";
        takenNamesList.push(`${name} (às ${l.time || "horário registrado"})`);
      });
      setMedsTakenList(takenNamesList);
      setMedsTakenToday(takenLogsKeys.size);

      const todayDoses = activeMeds
        .filter((m: any) => !m.daysOfWeek || m.daysOfWeek.includes(todayWeekday()))
        .flatMap((m: any) => (m.times || []).map((t: string) => ({ medicationId: m.id, time: t, name: m.name })));

      const pendingDoses = todayDoses.filter(
        (d: any) => !loggedKeys.has(`${d.medicationId}_${d.time}`)
      );
      setPendingCount(pendingDoses.length);
      setMedsPendingList(pendingDoses.map((d: any) => `${d.name} às ${d.time}`));

      pendingDoses.forEach((d: any) => {
        allUpcomingRemindersToday.push({
          time: d.time,
          text: `Medicamento: ${d.name} às ${d.time}`,
          targetTab: "Medicamentos",
        });
      });

      // 4. ATIVIDADES
      const actQuery = query(
        collection(db, "activities"),
        where("patientId", "==", patientId)
      );
      const actSnap = await getDocs(actQuery);
      const activitiesList = actSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));

      const actLogsQuery = query(
        collection(db, "activityLogs"),
        where("patientId", "==", patientId),
        where("date", "in", [todayKeyISO(), todayKeyBR()])
      );
      const actLogsSnap = await getDocs(actLogsQuery);
      const activityLogs = actLogsSnap.docs.map((d) => d.data() as any);
      const doneActIds = new Set(
        activityLogs
          .filter((l: any) => l.status === "done" || l.status === "completed" || !l.status)
          .map((l: any) => l.activityId)
      );

      activitiesList
        .filter((a: any) => !a.daysOfWeek || a.daysOfWeek.includes(todayWeekday()))
        .filter((a: any) => !doneActIds.has(a.id))
        .forEach((a: any) => {
          if (a.time) {
            allUpcomingRemindersToday.push({
              time: a.time,
              text: `Atividade: ${a.name || "Exercício"} às ${a.time}`,
              targetTab: "Atividades Físicas",
            });
          }
        });

      // 5. CONSULTAS
      const consultQuery = query(
        collection(db, "consultations"),
        where("patientId", "==", patientId),
        where("status", "==", "scheduled")
      );
      const consultSnap = await getDocs(consultQuery);
      setConsultationsScheduled(consultSnap.size);

      const consultListText: string[] = [];
      consultSnap.docs.forEach((d) => {
        const c = d.data() as any;
        consultListText.push(`${c.name || c.specialty || "Consulta"} em ${c.date || "data não informada"} às ${c.time || ""}`);
        if (c.date === todayKeyISO() || c.date === todayKeyBR()) {
          if (c.time) {
            const infoConsulta = c.name || c.specialty || "Consulta";
            allUpcomingRemindersToday.push({
              time: c.time,
              text: `Consulta: ${infoConsulta} às ${c.time}`,
              targetTab: "Consultas",
            });
          }
        }
      });
      setConsultationsList(consultListText);

      // 6. BUSCA REAL DE FAMILIARES E CUIDADORES (caregiverIds)
      const caregiverIds: string[] = patientData?.caregiverIds || [];
      if (caregiverIds.length > 0) {
        const caregiverPromises = caregiverIds.map((cId) =>
          getDoc(doc(db, "caregivers", cId))
        );
        const caregiverDocs = await Promise.all(caregiverPromises);

        const familyList: string[] = [];
        caregiverDocs.forEach((cSnap) => {
          if (cSnap.exists()) {
            const cData = cSnap.data();
            const nome = cData.name || cData.userName || cData.fullName || "Familiar";
            // O cadastro grava o parentesco em "vinculo" (ex.: Filho(a), Neto(a))
            const papel = cData.vinculo || cData.relationship || cData.role || "Cuidador";
            familyList.push(`${nome} (${papel})`);
          }
        });
        setFamilyMembersList(familyList);
      } else {
        setFamilyMembersList([]);
      }

      // 7. PRÓXIMO LEMBRETE DO DIA
      const pendingAfterNow = allUpcomingRemindersToday
        .filter((r) => r.time >= agora)
        .sort((a, b) => a.time.localeCompare(b.time));

      if (pendingAfterNow.length > 0) {
        setNextReminder(pendingAfterNow[0]);
      } else {
        setNextReminder(null);
      }

      setRegisteredToday(medLogs.length + actLogsSnap.size);
    } catch (error) {
      console.log("Erro ao carregar dados do assistente:", error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [patientId]);

  function navigateToTab(tabName: "Atividades Físicas" | "Medicamentos" | "Consultas") {
    navigation.navigate("MainTabs", { screen: tabName });
  }

  // Efeito de digitação suave
  function animateTyping(assistantMessageId: string, fullText: string) {
    let currentIndex = 0;
    const interval = setInterval(() => {
      currentIndex += 2;
      const currentChunk = fullText.slice(0, currentIndex);

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMessageId ? { ...msg, text: currentChunk } : msg
        )
      );

      if (currentIndex >= fullText.length) {
        clearInterval(interval);
        setSending(false);
      }
    }, 18);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMessage: ChatMessage = {
      id: `${Date.now()}-user`,
      from: "user",
      text: trimmed,
    };

    const currentHistory = [...messages];
    setMessages((prev) => [...prev, userMessage]);
    setInputText("");
    setSending(true);

    const reply = await askAssistant(
      trimmed,
      {
        currentUserName,
        patientName: patient?.name ?? "o idoso",
        allPatientsList,
        medsTakenTodayList: medsTakenList,
        medsPendingTodayList: medsPendingList,
        consultationsList: consultationsList,
        familyMembersList: familyMembersList,
        nextReminderText: nextReminder ? nextReminder.text : "Nenhum",
      },
      currentHistory
    );

    const assistantMessageId = `${Date.now()}-assistant`;
    setMessages((prev) => [
      ...prev,
      { id: assistantMessageId, from: "assistant", text: "" },
    ]);

    animateTyping(assistantMessageId, reply);
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  const summaryText =
    pendingCount === 0
      ? `Hoje está tudo caminhando bem! ${patient?.name ?? "O idoso"} tomou seus medicamentos e não há pendências no momento.`
      : `Atenção: ainda há ${pendingCount} pendência${pendingCount > 1 ? "s" : ""} de medicamento hoje para ${patient?.name ?? "o idoso"}.`;

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.container}>
        {/* Cabeçalho */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={22} color={AZUL} />
          </TouchableOpacity>
          <View style={styles.headerTextWrapper}>
            <Text style={styles.title}>Assistente Cuidado+</Text>
            <Text style={styles.subtitle}>seu apoio inteligente</Text>
          </View>
          <TouchableOpacity onPress={() => setInfoModalVisible(true)}>
            <Ionicons name="information-circle-outline" size={24} color={AZUL} />
          </TouchableOpacity>
        </View>

        {/* Scroll de Mensagens */}
        <ScrollView
          ref={scrollRef}
          style={styles.messagesScroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          // Rola depois que o novo conteúdo já foi medido (no Android, rolar antes disso não funciona)
          onContentSizeChange={() => {
            if (messages.length > 0) scrollToBottom();
          }}
        >
          {/* Robô Boas-vindas */}
          <View style={styles.introRow}>
            <View style={styles.robotWrapper}>
              <View style={styles.robotAvatarContainer}>
                <Image
                  source={require("../../assets/assistente-robo.png")}
                  style={styles.robotImage}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.robotBadge}>
                <Ionicons name="add" size={12} color="#fff" />
              </View>
            </View>
            <View style={styles.introBubble}>
              <Text style={styles.introBubbleTitle}>Olá, eu sou o Assistente C+.</Text>
              <Text style={styles.introBubbleText}>
                Estou aqui para apoiar sua rotina de cuidados. Nossas orientações são apenas informativas e não substituem o diagnóstico, prescrição ou acompanhamento médico profissional.
              </Text>
            </View>
          </View>

          {/* Card Resumo */}
          <View style={styles.summaryCard}>
            <View style={styles.summaryHeaderRow}>
              <View style={styles.summaryTitleRow}>
                <Ionicons name="sparkles-outline" size={16} color={VERDE} />
                <Text style={styles.summaryTitle}>Resumo inteligente</Text>
              </View>
              <View style={styles.updatedBadge}>
                <Text style={styles.updatedBadgeText}>Atualizado agora</Text>
              </View>
            </View>

            <Text style={styles.summaryText}>{summaryText}</Text>

            <View style={styles.statsRow}>
              <TouchableOpacity
                style={styles.statCard}
                onPress={() => navigateToTab("Medicamentos")}
                activeOpacity={0.7}
              >
                <Ionicons name="checkmark-circle" size={20} color={VERDE} />
                <Text style={styles.statNumber}>{medsTakenToday}</Text>
                <Text style={styles.statLabel}>Medicamentos{"\n"}tomados</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.statCard}
                onPress={() => navigateToTab("Consultas")}
                activeOpacity={0.7}
              >
                <Ionicons name="document-text-outline" size={20} color={ROXO} />
                <Text style={styles.statNumber}>{consultationsScheduled}</Text>
                <Text style={styles.statLabel}>Consulta{"\n"}agendada</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.statCard}
                onPress={() => navigateToTab("Atividades Físicas")}
                activeOpacity={0.7}
              >
                <Ionicons name="walk-outline" size={20} color={LARANJA} />
                <Text style={styles.statNumber}>{registeredToday}</Text>
                <Text style={styles.statLabel}>Registros{"\n"}de hoje</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.reminderRow}
              onPress={() => {
                if (nextReminder?.targetTab) {
                  navigateToTab(nextReminder.targetTab);
                }
              }}
              activeOpacity={nextReminder ? 0.7 : 1}
              disabled={!nextReminder}
            >
              <Ionicons name="time-outline" size={16} color={CINZA} />
              <Text style={styles.reminderLabel}>Próximo lembrete: </Text>
              <Text style={styles.reminderValue} numberOfLines={1}>
                {nextReminder ? nextReminder.text : "Nenhum"}
              </Text>
              {nextReminder && (
                <Ionicons name="chevron-forward" size={16} color={AZUL} style={{ marginLeft: "auto" }} />
              )}
            </TouchableOpacity>
          </View>

          {/* Área de Conversa */}
          <Text style={styles.chatSectionLabel}>Converse comigo</Text>
          <View style={styles.chatArea}>
            {messages.length === 0 ? (
              <Text style={styles.chatEmptyText}>
                Faça uma pergunta ou toque em um dos exemplos abaixo para começar.
              </Text>
            ) : (
              messages.map((message) => {
                if (message.from === "assistant" && message.text === "") {
                  return (
                    <View key={message.id} style={[styles.chatBubble, styles.chatBubbleAssistant]}>
                      <ActivityIndicator size="small" color={AZUL} />
                    </View>
                  );
                }

                return (
                  <View
                    key={message.id}
                    style={[
                      styles.chatBubble,
                      message.from === "user" ? styles.chatBubbleUser : styles.chatBubbleAssistant,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chatBubbleText,
                        message.from === "user" && styles.chatBubbleTextUser,
                      ]}
                    >
                      {message.text}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>

        {/* Rodapé com Exemplos e Input */}
        <View style={[styles.footer, { paddingBottom: insets.bottom }]}>
          <Text style={styles.examplesLabel}>Exemplos</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.examplesRow}
            // Sem isso, com o teclado aberto o 1º toque no exemplo só fecha o teclado
            keyboardShouldPersistTaps="handled"
          >
            {EXEMPLOS.map((exemplo) => (
              <TouchableOpacity
                key={exemplo}
                style={[styles.exampleChip, sending && { opacity: 0.5 }]}
                onPress={() => sendMessage(exemplo)}
                disabled={sending}
              >
                <Text style={styles.exampleChipText}>{exemplo}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.chatInput}
              placeholder="Escreva sua dúvida..."
              placeholderTextColor={CINZA_PLACEHOLDER}
              value={inputText}
              onChangeText={setInputText}
              onFocus={() => setTimeout(scrollToBottom, 300)}
              multiline
            />
            <TouchableOpacity
              style={styles.sendButton}
              onPress={() => sendMessage(inputText)}
              disabled={!inputText.trim() || sending}
            >
              <Ionicons name="send" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Modal Info */}
        <Modal
          visible={infoModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setInfoModalVisible(false)}
        >
          <View style={styles.modalOverlayCenter}>
            <View style={styles.customInfoModalContent}>
              <View style={styles.infoIconContainer}>
                <Ionicons name="information-circle" size={48} color={AZUL} />
              </View>
              <Text style={styles.infoModalTitle}>Assistente Cuidado+</Text>
              <Text style={styles.infoModalDescription}>
                O Assistente reúne informações em tempo real sobre medicamentos, consultas e rotinas para apoiar você no cuidado diário.
              </Text>
              <TouchableOpacity
                style={styles.primaryModalButton}
                onPress={() => setInfoModalVisible(false)}
              >
                <Text style={styles.primaryModalButtonText}>Entendi</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1, backgroundColor: "#fff" },
  container: { flex: 1, backgroundColor: "#fff", paddingTop: 60 },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 20, paddingHorizontal: 20 },
  backButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: "#EAF1FF",
    alignItems: "center", justifyContent: "center",
  },
  headerTextWrapper: { flex: 1, alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO },
  subtitle: { fontSize: 13, color: CINZA },
  messagesScroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 12 },
  introRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 },
  robotWrapper: { position: "relative", width: 60, height: 60 },
  robotAvatarContainer: {
    width: 60, height: 60, borderRadius: 30, backgroundColor: "#EAF1FF",
    borderWidth: 2, borderColor: "#D0E0FC", overflow: "hidden",
    alignItems: "center", justifyContent: "center",
  },
  robotImage: { width: "100%", height: "100%" },
  robotBadge: {
    position: "absolute", bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10,
    backgroundColor: VERDE, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: "#fff",
  },
  introBubble: {
    flex: 1, backgroundColor: "#EAF1FF", borderRadius: 16, borderTopLeftRadius: 4, padding: 14,
  },
  introBubbleTitle: { fontSize: 14, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 4 },
  introBubbleText: { fontSize: 13, color: "#3A4A6B", lineHeight: 18 },
  summaryCard: {
    backgroundColor: "#F7F9FC", borderRadius: 16, padding: 16, marginBottom: 20,
    borderWidth: 1, borderColor: "#EAF1FF",
  },
  summaryHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  summaryTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  summaryTitle: { fontSize: 14, fontWeight: "700", color: VERDE },
  updatedBadge: { backgroundColor: "#E3F6E9", borderRadius: 20, paddingVertical: 4, paddingHorizontal: 10 },
  updatedBadgeText: { fontSize: 10, fontWeight: "600", color: VERDE },
  summaryText: { fontSize: 12, color: "#1A1A1A", lineHeight: 17, marginBottom: 14 },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  statCard: {
    flex: 1, backgroundColor: "#fff", borderRadius: 12, paddingVertical: 12, paddingHorizontal: 6,
    alignItems: "center", gap: 4, borderWidth: 1, borderColor: "#EAF1FF",
  },
  statNumber: { fontSize: 18, fontWeight: "700", color: "#1A1A1A" },
  statLabel: { fontSize: 10, color: CINZA, textAlign: "center", fontWeight: "600", lineHeight: 13 },
  reminderRow: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#EAF1FF",
    borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12,
  },
  reminderLabel: { fontSize: 12, color: CINZA },
  reminderValue: { fontSize: 12, color: AZUL_ESCURO, fontWeight: "700", flex: 1 },
  chatSectionLabel: { fontSize: 14, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 10 },
  chatArea: {
    minHeight: 100, backgroundColor: "#F7F9FC", borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: "#EDEDED", gap: 10,
  },
  chatEmptyText: { fontSize: 12, color: CINZA, textAlign: "center", marginTop: 20 },
  chatBubble: { maxWidth: "85%", borderRadius: 14, padding: 12 },
  chatBubbleAssistant: {
    backgroundColor: "#EAF1FF", alignSelf: "flex-start", borderTopLeftRadius: 4,
  },
  chatBubbleUser: {
    backgroundColor: AZUL, alignSelf: "flex-end", borderTopRightRadius: 4,
  },
  chatBubbleText: { fontSize: 13, color: "#1A1A1A", lineHeight: 18 },
  chatBubbleTextUser: { color: "#fff" },
  footer: {
    paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#EDEDED",
  },
  examplesLabel: { fontSize: 12, color: CINZA, marginBottom: 8 },
  examplesRow: { gap: 8, paddingBottom: 4 },
  exampleChip: {
    backgroundColor: "#EAF1FF", borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14,
  },
  exampleChipText: { fontSize: 12, fontWeight: "600", color: AZUL },
  inputRow: {
    flexDirection: "row", alignItems: "flex-end", gap: 8, paddingVertical: 12,
  },
  chatInput: {
    flex: 1, borderWidth: 1, borderColor: CINZA_BORDA, borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 10, fontSize: 14, color: "#1A1A1A", maxHeight: 100,
  },
  sendButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: AZUL,
    alignItems: "center", justifyContent: "center",
  },
  modalOverlayCenter: {
    flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center",
    alignItems: "center", paddingHorizontal: 24,
  },
  customInfoModalContent: {
    width: "88%", backgroundColor: "#fff", borderRadius: 20, padding: 24,
    alignItems: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15, shadowRadius: 10, elevation: 5,
  },
  infoIconContainer: { marginBottom: 12 },
  infoModalTitle: {
    fontSize: 18, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 8, textAlign: "center",
  },
  infoModalDescription: {
    fontSize: 14, color: CINZA, textAlign: "center", lineHeight: 20, marginBottom: 20,
  },
  primaryModalButton: {
    backgroundColor: AZUL, paddingVertical: 12, paddingHorizontal: 32,
    borderRadius: 25, width: "100%", alignItems: "center",
  },
  primaryModalButtonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },
});