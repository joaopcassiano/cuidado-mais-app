import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { rescheduleAllNotifications } from "../utils/notifications";

interface PatientContextValue {
  patientId: string;
  patientIds: string[];
  setPatientId: (id: string) => void;
  addPatientId: (id: string) => void;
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

  const refreshNotifications = useCallback(() => {
    rescheduleAllNotifications(patientIds);
  }, [patientIds]);

  // Agenda os lembretes ao entrar no app e quando um novo idoso é vinculado
  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  return (
    <PatientContext.Provider
      value={{ patientId, patientIds, setPatientId, addPatientId, refreshNotifications }}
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
