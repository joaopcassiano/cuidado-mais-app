import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import { db } from "../services/firebaseConfig";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const ANDROID_CHANNEL_ID = "lembretes";
const SETTINGS_KEY = "@cuidadomais:notificationSettings";

export interface NotificationSettings {
  enabled: boolean;
  medications: boolean;
  activities: boolean;
  consultations: boolean;
}

const DEFAULT_SETTINGS: NotificationSettings = {
  enabled: true,
  medications: true,
  activities: true,
  consultations: true,
};

export async function getNotificationSettings(): Promise<NotificationSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveNotificationSettings(settings: NotificationSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === "android") {
    // Android 8+ só exibe notificações que pertencem a um canal
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: "Lembretes",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  return finalStatus === "granted";
}

export async function cancelAllNotifications() {
  if (Platform.OS === "web") return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

// expo-notifications: weekday 1 = Domingo ... 7 = Sábado
const DIAS_SEMANA_EXPO: Record<string, number> = {
  Dom: 1, Seg: 2, Ter: 3, Qua: 4, Qui: 5, Sex: 6, Sáb: 7,
};
const TODOS_OS_DIAS = Object.keys(DIAS_SEMANA_EXPO);

function parseTimeToHourMinute(time: string): [number, number] {
  const separator = time.includes("h") ? "h" : ":";
  const [h, m] = time.split(separator).map((v) => parseInt(v, 10));
  return [h || 0, m || 0];
}

// Agenda um lembrete semanal para cada dia escolhido; se forem todos os dias, usa um diário só.
// (O gatilho CALENDAR não funciona no Android, por isso DAILY/WEEKLY.)
async function scheduleRepeating(
  content: Notifications.NotificationContentInput,
  time: string,
  days: string[] | undefined
) {
  const [hour, minute] = parseTimeToHourMinute(time);
  const validDays = (days && days.length > 0 ? days : TODOS_OS_DIAS).filter((d) => DIAS_SEMANA_EXPO[d]);

  if (validDays.length === TODOS_OS_DIAS.length) {
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: ANDROID_CHANNEL_ID,
      },
    });
    return;
  }

  for (const dia of validDays) {
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: DIAS_SEMANA_EXPO[dia],
        hour,
        minute,
        channelId: ANDROID_CHANNEL_ID,
      },
    });
  }
}

async function schedulePatient(patientId: string, settings: NotificationSettings) {
  const patientSnap = await getDoc(doc(db, "patients", patientId));
  const patientName: string = patientSnap.exists() ? patientSnap.data().name ?? "" : "";
  const suffix = patientName ? ` (${patientName})` : "";

  if (settings.medications) {
    const medsSnap = await getDocs(
      query(collection(db, "medications"), where("patientId", "==", patientId), where("status", "==", "active"))
    );
    for (const docSnap of medsSnap.docs) {
      const med = docSnap.data();
      for (const time of med.times || []) {
        await scheduleRepeating(
          {
            title: `Hora do medicamento 💊${suffix}`,
            body: `${med.name}${med.dosage ? " - " + med.dosage : ""}`,
          },
          time,
          med.daysOfWeek
        );
      }
    }
  }

  if (settings.activities) {
    const actsSnap = await getDocs(
      query(collection(db, "activities"), where("patientId", "==", patientId))
    );
    for (const docSnap of actsSnap.docs) {
      const act = docSnap.data();
      await scheduleRepeating(
        {
          title: `Hora da atividade física 🚶${suffix}`,
          body: act.name,
        },
        act.time || "08:00",
        act.daysOfWeek
      );
    }
  }

  if (settings.consultations) {
    const consultSnap = await getDocs(
      query(
        collection(db, "consultations"),
        where("patientId", "==", patientId),
        where("status", "==", "scheduled")
      )
    );
    for (const docSnap of consultSnap.docs) {
      const c = docSnap.data();
      const dateParts = (c.date || "").split("/");
      if (dateParts.length !== 3) continue;
      const [day, month, year] = dateParts.map((v: string) => parseInt(v, 10));
      const [hour, minute] = parseTimeToHourMinute(c.time || "08:00");
      const consultDate = new Date(year, month - 1, day, hour, minute);
      if (consultDate <= new Date()) continue;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Consulta agora 🏥${suffix}`,
          body: `${c.specialty} às ${c.time}${c.location ? " - " + c.location : ""}`,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: consultDate,
          channelId: ANDROID_CHANNEL_ID,
        },
      });
    }
  }
}

// Apaga todos os lembretes agendados e recria a partir do Firestore,
// para todos os idosos vinculados ao cuidador.
export async function rescheduleAllNotifications(patientIds: string[]) {
  if (Platform.OS === "web") return;

  try {
    await Notifications.cancelAllScheduledNotificationsAsync();

    const settings = await getNotificationSettings();
    if (!settings.enabled) return;

    const granted = await requestNotificationPermissions();
    if (!granted) return;

    for (const patientId of patientIds) {
      await schedulePatient(patientId, settings);
    }
  } catch (error) {
    console.log("Erro ao agendar notificações:", error);
  }
}
