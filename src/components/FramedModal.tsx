import React from "react";
import { Modal, ModalProps, Platform, StyleSheet, View } from "react-native";

// Modal do app. No navegador (versão web), o app aparece como um celular
// centralizado (App.js), mas o <Modal> do react-native-web cobre a página
// inteira: no computador os formulários ficavam esticados na tela toda.
// Aqui o conteúdo do Modal fica limitado à mesma largura do "celular".
// No Android e no iOS é o Modal normal, sem nenhuma diferença.
export default function FramedModal(props: ModalProps) {
  if (Platform.OS !== "web") return <Modal {...props} />;
  const { children, ...rest } = props;
  return (
    <Modal {...rest}>
      <View style={styles.frame}>{children}</View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
});
