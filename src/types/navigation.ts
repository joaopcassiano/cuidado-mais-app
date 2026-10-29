export interface ElderlyProfileData {
  name: string;
  birthDate: string;
  gender: string;
  phone?: string;
  notes?: string;
  avatarId: string;
}

export type CaregiverSignupParams =
  | { mode: "create"; elderlyData: ElderlyProfileData }
  // O idoso só é buscado pelo código depois que a conta é criada,
  // porque as regras do Firestore exigem usuário logado.
  | { mode: "join"; accessCode: string };