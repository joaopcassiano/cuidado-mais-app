import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Pressable,
  Linking,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAppAlert } from "../components/AppAlert";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { signOut } from "firebase/auth";
import { doc, getDoc, collection, query, where, getDocs } from "firebase/firestore";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { auth, db } from "../services/firebaseConfig";
import { logError, errorSuffix } from "../utils/errors";
import { resetToRoot } from "../utils/navigation";
import { usePatient } from "../context/PatientContext";
import { calculateAge } from "../utils/calculateAge";
import { todayKeyISO } from "../utils/dateKeys";
import { cancelAllNotifications } from "../utils/notifications";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const ROXO = "#7B4FE0";
const LARANJA = "#E0A030";
const CINZA = "#5B6472";
const VERMELHO = "#D9455F";

const LANDING_PAGE_URL = "https://joaopcassiano.github.io/cuidado-mais-web/";

const AVATARS: Record<string, any> = {
  "avatar-1": require("../../assets/avatar-1.png"),
  "avatar-2": require("../../assets/avatar-2.png"),
};

interface PatientData {
  name: string;
  birthDate: string;
  avatarId: string;
  caregiverIds: string[];
}

type ReportPeriod = "daily" | "weekly" | "monthly";

function keysForPeriod(period: ReportPeriod): string[] {
  const days = period === "daily" ? 1 : period === "weekly" ? 7 : 30;
  const keys: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    keys.push(todayKeyISO(d));
  }
  return keys;
}

function parseDateBR(dateStr: string): Date | null {
  const parts = dateStr.split("/");
  if (parts.length !== 3) return null;
  const [day, month, year] = parts.map(Number);
  const date = new Date(year, month - 1, day);
  return isNaN(date.getTime()) ? null : date;
}

function periodLabel(period: ReportPeriod): string {
  if (period === "daily") return "Diário";
  if (period === "weekly") return "Semanal (últimos 7 dias)";
  return "Mensal (últimos 30 dias)";
}

