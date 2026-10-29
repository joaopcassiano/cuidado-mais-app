import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { Dropdown } from "react-native-element-dropdown";
import * as Clipboard from "expo-clipboard";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { auth, db } from "../services/firebaseConfig";
import { usePatient } from "../context/PatientContext";

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const VERDE = "#2E9E5B";
const ROXO = "#7B4FE0";
const LARANJA = "#E0A030";
const CINZA = "#5B6472";
const CINZA_BORDA = "#D9DEE8";
const CINZA_PLACEHOLDER = "#8A93A6";
const VERMELHO = "#D9455F";

const AVATARS: Record<string, any> = {
  "avatar-1": require("../../assets/avatar-1.png"),
  "avatar-2": require("../../assets/avatar-2.png"),
};

const genderOptions = [
  { label: "Outro", value: "Outro" },
  { label: "Feminino", value: "Feminino" },
  { label: "Masculino", value: "Masculino" },
];

function maskDate(value: string): string {
  const cleaned = value.replace(/\D/g, "").slice(0, 8);
  if (cleaned.length <= 2) return cleaned;
  if (cleaned.length <= 4) return `${cleaned.slice(0, 2)}/${cleaned.slice(2)}`;
  return `${cleaned.slice(0, 2)}/${cleaned.slice(2, 4)}/${cleaned.slice(4, 8)}`;
}

