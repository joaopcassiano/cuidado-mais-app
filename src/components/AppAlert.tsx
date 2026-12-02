import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Modal from "./FramedModal";
import { Ionicons } from "@expo/vector-icons";

// Aviso padronizado do Cuidado+ (substitui os alertas nativos do iOS/Android).
//
// Por que existe: no iOS um <Modal> não abre por cima de outro <Modal> já aberto.
// Então, quando a tela está com um formulário (Modal) aberto, o aviso é desenhado
// DENTRO desse Modal (`modalAlert`); sem formulário aberto, usa um Modal próprio
// (`rootAlert`). Se um formulário acabou de fechar, espera a animação terminar.

const AZUL = "#1E5FD9";
const AZUL_ESCURO = "#0F3B99";
const CINZA = "#5B6472";
const VERMELHO = "#D9455F";

// Tempo da animação "fade" de fechamento de um Modal
const MODAL_CLOSE_DELAY = 450;

interface AlertData {
  title: string;
  message: string;
  icon: string;
  color: string;
}

function AlertCard({ data, onClose }: { data: AlertData; onClose: () => void }) {
  return (
    <View style={styles.card}>
      <View style={styles.iconContainer}>
        <Ionicons name={data.icon as any} size={48} color={data.color} />
      </View>
      <Text style={styles.title}>{data.title}</Text>
      {!!data.message && <Text style={styles.message}>{data.message}</Text>}
      <TouchableOpacity
        style={[styles.button, { backgroundColor: data.color === VERMELHO ? VERMELHO : AZUL }]}
        onPress={onClose}
        activeOpacity={0.8}
      >
        <Text style={styles.buttonText}>Entendi</Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * @param otherModalOpen true quando algum Modal da tela está aberto
 * @param defaults ícone e cor padrão desta tela
 */
export function useAppAlert(
  otherModalOpen: boolean,
  defaults: { icon?: string; color?: string } = {}
) {
  const defaultIcon = defaults.icon ?? "alert-circle";
  const defaultColor = defaults.color ?? VERMELHO;

  const [data, setData] = useState<AlertData | null>(null);
  const [rootVisible, setRootVisible] = useState(false);
  // Mantém o conteúdo durante a animação de saída do Modal
  const lastData = useRef<AlertData | null>(null);
  const prevModalOpen = useRef(otherModalOpen);
  const lastModalClose = useRef(0);

  useEffect(() => {
    if (prevModalOpen.current && !otherModalOpen) lastModalClose.current = Date.now();
    prevModalOpen.current = otherModalOpen;

    if (!data || otherModalOpen) {
      setRootVisible(false);
      return;
    }
    const wait = MODAL_CLOSE_DELAY - (Date.now() - lastModalClose.current);
    if (wait <= 0) {
      setRootVisible(true);
      return;
    }
    const timer = setTimeout(() => setRootVisible(true), wait);
    return () => clearTimeout(timer);
  }, [data, otherModalOpen]);

  const showAlert = useCallback(
    (title: string, message: string, icon?: string, color?: string) => {
      Keyboard.dismiss();
      const next = { title, message, icon: icon ?? defaultIcon, color: color ?? defaultColor };
      lastData.current = next;
      setData(next);
    },
    [defaultIcon, defaultColor]
  );

  const hideAlert = useCallback(() => {
    setData(null);
    setRootVisible(false);
  }, []);

  const shown = data ?? lastData.current;

  // Aviso quando nenhum formulário está aberto
  const rootAlert = (
    <Modal visible={rootVisible && !!data} transparent animationType="fade" onRequestClose={hideAlert}>
      <View style={styles.overlay}>{shown && <AlertCard data={shown} onClose={hideAlert} />}</View>
    </Modal>
  );

  // Aviso desenhado por cima do formulário aberto (colocar dentro de cada <Modal>)
  const modalAlert =
    data && otherModalOpen ? (
      <View style={[StyleSheet.absoluteFill, styles.overlay, styles.inModal]}>
        <AlertCard data={data} onClose={hideAlert} />
      </View>
    ) : null;

  return { showAlert, hideAlert, rootAlert, modalAlert };
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  inModal: { zIndex: 1000, elevation: 20 },
  card: {
    width: "88%",
    maxWidth: 420, // não estica na tela larga do computador (versão web)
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
  iconContainer: { marginBottom: 12 },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: AZUL_ESCURO,
    marginBottom: 8,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    color: CINZA,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  button: {
    backgroundColor: AZUL,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 25,
    width: "100%",
    alignItems: "center",
  },
  buttonText: { color: "#FFF", fontSize: 15, fontWeight: "600" },
});
