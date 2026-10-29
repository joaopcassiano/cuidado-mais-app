import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { usePatient } from "../context/PatientContext";
import {
  getNotificationSettings,
  saveNotificationSettings,
  type NotificationSettings,
} from "../utils/notifications";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const ROXO = "#7B4FE0";
const LARANJA = "#E0A030";
const CINZA = "#5B6472";

export default function NotificacoesScreen() {
  const navigation = useNavigation<any>();

  const { refreshNotifications } = usePatient();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);

  useEffect(() => {
    getNotificationSettings().then(setSettings);
  }, []);

  // Salva no aparelho e reagenda os lembretes com as novas preferências
  async function updateSettings(changes: Partial<NotificationSettings>) {
    if (!settings) return;
    const next = { ...settings, ...changes };
    setSettings(next);
    await saveNotificationSettings(next);
    refreshNotifications();
  }

  if (!settings) {
    return (
      <View style={[styles.screen, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  const allNotifications = settings.enabled;
  const medsNotifications = settings.medications;
  const activitiesNotifications = settings.activities;
  const consultsNotifications = settings.consultations;

  function handleToggleAll(value: boolean) {
    updateSettings({ enabled: value, medications: value, activities: value, consultations: value });
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Cabeçalho */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.7}
          >
            <Ionicons name="chevron-back" size={22} color={AZUL} />
          </TouchableOpacity>
          <View style={styles.headerTextWrapper}>
            <Text style={styles.title}>Notificações</Text>
            <Text style={styles.subtitle}>Gerencie seus lembretes</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>

        {/* Card Ativar Notificações Geral */}
        <View style={styles.mainToggleCard}>
          <View style={styles.mainToggleTextWrapper}>
            <Text style={styles.mainToggleTitle}>Ativar notificações</Text>
            <Text style={styles.mainToggleSubtitle}>
              Liga ou desliga todos os lembretes de uma vez
            </Text>
          </View>
          <Switch
            value={allNotifications}
            onValueChange={handleToggleAll}
            trackColor={{ false: "#D9DEE8", true: AZUL }}
            thumbColor="#FFF"
            ios_backgroundColor="#D9DEE8"
          />
        </View>

        {/* Seção Tipos de Lembrete */}
        <Text style={styles.sectionTitle}>Tipos de lembrete</Text>

        <View style={styles.cardList}>
          {/* Medicamentos */}
          <View style={styles.itemRow}>
            <View style={[styles.iconCircle, { backgroundColor: "#E9F8EE" }]}>
              <Ionicons name="medkit-outline" size={20} color={VERDE} />
            </View>
            <Text style={styles.itemLabel}>Medicamentos</Text>
            <Switch
              value={medsNotifications}
              onValueChange={(val) => updateSettings({ medications: val })}
              disabled={!allNotifications}
              trackColor={{ false: "#D9DEE8", true: AZUL }}
              thumbColor="#FFF"
              ios_backgroundColor="#D9DEE8"
            />
          </View>

          <View style={styles.separator} />

          {/* Atividades Físicas */}
          <View style={styles.itemRow}>
            <View style={[styles.iconCircle, { backgroundColor: "#FFF4E5" }]}>
              <Ionicons name="walk-outline" size={20} color={LARANJA} />
            </View>
            <Text style={styles.itemLabel}>Atividades Físicas</Text>
            <Switch
              value={activitiesNotifications}
              onValueChange={(val) => updateSettings({ activities: val })}
              disabled={!allNotifications}
              trackColor={{ false: "#D9DEE8", true: AZUL }}
              thumbColor="#FFF"
              ios_backgroundColor="#D9DEE8"
            />
          </View>

          <View style={styles.separator} />

          {/* Consultas */}
          <View style={styles.itemRow}>
            <View style={[styles.iconCircle, { backgroundColor: "#F3EEFF" }]}>
              <Ionicons name="calendar-outline" size={20} color={ROXO} />
            </View>
            <Text style={styles.itemLabel}>Consultas</Text>
            <Switch
              value={consultsNotifications}
              onValueChange={(val) => updateSettings({ consultations: val })}
              disabled={!allNotifications}
              trackColor={{ false: "#D9DEE8", true: AZUL }}
              thumbColor="#FFF"
              ios_backgroundColor="#D9DEE8"
            />
          </View>
        </View>

        {/* Card Informativo de Rodapé */}
        <View style={styles.infoCard}>
          <Ionicons
            name="information-circle-outline"
            size={22}
            color={AZUL}
            style={styles.infoIcon}
          />
          <Text style={styles.infoText}>
            Os lembretes são reagendados automaticamente sempre que você adiciona, edita ou remove um medicamento, atividade ou consulta.
          </Text>
        </View>
      </ScrollView>
    </View>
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
    paddingBottom: 40,
  },

  /* Cabeçalho */
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  headerTextWrapper: {
    alignItems: "center",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
  },
  subtitle: {
    fontSize: 13,
    color: CINZA,
    marginTop: 2,
  },

  /* Card Principal */
  mainToggleCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F0F5FF",
    borderRadius: 18,
    padding: 18,
    marginBottom: 24,
  },
  mainToggleTextWrapper: {
    flex: 1,
    paddingRight: 14,
  },
  mainToggleTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 4,
  },
  mainToggleSubtitle: {
    fontSize: 12,
    color: "#4A5D8A",
    lineHeight: 16,
  },

  /* Seção Tipos */
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 12,
  },
  cardList: {
    backgroundColor: "#F7F9FC",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "#EAF1FF",
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  itemLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    color: "#1A1A1A",
  },
  separator: {
    height: 1,
    backgroundColor: "#EAF1FF",
  },

  /* Card Informativo */
  infoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#F0F5FF",
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  infoIcon: {
    marginTop: 2,
  },
  infoText: {
    flex: 1,
    fontSize: 12.5,
    color: "#3A4A6B",
    lineHeight: 18,
  },
});