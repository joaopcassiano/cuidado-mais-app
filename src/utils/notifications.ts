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

export function cancelAllNotifications(): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve();
  // Entra na fila: roda depois de qualquer reagendamento em andamento
  return enqueue(() => Notifications.cancelAllScheduledNotificationsAsync());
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

// O iOS guarda no máximo 64 lembretes agendados e descarta o resto sem avisar.
// Deixamos uma margem e, se houver mais, agendamos os que disparam primeiro;
// os demais entram no próximo reagendamento (ao abrir o app ou a cada alteração).
const IOS_MAX_SCHEDULED = 60;

interface PendingReminder {
  request: Notifications.NotificationRequestInput;
  nextFire: number; // quando dispara pela próxima vez (ms), para priorizar
}

// Próxima vez que "hora:minuto" acontece (hoje ou amanhã)
function nextDaily(hour: number, minute: number): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

// Próxima vez que o dia da semana (1 = Domingo ... 7 = Sábado) + hora acontece
function nextWeekly(weekday: number, hour: number, minute: number): number {
  const now = new Date();
  const diff = (weekday - 1 - now.getDay() + 7) % 7;
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff, hour, minute);
  if (next <= now) next.setDate(next.getDate() + 7);
  return next.getTime();
}

// Lembrete semanal para cada dia escolhido; se forem todos os dias, um diário só.
// (O gatilho CALENDAR não funciona no Android, por isso DAILY/WEEKLY.)
function buildRepeating(
  content: Notifications.NotificationContentInput,
  time: string,
  days: string[] | undefined
): PendingReminder[] {
  const [hour, minute] = parseTimeToHourMinute(time);
  const validDays = (days && days.length > 0 ? days : TODOS_OS_DIAS).filter((d) => DIAS_SEMANA_EXPO[d]);

  if (validDays.length === TODOS_OS_DIAS.length) {
    return [
      {
        request: {
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
            channelId: ANDROID_CHANNEL_ID,
          },
        },
        nextFire: nextDaily(hour, minute),
      },
    ];
  }

  return validDays.map((dia) => ({
    request: {
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: DIAS_SEMANA_EXPO[dia],
        hour,
        minute,
        channelId: ANDROID_CHANNEL_ID,
      },
    },
    nextFire: nextWeekly(DIAS_SEMANA_EXPO[dia], hour, minute),
  }));
}

// Monta (sem agendar) os lembretes de um idoso
async function collectPatientReminders(
  patientId: string,
  settings: NotificationSettings
): Promise<PendingReminder[]> {
  const reminders: PendingReminder[] = [];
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
        reminders.push(
          ...buildRepeating(
            {
              title: `Hora do medicamento 💊${suffix}`,
              body: `${med.name}${med.dosage ? " - " + med.dosage : ""}`,
            },
            time,
            med.daysOfWeek
          )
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
      reminders.push(
        ...buildRepeating(
          {
            title: `Hora da atividade física 🚶${suffix}`,
            body: act.name,
          },
          act.time || "08:00",
          act.daysOfWeek
        )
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

      reminders.push({
        request: {
          content: {
            title: `Consulta agora 🏥${suffix}`,
            body: `${c.specialty} às ${c.time}${c.location ? " - " + c.location : ""}`,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: consultDate,
            channelId: ANDROID_CHANNEL_ID,
          },
        },
        nextFire: consultDate.getTime(),
      });
    }
  }

  return reminders;
}

// Fila: um reagendamento (ou cancelamento) só começa quando o anterior termina.
// Sem isso, duas alterações seguidas rodavam ao mesmo tempo e duplicavam lembretes,
// e um reagendamento em andamento podia recriar lembretes depois do logout.
let queue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task, task);
  return queue;
}

// Apaga todos os lembretes agendados e recria a partir do Firestore,
// para todos os idosos vinculados ao cuidador.
export function rescheduleAllNotifications(patientIds: string[]): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve();
  return enqueue(() => doRescheduleAll(patientIds));
}

async function doRescheduleAll(patientIds: string[]) {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();

    const settings = await getNotificationSettings();
    if (!settings.enabled) return;

    const granted = await requestNotificationPermissions();
    if (!granted) return;

    // Um idoso com erro (ex.: cuidador removido) não impede os lembretes dos outros
    const all: PendingReminder[] = [];
    for (const patientId of patientIds) {
      try {
        all.push(...(await collectPatientReminders(patientId, settings)));
      } catch (error) {
        console.log(`Erro ao montar lembretes do idoso ${patientId}:`, error);
      }
    }

    all.sort((a, b) => a.nextFire - b.nextFire);
    const toSchedule = Platform.OS === "ios" ? all.slice(0, IOS_MAX_SCHEDULED) : all;
    for (const reminder of toSchedule) {
      await Notifications.scheduleNotificationAsync(reminder.request);
    }
  } catch (error) {
    console.log("Erro ao agendar notificações:", error);
  }
}
