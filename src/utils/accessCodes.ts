import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../services/firebaseConfig";
import { logError } from "./errors";

// Coleção "accessCodes": o ID do documento é o próprio código (ex.: "K7P2QX")
// e ele guarda só { patientId }. Assim, entrar com código vira "ler o documento
// com esse nome" — e as regras do Firestore podem proibir que alguém liste os
// idosos de outras famílias.

// Devolve o ID do idoso dono do código, ou null se o código não existe
export async function findPatientIdByCode(code: string): Promise<string | null> {
  const snap = await getDoc(doc(db, "accessCodes", code.trim().toUpperCase()));
  return snap.exists() ? (snap.data().patientId as string) : null;
}

// Registra o código de um idoso. Chamado ao criar o perfil e, por garantia,
// ao abrir o Início (idosos criados antes desta versão ganham o registro aqui).
// Nunca quebra a tela: se falhar, tenta de novo na próxima vez.
export async function ensureAccessCode(patientId: string, code: string | undefined) {
  if (!code) return;
  try {
    const ref = doc(db, "accessCodes", code);
    const snap = await getDoc(ref);
    if (!snap.exists()) await setDoc(ref, { patientId });
  } catch (e) {
    logError("Registrar código de acesso", e);
  }
}