export default function MaisScreen() {
  const navigation = useNavigation<any>();
  const { patientId } = usePatient();
  const [patient, setPatient] = useState<PatientData | null>(null);
  const [loading, setLoading] = useState(true);

  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>("weekly");
  const [generatingReport, setGeneratingReport] = useState(false);

  // Estados do Modal de Alerta Padronizado

  // Estado do Modal de Confirmação de Logout
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Aviso padronizado do app (aparece também por cima dos formulários abertos)
  const { showAlert, rootAlert, modalAlert } = useAppAlert(reportModalVisible || logoutModalVisible);

  async function handleOpenUrl(url: string) {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        showAlert("Erro", "Não foi possível abrir o link solicitado.");
      }
    } catch (e) {
      logError("Ocorreu um erro ao tentar abrir a página.", e);
      showAlert("Erro", "Ocorreu um erro ao tentar abrir a página." + errorSuffix(e));
    }
  }

  // Recarrega ao focar (ex.: nome do idoso editado em Meu Perfil aparece no relatório)
  useFocusEffect(
    useCallback(() => {
      async function fetchPatient() {
        try {
          const snapshot = await getDoc(doc(db, "patients", patientId));
          if (snapshot.exists()) {
            setPatient(snapshot.data() as PatientData);
          }
        } finally {
          setLoading(false);
        }
      }
      fetchPatient().catch((e) => logError("Carregar dados (MaisScreen)", e));
    }, [patientId])
  );

  function handleComingSoon(label: string) {
    showAlert(label, "Essa tela ainda está em construção.", "information-circle", AZUL);
  }

  async function confirmLogout() {
    setLoggingOut(true);
    try {
      await cancelAllNotifications();
      await signOut(auth);
      setLogoutModalVisible(false);
      resetToRoot(navigation, "Login");
    } catch (e) {
      logError("Não foi possível sair da conta. Tente novamente.", e);
      showAlert("Erro", "Não foi possível sair da conta. Tente novamente." + errorSuffix(e));
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleGenerateReport() {
    if (!patient) return;
    // Na web o navegador só deixa abrir aba nova no momento do toque:
    // abre em branco agora e preenche com o relatório quando os dados chegarem
    const webWindow = Platform.OS === "web" ? window.open("", "_blank") : null;
    setGeneratingReport(true);
    try {
      const dateKeys = keysForPeriod(reportPeriod);
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - (reportPeriod === "daily" ? 1 : reportPeriod === "weekly" ? 7 : 30));

      const medLogsSnap = await getDocs(
        query(collection(db, "medicationLogs"), where("patientId", "==", patientId))
      );
      const medLogs = medLogsSnap.docs
        .map((d) => d.data())
        .filter((l: any) => dateKeys.includes(l.date));

      const medsSnap = await getDocs(
        query(collection(db, "medications"), where("patientId", "==", patientId))
      );
      const medsMap: Record<string, any> = {};
      medsSnap.docs.forEach((d) => (medsMap[d.id] = d.data()));

      const actLogsSnap = await getDocs(
        query(collection(db, "activityLogs"), where("patientId", "==", patientId))
      );
      const actLogs = actLogsSnap.docs
        .map((d) => d.data())
        .filter((l: any) => dateKeys.includes(l.date));

      const actsSnap = await getDocs(
        query(collection(db, "activities"), where("patientId", "==", patientId))
      );
      const actsMap: Record<string, any> = {};
      actsSnap.docs.forEach((d) => (actsMap[d.id] = d.data()));

      const consultSnap = await getDocs(
        query(collection(db, "consultations"), where("patientId", "==", patientId))
      );
      const consultations = consultSnap.docs
        .map((d) => d.data())
        .filter((c: any) => {
          const cDate = parseDateBR(c.date);
          return cDate && cDate >= startDate;
        })
        .sort((a: any, b: any) => (parseDateBR(a.date)?.getTime() ?? 0) - (parseDateBR(b.date)?.getTime() ?? 0));

      const age = calculateAge(patient.birthDate);

      const medRows = medLogs
        .sort((a: any, b: any) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
        .map((log: any) => {
          const med = medsMap[log.medicationId];
          const statusLabel = log.status === "taken" ? "Tomado" : "Não tomado";
          const statusColor = log.status === "taken" ? "#2E9E5B" : "#D9455F";
          return `<tr>
            <td>${log.date.split("-").reverse().join("/")}</td>
            <td>${log.time}</td>
            <td>${med?.name ?? "Medicamento"}</td>
            <td style="color:${statusColor};font-weight:600;">${statusLabel}</td>
          </tr>`;
        })
        .join("");

      const actRows = actLogs
        .sort((a: any, b: any) => a.date.localeCompare(b.date))
        .map((log: any) => {
          const act = actsMap[log.activityId];
          const statusLabel = log.status === "completed" ? "Concluída" : "Ausente";
          const statusColor = log.status === "completed" ? "#2E9E5B" : "#D9455F";
          return `<tr>
            <td>${log.date.split("-").reverse().join("/")}</td>
            <td>${act?.name ?? "Atividade"}</td>
            <td style="color:${statusColor};font-weight:600;">${statusLabel}</td>
          </tr>`;
        })
        .join("");

      const consultRows = consultations
        .map((c: any) => {
          const statusLabel =
            c.status === "completed" ? "Realizada" : c.status === "missed" ? "Ausência" : "Agendada";
          const statusColor =
            c.status === "completed" ? "#2E9E5B" : c.status === "missed" ? "#D9455F" : "#7B4FE0";
          return `<tr>
            <td>${c.date}</td>
            <td>${c.time}</td>
            <td>${c.specialty}${c.doctor ? " - " + c.doctor : ""}</td>
            <td>${c.location}</td>
            <td style="color:${statusColor};font-weight:600;">${statusLabel}</td>
          </tr>`;
        })
        .join("");

      const html = `
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: Helvetica, Arial, sans-serif; padding: 24px; color: #1A1A1A; }
              h1 { color: #0F3B99; font-size: 20px; margin-bottom: 4px; }
              .subtitle { color: #5B6472; font-size: 12px; margin-bottom: 20px; }
              .patient-box { background: #F7F9FC; border-radius: 10px; padding: 14px; margin-bottom: 24px; }
              .patient-box p { margin: 2px 0; font-size: 13px; }
              h2 { color: #1E5FD9; font-size: 15px; margin-top: 28px; margin-bottom: 8px; border-bottom: 1px solid #EAF1FF; padding-bottom: 6px; }
              table { width: 100%; border-collapse: collapse; font-size: 12px; }
              th { text-align: left; background: #EAF1FF; color: #0F3B99; padding: 8px; }
              td { padding: 8px; border-bottom: 1px solid #EDEDED; }
              .empty { color: #8A93A6; font-size: 12px; padding: 8px 0; }
              .footer { margin-top: 32px; font-size: 10px; color: #8A93A6; text-align: center; }
            </style>
          </head>
          <body>
            <h1>Relatório Cuidado+</h1>
            <p class="subtitle">Período: ${periodLabel(reportPeriod)} · Gerado em ${new Date().toLocaleDateString("pt-BR")}</p>

            <div class="patient-box">
              <p><strong>${patient.name}</strong></p>
              <p>${age !== null ? age + " anos" : ""} · ${patient.birthDate}</p>
            </div>

            <h2>Medicamentos</h2>
            ${
              medRows
                ? `<table><tr><th>Data</th><th>Horário</th><th>Medicamento</th><th>Status</th></tr>${medRows}</table>`
                : `<p class="empty">Nenhum registro de medicamento no período.</p>`
            }

            <h2>Atividades Físicas</h2>
            ${
              actRows
                ? `<table><tr><th>Data</th><th>Atividade</th><th>Status</th></tr>${actRows}</table>`
                : `<p class="empty">Nenhum registro de atividade no período.</p>`
            }

            <h2>Consultas</h2>
            ${
              consultRows
                ? `<table><tr><th>Data</th><th>Horário</th><th>Especialidade</th><th>Local</th><th>Status</th></tr>${consultRows}</table>`
                : `<p class="empty">Nenhuma consulta no período.</p>`
            }

            <p class="footer">Gerado automaticamente pelo aplicativo Cuidado+</p>
          </body>
        </html>
      `;

      if (Platform.OS === "web") {
        // Navegador: mostra o relatório na aba nova e abre a impressão ("Salvar como PDF")
        if (!webWindow) {
          showAlert(
            "Permita a nova aba",
            "O navegador bloqueou a abertura do relatório. Permita pop-ups para este site e tente novamente.",
            "information-circle",
            AZUL
          );
          return;
        }
        webWindow.document.open();
        webWindow.document.write(html);
        webWindow.document.title = `Relatório - ${patient.name}`;
        webWindow.document.close();
        webWindow.focus();
        setTimeout(() => webWindow.print(), 400);
        setReportModalVisible(false);
        return;
      }

      const { uri } = await Print.printToFileAsync({ html });

      // No iOS a tela de compartilhar pode não abrir por cima de um Modal aberto:
      // fecha a janela do período e espera a animação terminar antes de compartilhar
      setReportModalVisible(false);
      await new Promise((resolve) => setTimeout(resolve, 450));

      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Relatório - ${patient.name}`,
          UTI: "com.adobe.pdf",
        });
      } else {
        showAlert("Relatório gerado", `Arquivo salvo em: ${uri}`, "checkmark-circle", VERDE);
      }
    } catch (error) {
      webWindow?.close();
      logError("Gerar relatório", error);
      showAlert("Erro", "Não foi possível gerar o relatório. Tente novamente." + errorSuffix(error));
    } finally {
      setGeneratingReport(false);
    }
  }

  const age = patient ? calculateAge(patient.birthDate) : null;
  const familiaresCount = patient?.caregiverIds?.length ?? 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Mais</Text>
      <Text style={styles.subtitle}>Outras opções</Text>

      {loading ? (
        <ActivityIndicator size="small" color={AZUL} style={{ marginVertical: 20 }} />
      ) : patient ? (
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
          <TouchableOpacity
            style={styles.familyWrapper}
            onPress={() => handleComingSoon("Familiares conectados")}
          >
            <Ionicons name="people-outline" size={20} color={AZUL_ESCURO} />
            <Text style={styles.familyText}>Familiares</Text>
            <Text style={styles.familyCount}>{familiaresCount} conectados</Text>
          </TouchableOpacity>
          <Ionicons name="chevron-forward" size={18} color={CINZA} />
        </View>
      ) : null}

      <View style={styles.optionsCard}>
        <TouchableOpacity
          style={[styles.optionRow, styles.optionRowBorder]}
          onPress={() => navigation.navigate("MeuPerfil")}
        >
          <Ionicons name="person-outline" size={20} color={AZUL} />
          <Text style={[styles.optionText, { color: AZUL }]}>Meu perfil</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} style={styles.optionChevron} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.optionRow, styles.optionRowBorder]}
          onPress={() => navigation.navigate("CuidadoresFamiliares")}
        >
          <Ionicons name="people-outline" size={20} color={VERDE} />
          <Text style={[styles.optionText, { color: VERDE }]}>Cuidadores e familiares</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} style={styles.optionChevron} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.optionRow, styles.optionRowBorder]}
          onPress={() => setReportModalVisible(true)}
        >
          <Ionicons name="document-text-outline" size={20} color={AZUL_ESCURO} />
          <Text style={[styles.optionText, { color: AZUL_ESCURO }]}>Relatório</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} style={styles.optionChevron} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.optionRow, styles.optionRowBorder]}
          onPress={() => navigation.navigate("Notificacoes")}
        >
          <Ionicons name="notifications-outline" size={20} color={ROXO} />
          <Text style={[styles.optionText, { color: ROXO }]}>Notificações</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} style={styles.optionChevron} />
        </TouchableOpacity>

        {/* Botão Sobre o Cuidado+ (Landing Page) */}
        <TouchableOpacity
          style={[styles.optionRow, styles.optionRowBorder]}
          onPress={() => handleOpenUrl(LANDING_PAGE_URL)}
        >
          <Ionicons name="information-circle-outline" size={20} color={CINZA} />
          <Text style={[styles.optionText, { color: CINZA }]}>Sobre o Cuidado+</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} style={styles.optionChevron} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.optionRow} onPress={() => setLogoutModalVisible(true)}>
          <Ionicons name="log-out-outline" size={20} color={VERMELHO} />
          <Text style={[styles.optionText, { color: VERMELHO }]}>Sair da conta</Text>
          <Ionicons name="chevron-forward" size={18} color={VERMELHO} style={styles.optionChevron} />
        </TouchableOpacity>
      </View>

      {/* Modal — gerar relatório */}
      <Modal
        visible={reportModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setReportModalVisible(false)}
      >
        <View style={styles.modalOverlayCentered}>
          <Pressable style={styles.dismissAreaCenter} onPress={() => setReportModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Gerar relatório</Text>
              <TouchableOpacity onPress={() => setReportModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>Escolha o período</Text>
            <View style={styles.periodChipsColumn}>
              {(["daily", "weekly", "monthly"] as ReportPeriod[]).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.periodChip, reportPeriod === p && styles.periodChipSelected]}
                  onPress={() => setReportPeriod(p)}
                >
                  <Ionicons
                    name={reportPeriod === p ? "radio-button-on" : "radio-button-off"}
                    size={18}
                    color={reportPeriod === p ? AZUL : CINZA}
                  />
                  <Text style={[styles.periodChipText, reportPeriod === p && styles.periodChipTextSelected]}>
                    {periodLabel(p)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.reportInfoText}>
              O relatório inclui medicamentos, atividades físicas e consultas do período selecionado.
            </Text>

            <TouchableOpacity
              style={styles.formButton}
              onPress={handleGenerateReport}
              disabled={generatingReport}
            >
              {generatingReport ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <View style={styles.formButtonContent}>
                  <Ionicons name="download-outline" size={18} color="#fff" />
                  <Text style={styles.formButtonText}>Gerar e baixar PDF</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
        {modalAlert}
      </Modal>

      {/* Modal Customizado — Confirmação de Logout */}
      <Modal
        visible={logoutModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setLogoutModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customInfoModalContent}>
            <View style={{ marginBottom: 12 }}>
              <Ionicons name="log-out-outline" size={48} color={VERMELHO} />
            </View>
            <Text style={styles.infoModalTitle}>Sair da conta</Text>
            <Text style={styles.infoModalDescription}>Tem certeza que deseja sair da sua conta?</Text>
            <View style={styles.actionButtonsRow}>
              <TouchableOpacity
                style={styles.cancelModalButton}
                onPress={() => setLogoutModalVisible(false)}
                disabled={loggingOut}
              >
                <Text style={styles.cancelModalButtonText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dangerModalButton}
                onPress={confirmLogout}
                disabled={loggingOut}
              >
                {loggingOut ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.dangerModalButtonText}>Sair</Text>
                )}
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
  screen: {
    flex: 1,
    backgroundColor: "#fff",
  },
  container: {
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 100,
    flexGrow: 1,
  },
  title: { fontSize: 22, fontWeight: "700", color: AZUL_ESCURO, textAlign: "center" },
  subtitle: { fontSize: 14, color: CINZA, textAlign: "center", marginBottom: 20 },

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

  optionsCard: {
    backgroundColor: "#F7F9FC",
    borderRadius: 20,
    paddingHorizontal: 16,
  },
  optionRow: { flexDirection: "row", alignItems: "center", paddingVertical: 16, gap: 12 },
  optionRowBorder: { borderBottomWidth: 1, borderBottomColor: "#EDEDED" },
  optionText: { flex: 1, fontSize: 15, fontWeight: "600" },
  optionChevron: { marginLeft: "auto" },

  modalOverlayCentered: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center" },
  dismissAreaCenter: { ...StyleSheet.absoluteFill },
  centeredModalContent: { width: "88%", backgroundColor: "#fff", borderRadius: 20, padding: 24 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 17, fontWeight: "700", color: AZUL_ESCURO, flex: 1 },

  fieldLabel: { fontSize: 13, fontWeight: "600", color: AZUL_ESCURO, marginBottom: 10 },
  periodChipsColumn: { gap: 8, marginBottom: 16 },
  periodChip: {
    flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "#D9DEE8",
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14,
  },
  periodChipSelected: { borderColor: AZUL, backgroundColor: "#EAF1FF" },
  periodChipText: { fontSize: 14, color: CINZA, fontWeight: "600" },
  periodChipTextSelected: { color: AZUL_ESCURO },

  reportInfoText: { fontSize: 12, color: CINZA, lineHeight: 16, marginBottom: 20 },

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center" },
  formButtonContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },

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
    justifyContent: "center",
  },
  dangerModalButtonText: {
    color: "#FFF",
    fontSize: 15,
    fontWeight: "600",
  },
});