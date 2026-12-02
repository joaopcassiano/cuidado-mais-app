import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { rescheduleAllNotifications } from "../utils/notifications";

interface PatientContextValue {
  patientId: string;
  patientIds: string[];
  setPatientId: (id: string) => void;
  addPatientId: (id: string) => void;
  // Tira um idoso da lista (cuidador removido); devolve os que sobraram
  removePatientId: (id: string) => string[];
  // Reagenda os lembretes depois de criar/editar/remover medicamento, atividade ou consulta
  refreshNotifications: () => void;
}

const PatientContext = createContext<PatientContextValue | undefined>(undefined);

export function PatientProvider({
  initialPatientIds,
  children,
}: {
  initialPatientIds: string[];
  children: React.ReactNode;
}) {
  const [patientIds, setPatientIds] = useState(initialPatientIds);
  const [patientId, setPatientId] = useState(initialPatientIds[0]);

  function addPatientId(id: string) {
    setPatientIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setPatientId(id);
  }

  function removePatientId(id: string): string[] {
    const remaining = patientIds.filter((p) => p !== id);
    setPatientIds(remaining);
    if (patientId === id && remaining.length > 0) setPatientId(remaining[0]);
    return remaining;
  }

  const refreshNotifications = useCallback(() => {
    rescheduleAllNotifications(patientIds);
  }, [patientIds]);

  // Agenda os lembretes ao entrar no app e quando um novo idoso é vinculado
  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  return (
    <PatientContext.Provider
      value={{ patientId, patientIds, setPatientId, addPatientId, removePatientId, refreshNotifications }}
    >
      {children}
    </PatientContext.Provider>
  );
}

export function usePatient() {
  const context = useContext(PatientContext);
  if (!context) {
    throw new Error("usePatient precisa ser usado dentro de um PatientProvider");
  }
  return context;
}
