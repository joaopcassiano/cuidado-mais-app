// Ajuda a entender falhas do Firebase: registra o erro completo no terminal do
// Expo e devolve um trecho curto com o código para mostrar ao usuário.

export function logError(context: string, error: unknown) {
  // console.log (e não console.error): aparece no terminal do Expo, mas não abre
  // a caixa vermelha de erro do modo de desenvolvimento por cima do app
  console.log(`[Cuidado+] ${context}:`, error);
}

export function errorSuffix(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "permission-denied") {
    return "\n\n(Sem permissão no banco de dados. Confira as regras do Firestore.)";
  }
  if (code === "unavailable") {
    return "\n\n(Sem conexão com o servidor. Verifique a internet.)";
  }
  return code ? `\n\n(Código do erro: ${code})` : "";
}
