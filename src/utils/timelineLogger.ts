import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";

let cachedCaregiverName: string | null = null;
let cachedCaregiverUid: string | null = null;

async function getCurrentCaregiverName(): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) return "Alguém";

  if (cachedCaregiverUid === uid && cachedCaregiverName) {
    return cachedCaregiverName;
  }

  try {
    const snap = await getDoc(doc(db, "caregivers", uid));
    const name = snap.exists() ? (snap.data() as any).name : "Alguém";
    cachedCaregiverUid = uid;
    cachedCaregiverName = name;
    return name;
  } catch {
    return "Alguém";
  }
}

export type TimelineEventType =
  | "medicamento"
  | "atividade"
  | "consulta"
  | "emergencia"
  | "perfil";

export async function logTimelineEvent(
  patientId: string,
  type: TimelineEventType,
  action: string // ex: "adicionou o medicamento 'Losartana 50mg'"
) {
  try {
    const caregiverName = await getCurrentCaregiverName();
    await addDoc(collection(db, "timelineEvents"), {
      patientId,
      caregiverId: auth.currentUser?.uid ?? null,
      caregiverName,
      message: `${caregiverName} ${action}`,
      type,
      createdAt: serverTimestamp(),
    });
  } catch {
    // nunca deixa o log quebrar a ação principal
  }
}