function calculateAgeFromFormattedDate(dateString: string): number | null {
  if (!dateString) return null;

  let day: number, month: number, year: number;

  if (dateString.includes("/")) {
    const parts = dateString.split("/");
    if (parts.length !== 3) return null;
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    year = parseInt(parts[2], 10);
  } else if (dateString.includes("-")) {
    const parts = dateString.split("-");
    if (parts.length !== 3) return null;
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    day = parseInt(parts[2], 10);
  } else {
    return null;
  }

  const birthDate = new Date(year, month, day);
  if (isNaN(birthDate.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();

  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age >= 0 ? age : null;
}

function formatDisplayDate(dateString: string): string {
  if (!dateString) return "";
  if (dateString.includes("/")) return dateString;
  if (dateString.includes("-")) {
    const [year, month, day] = dateString.split("-");
    if (year && month && day) return `${day}/${month}/${year}`;
  }
  return dateString;
}

interface PatientData {
  name: string;
  birthDate: string;
  gender: string;
  avatarId: string;
  phone?: string;
  notes?: string;
  accessCode: string;
  caregiverIds: string[];
}

interface CaregiverData {
  name: string;
  email: string;
  phone: string;
  vinculo: string;
  birthDate?: string;
}

export default function MeuPerfilScreen() {
  const navigation = useNavigation<any>();
  const { patientId } = usePatient();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [caregiver, setCaregiver] = useState<CaregiverData | null>(null);
  const [loading, setLoading] = useState(true);

  const [editPatientVisible, setEditPatientVisible] = useState(false);
  const [editCaregiverVisible, setEditCaregiverVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);

  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const [alertModalTitle, setAlertModalTitle] = useState("");
  const [alertModalMessage, setAlertModalMessage] = useState("");
  const [alertModalIcon, setAlertModalIcon] = useState<string>("checkmark-circle");
  const [alertModalColor, setAlertModalColor] = useState<string>(VERDE);

  const [pName, setPName] = useState("");
  const [pBirthDate, setPBirthDate] = useState("");
  const [pGender, setPGender] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pAvatarId, setPAvatarId] = useState("");
  const [savingPatient, setSavingPatient] = useState(false);

  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cBirthDate, setCBirthDate] = useState("");
  const [savingCaregiver, setSavingCaregiver] = useState(false);

  // Estados de Alteração de Senha
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordErrorMessage, setPasswordErrorMessage] = useState<string | null>(null);

  function showAlert(title: string, message: string, icon = "checkmark-circle", color = VERDE) {
    setAlertModalTitle(title);
    setAlertModalMessage(message);
    setAlertModalIcon(icon);
    setAlertModalColor(color);
    setAlertModalVisible(true);
  }

  async function loadData() {
    try {
      const patientSnap = await getDoc(doc(db, "patients", patientId));
      if (patientSnap.exists()) {
        const data = patientSnap.data() as PatientData;
        setPatient(data);
        setPName(data.name);
        setPBirthDate(data.birthDate);
        setPGender(data.gender);
        setPPhone(data.phone ?? "");
        setPAvatarId(data.avatarId);
      }

      const uid = auth.currentUser?.uid;
      if (uid) {
        const caregiverSnap = await getDoc(doc(db, "caregivers", uid));
        if (caregiverSnap.exists()) {
          const data = caregiverSnap.data() as CaregiverData;
          setCaregiver(data);
          setCName(data.name);
          setCPhone(data.phone);
          setCBirthDate(data.birthDate ?? "");
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [patientId]);

  function resetPasswordFields() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setPasswordErrorMessage(null);
  }

  async function handleSavePatient() {
    if (!pName || !pBirthDate || !pGender) {
      showAlert("Atenção", "Preencha nome, data de nascimento e gênero.", "alert-circle", VERMELHO);
      return;
    }
    setSavingPatient(true);
    try {
      await updateDoc(doc(db, "patients", patientId), {
        name: pName,
        birthDate: pBirthDate,
        gender: pGender,
        phone: pPhone,
        avatarId: pAvatarId,
      });
      await loadData();
      setEditPatientVisible(false);
      showAlert("Sucesso", "Informações do idoso atualizadas.");
    } catch {
      showAlert("Erro", "Não foi possível salvar. Tente novamente.", "alert-circle", VERMELHO);
    } finally {
      setSavingPatient(false);
    }
  }

  async function handleSaveCaregiver() {
    if (!cName || !cPhone) {
      showAlert("Atenção", "Preencha nome e telefone.", "alert-circle", VERMELHO);
      return;
    }
    const uid = auth.currentUser?.uid;
    if (!uid) return;

    setSavingCaregiver(true);
    try {
      await updateDoc(doc(db, "caregivers", uid), {
        name: cName,
        phone: cPhone,
        birthDate: cBirthDate,
      });
      await loadData();
      setEditCaregiverVisible(false);
      showAlert("Sucesso", "Suas informações foram atualizadas.");
    } catch {
      showAlert("Erro", "Não foi possível salvar. Tente novamente.", "alert-circle", VERMELHO);
    } finally {
      setSavingCaregiver(false);
    }
  }

  async function handleChangePassword() {
    setPasswordErrorMessage(null);

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setPasswordErrorMessage("Preencha todos os campos do formulário.");
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordErrorMessage("A nova senha deve ser diferente da senha atual. Utilize uma senha que não foi usada recentemente.");
      return;
    }

    if (newPassword.length < 6) {
      setPasswordErrorMessage("A nova senha precisa ter pelo menos 6 caracteres.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordErrorMessage("As senhas digitadas não coincidem.");
      return;
    }

    const user = auth.currentUser;
    if (!user || !user.email) {
      setPasswordErrorMessage("Sessão inválida. Faça login novamente.");
      return;
    }

    setChangingPassword(true);

    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);

      setChangingPassword(false);
      setPasswordModalVisible(false);
      resetPasswordFields();

      setTimeout(() => {
        showAlert("Sucesso", "Sua senha foi alterada com sucesso.", "checkmark-circle", VERDE);
      }, 200);

    } catch (error: any) {
      setChangingPassword(false);

      const errorCode = error?.code || "";

      if (
        errorCode === "auth/wrong-password" ||
        errorCode === "auth/invalid-credential" ||
        errorCode === "auth/invalid-password"
      ) {
        setPasswordErrorMessage("Senha atual incorreta. Verifique a senha digitada.");
      } else if (errorCode === "auth/requires-recent-login") {
        setPasswordErrorMessage("Por segurança, faça login novamente no aplicativo antes de alterar a senha.");
      } else if (errorCode === "auth/too-many-requests") {
        setPasswordErrorMessage("Muitas tentativas incorretas. Aguarde alguns instantes.");
      } else {
        setPasswordErrorMessage("Não foi possível alterar a senha. Tente novamente.");
      }
    }
  }

  async function handleCopyAccessCode() {
    if (!patient) return;
    await Clipboard.setStringAsync(patient.accessCode);
    showAlert("Copiado!", "O código de acesso foi copiado para a área de transferência.", "copy", AZUL);
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={AZUL} />
      </View>
    );
  }

  const age = patient ? calculateAgeFromFormattedDate(patient.birthDate) : null;
  const formattedDate = patient ? formatDisplayDate(patient.birthDate) : "";
  const familiaresCount = patient?.caregiverIds?.length ?? 0;

  const isConfirmTouched = confirmNewPassword.length > 0;
  const isPasswordsMatching = newPassword === confirmNewPassword;
  const isPasswordValidLength = newPassword.length >= 6;
  const isPasswordFormValid =
    currentPassword.length > 0 && isPasswordValidLength && isPasswordsMatching;

  return (
    <ScrollView
      style={styles.scrollWrapper}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={AZUL} />
        </TouchableOpacity>
        <View style={styles.headerTextWrapper}>
          <Text style={styles.title}>Meu perfil</Text>
          <Text style={styles.subtitle}>Gerencie suas informações</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {patient && (
        <View style={styles.patientCard}>
          <Image source={AVATARS[patient.avatarId]} style={styles.patientAvatar} />
          <View style={styles.patientInfo}>
            <Text style={styles.patientName}>{patient.name}</Text>
            <Text style={styles.patientDetails}>
              {age !== null ? `${age} anos` : ""} {age !== null && formattedDate ? "· " : ""}{formattedDate}
            </Text>
            <View style={styles.activeBadge}>
              <Ionicons name="checkmark-circle" size={13} color={VERDE} />
              <Text style={styles.activeBadgeText}>Perfil ativo e protegido</Text>
            </View>
          </View>
          <View style={styles.familyWrapper}>
            <Ionicons name="people-outline" size={20} color={AZUL_ESCURO} />
            <Text style={styles.familyText}>Familiares</Text>
            <Text style={styles.familyCount}>{familiaresCount} conectados</Text>
          </View>
        </View>
      )}

      <View style={styles.pillsRow}>
        <TouchableOpacity style={styles.pillButton} onPress={() => setEditPatientVisible(true)}>
          <Ionicons name="person-outline" size={16} color={AZUL_ESCURO} />
          <Text style={styles.pillText}>Editar idoso</Text>
          <Ionicons name="chevron-forward" size={14} color={AZUL_ESCURO} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.pillButton} onPress={() => setEditCaregiverVisible(true)}>
          <Ionicons name="lock-closed-outline" size={16} color={AZUL_ESCURO} />
          <Text style={styles.pillText}>Meus dados</Text>
          <Ionicons name="chevron-forward" size={14} color={AZUL_ESCURO} />
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionLabel}>Informações pessoais</Text>
      <View style={styles.infoCard}>
        <TouchableOpacity style={styles.infoRow} onPress={() => setEditCaregiverVisible(true)}>
          <Ionicons name="calendar-outline" size={20} color={ROXO} />
          <View style={styles.infoTextWrapper}>
            <Text style={styles.infoLabel}>Data de nascimento</Text>
            <Text style={styles.infoValue}>{formatDisplayDate(caregiver?.birthDate || "") || "Não informado"}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={CINZA} />
        </TouchableOpacity>
        <View style={styles.infoDivider} />
        <TouchableOpacity style={styles.infoRow} onPress={() => setEditCaregiverVisible(true)}>
          <Ionicons name="call-outline" size={20} color={VERDE} />
          <View style={styles.infoTextWrapper}>
            <Text style={styles.infoLabel}>Telefone</Text>
            <Text style={styles.infoValue}>{caregiver?.phone || "Não informado"}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={CINZA} />
        </TouchableOpacity>
        <View style={styles.infoDivider} />
        <View style={styles.infoRow}>
          <Ionicons name="mail-outline" size={20} color={AZUL} />
          <View style={styles.infoTextWrapper}>
            <Text style={styles.infoLabel}>E-mail</Text>
            <Text style={styles.infoValue}>{caregiver?.email}</Text>
          </View>
        </View>
      </View>

      <Text style={styles.sectionLabel}>Conta</Text>
      <View style={styles.infoCard}>
        <TouchableOpacity
          style={styles.infoRow}
          onPress={() => {
            resetPasswordFields();
            setPasswordModalVisible(true);
          }}
        >
          <Ionicons name="key-outline" size={20} color={AZUL} />
          <Text style={styles.infoRowText}>Alterar senha</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} />
        </TouchableOpacity>
        <View style={styles.infoDivider} />
        <TouchableOpacity style={styles.infoRow} onPress={() => setPrivacyModalVisible(true)}>
          <Ionicons name="shield-outline" size={20} color={ROXO} />
          <Text style={styles.infoRowText}>Privacidade</Text>
          <Ionicons name="chevron-forward" size={18} color={CINZA} />
        </TouchableOpacity>
      </View>

      {/* Modal — Editar Idoso */}
      <Modal visible={editPatientVisible} animationType="fade" transparent onRequestClose={() => setEditPatientVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCentered}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setEditPatientVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Editar informações do idoso</Text>
                <TouchableOpacity onPress={() => setEditPatientVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>
              <View style={styles.avatarRow}>
                {Object.entries(AVATARS).map(([id, source]) => (
                  <TouchableOpacity
                    key={id}
                    onPress={() => setPAvatarId(id)}
                    style={[styles.avatarWrapper, pAvatarId === id && styles.avatarWrapperSelected]}
                  >
                    <Image source={source} style={styles.avatarImage} resizeMode="cover" />
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Nome completo"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={pName}
                  onChangeText={setPName}
                />
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="calendar-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={pBirthDate}
                  onChangeText={(text) => setPBirthDate(maskDate(text))}
                  keyboardType="numeric"
                  maxLength={10}
                />
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="transgender-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <Dropdown
                  style={styles.dropdown}
                  placeholderStyle={styles.dropdownPlaceholder}
                  selectedTextStyle={styles.dropdownText}
                  data={genderOptions}
                  labelField="label"
                  valueField="value"
                  placeholder="Gênero"
                  value={pGender}
                  onChange={(item) => setPGender(item.value)}
                />
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="call-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Telefone (opcional)"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={pPhone}
                  onChangeText={setPPhone}
                  keyboardType="phone-pad"
                />
              </View>
              <TouchableOpacity style={styles.formButton} onPress={handleSavePatient} disabled={savingPatient}>
                {savingPatient ? <ActivityIndicator color="#fff" /> : <Text style={styles.formButtonText}>Salvar alterações</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal — Editar Cuidador */}
      <Modal visible={editCaregiverVisible} animationType="fade" transparent onRequestClose={() => setEditCaregiverVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCentered}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setEditCaregiverVisible(false)} />
          <View style={styles.centeredModalContent}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Meus dados</Text>
                <TouchableOpacity onPress={() => setEditCaregiverVisible(false)}>
                  <Ionicons name="close" size={24} color={CINZA} />
                </TouchableOpacity>
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Nome completo"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={cName}
                  onChangeText={setCName}
                />
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="calendar-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={cBirthDate}
                  onChangeText={(text) => setCBirthDate(maskDate(text))}
                  keyboardType="numeric"
                  maxLength={10}
                />
              </View>
              <View style={styles.inputContainer}>
                <Ionicons name="call-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Telefone"
                  placeholderTextColor={CINZA_PLACEHOLDER}
                  value={cPhone}
                  onChangeText={setCPhone}
                  keyboardType="phone-pad"
                />
              </View>
              <Text style={styles.noteText}>
                O e-mail de login não pode ser alterado por aqui por enquanto.
              </Text>
              <TouchableOpacity style={styles.formButton} onPress={handleSaveCaregiver} disabled={savingCaregiver}>
                {savingCaregiver ? <ActivityIndicator color="#fff" /> : <Text style={styles.formButtonText}>Salvar alterações</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal — Alterar Senha com Mensagens de Erro Diretas */}
      <Modal visible={passwordModalVisible} animationType="fade" transparent onRequestClose={() => setPasswordModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlayCentered}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.dismissAreaCenter} onPress={() => setPasswordModalVisible(false)} />
          <View style={styles.centeredModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Alterar senha</Text>
              <TouchableOpacity onPress={() => setPasswordModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>

            {/* Banner de Erro em Tempo Real */}
            {passwordErrorMessage && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={18} color={VERMELHO} />
                <Text style={styles.errorBannerText}>{passwordErrorMessage}</Text>
              </View>
            )}

            <View style={styles.inputContainer}>
              <Ionicons name="lock-closed-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Senha atual"
                placeholderTextColor={CINZA_PLACEHOLDER}
                secureTextEntry
                value={currentPassword}
                onChangeText={(text) => {
                  setCurrentPassword(text);
                  setPasswordErrorMessage(null);
                }}
              />
            </View>

            <View style={styles.inputContainer}>
              <Ionicons name="lock-closed-outline" size={20} color={CINZA_PLACEHOLDER} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Nova senha (mínimo 6 caracteres)"
                placeholderTextColor={CINZA_PLACEHOLDER}
                secureTextEntry
                value={newPassword}
                onChangeText={(text) => {
                  setNewPassword(text);
                  setPasswordErrorMessage(null);
                }}
              />
            </View>

            <View style={[
              styles.inputContainer,
              isConfirmTouched && !isPasswordsMatching && styles.inputContainerError
            ]}>
              <Ionicons name="lock-closed-outline" size={20} color={isConfirmTouched && !isPasswordsMatching ? VERMELHO : CINZA_PLACEHOLDER} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Confirmar nova senha"
                placeholderTextColor={CINZA_PLACEHOLDER}
                secureTextEntry
                value={confirmNewPassword}
                onChangeText={(text) => {
                  setConfirmNewPassword(text);
                  setPasswordErrorMessage(null);
                }}
              />
            </View>

            {isConfirmTouched && !isPasswordsMatching && (
              <View style={styles.errorFeedbackRow}>
                <Ionicons name="alert-circle" size={14} color={VERMELHO} />
                <Text style={styles.errorFeedbackText}>As senhas não coincidem.</Text>
              </View>
            )}

            {newPassword.length > 0 && !isPasswordValidLength && (
              <View style={styles.errorFeedbackRow}>
                <Ionicons name="information-circle-outline" size={14} color={LARANJA} />
                <Text style={[styles.errorFeedbackText, { color: LARANJA }]}>A nova senha precisa ter pelo menos 6 caracteres.</Text>
              </View>
            )}

            <TouchableOpacity
              style={[
                styles.formButton,
                !isPasswordFormValid && styles.formButtonDisabled
              ]}
              onPress={handleChangePassword}
              disabled={changingPassword || !isPasswordFormValid}
            >
              {changingPassword ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.formButtonText}>Alterar senha</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal — Privacidade */}
      <Modal visible={privacyModalVisible} animationType="slide" transparent onRequestClose={() => setPrivacyModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.dismissArea} onPress={() => setPrivacyModalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Privacidade</Text>
              <TouchableOpacity onPress={() => setPrivacyModalVisible(false)}>
                <Ionicons name="close" size={24} color={CINZA} />
              </TouchableOpacity>
            </View>
            <Text style={styles.codeLabel}>Código de acesso de {patient?.name}</Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{patient?.accessCode}</Text>
              <TouchableOpacity onPress={handleCopyAccessCode}>
                <Ionicons name="copy-outline" size={20} color={AZUL} />
              </TouchableOpacity>
            </View>
            <Text style={styles.noteText}>
              Compartilhe esse código com quem você confia para que essa pessoa também possa acompanhar {patient?.name}.
            </Text>
          </View>
        </View>
      </Modal>

      {/* Modal de Alerta Padronizado */}
      <Modal
        visible={alertModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setAlertModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.customModalContent}>
            <View style={styles.alertIconContainer}>
              <Ionicons name={alertModalIcon as any} size={48} color={alertModalColor} />
            </View>
            <Text style={styles.customModalTitle}>{alertModalTitle}</Text>
            <Text style={styles.customModalDescription}>{alertModalMessage}</Text>
            <TouchableOpacity
              style={[styles.primaryModalButton, { backgroundColor: alertModalColor === VERMELHO ? VERMELHO : AZUL }]}
              onPress={() => setAlertModalVisible(false)}
            >
              <Text style={styles.primaryModalButtonText}>Entendi</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollWrapper: { flex: 1, backgroundColor: "#fff" },
  container: {
    backgroundColor: "#fff",
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 100,
    flexGrow: 1,
  },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },

  header: {
    flexDirection: "row",
    alignItems: "center",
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
  headerTextWrapper: { flex: 1, alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700", color: AZUL_ESCURO },
  subtitle: { fontSize: 13, color: CINZA, marginTop: 2 },

  patientCard: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#F7F9FC",
    borderRadius: 16, padding: 14, marginBottom: 16,
  },
  patientAvatar: { width: 52, height: 52, borderRadius: 26 },
  patientInfo: { flex: 1, marginLeft: 12 },
  patientName: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO },
  patientDetails: { fontSize: 12, color: CINZA, marginTop: 2 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  activeBadgeText: { fontSize: 11, color: VERDE, fontWeight: "600" },
  familyWrapper: { alignItems: "center" },
  familyText: { fontSize: 10, color: CINZA },
  familyCount: { fontSize: 10, color: AZUL_ESCURO, fontWeight: "700" },

  pillsRow: { flexDirection: "row", gap: 10, marginBottom: 24 },
  pillButton: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#EAF1FF",
    borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14,
  },
  pillText: { fontSize: 12, fontWeight: "600", color: AZUL_ESCURO },

  sectionLabel: { fontSize: 15, fontWeight: "700", color: AZUL_ESCURO, marginBottom: 10 },
  infoCard: { backgroundColor: "#F7F9FC", borderRadius: 16, marginBottom: 24, paddingHorizontal: 14 },
  infoRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, gap: 12 },
  infoTextWrapper: { flex: 1 },
  infoLabel: { fontSize: 14, fontWeight: "600", color: "#1A1A1A" },
  infoValue: { fontSize: 12, color: CINZA, marginTop: 2 },
  infoRowText: { flex: 1, fontSize: 14, fontWeight: "600", color: "#1A1A1A" },
  infoDivider: { height: 1, backgroundColor: "#EDEDED" },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  dismissArea: { flex: 1 },
  modalContent: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: "85%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 17, fontWeight: "700", color: AZUL_ESCURO, flex: 1 },

  modalOverlayCentered: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  dismissAreaCenter: { ...StyleSheet.absoluteFill },
  centeredModalContent: {
    width: "88%",
    maxHeight: "85%",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 24,
  },

  avatarRow: { flexDirection: "row", justifyContent: "center", gap: 20, marginBottom: 16 },
  avatarWrapper: { width: 64, height: 64, borderRadius: 32, padding: 2, borderWidth: 2, borderColor: "transparent" },
  avatarWrapperSelected: { borderColor: AZUL },
  avatarImage: { width: "100%", height: "100%", borderRadius: 32 },

  inputContainer: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: CINZA_BORDA,
    borderRadius: 12, paddingHorizontal: 14, marginBottom: 14, height: 52,
  },
  inputContainerError: {
    borderColor: VERMELHO,
    backgroundColor: "#FFF8F8",
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, color: "#1A1A1A" },
  dropdown: { flex: 1, height: "100%" },
  dropdownPlaceholder: { color: CINZA_PLACEHOLDER, fontSize: 15 },
  dropdownText: { color: "#1A1A1A", fontSize: 15 },

  /* Banner de Erro em Tempo Real dentro do Modal de Senha */
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF0F0",
    borderWidth: 1,
    borderColor: "#FAD7D7",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    color: VERMELHO,
    fontWeight: "600",
    lineHeight: 16,
  },

  errorFeedbackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: -8,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  errorFeedbackText: {
    fontSize: 12,
    color: VERMELHO,
    fontWeight: "600",
  },

  formButton: { backgroundColor: AZUL, borderRadius: 12, height: 52, justifyContent: "center", alignItems: "center", marginTop: 4, marginBottom: 8 },
  formButtonDisabled: {
    backgroundColor: "#A0BCEB",
  },
  formButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  noteText: { fontSize: 12, color: CINZA, marginBottom: 12, lineHeight: 16 },

  codeLabel: { fontSize: 13, color: CINZA, marginBottom: 8 },
  codeBox: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    borderWidth: 1, borderColor: CINZA_BORDA, borderRadius: 12,
    paddingVertical: 14, paddingHorizontal: 18, marginBottom: 16,
  },
  codeText: { fontSize: 20, fontWeight: "bold", color: AZUL, letterSpacing: 3 },

  modalOverlayCenter: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  customModalContent: {
    width: "100%",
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
  alertIconContainer: {
    marginBottom: 12,
  },
  customModalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 8,
    textAlign: "center",
  },
  customModalDescription: {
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
});