// services/aiAssistant.ts

// Definida no arquivo .env.local (veja .env.example). Variáveis EXPO_PUBLIC_
// ainda vão dentro do app compilado, mas assim a chave não fica no código-fonte.
const GROQ_API_KEY = process.env.EXPO_PUBLIC_GROQ_API_KEY ?? "";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

export interface ChatHistoryItem {
  from: "user" | "assistant";
  text: string;
}

export interface AssistantContext {
  currentUserName: string;
  patientName: string;
  patientAge?: string | number;
  allPatientsList: string[];
  medsTakenTodayList: string[];
  medsPendingTodayList: string[];
  consultationsList: string[];
  familyMembersList: string[];
  nextReminderText: string;
}

export async function askAssistant(
  question: string,
  context: AssistantContext,
  history: ChatHistoryItem[] = []
): Promise<string> {
  if (!GROQ_API_KEY) {
    return "Configure a chave do Groq (EXPO_PUBLIC_GROQ_API_KEY) no arquivo .env.local e reinicie o Expo.";
  }

  const systemPrompt = `Você é o "Assistente Cuidado+", assistente virtual inteligente e acolhedor do aplicativo Cuidado+.
Você está conversando agora com o cuidador: ${context.currentUserName}.

DADOS CONTEXTUAIS DO SISTEMA EM TEMPO REAL:
- Idoso selecionado no momento: ${context.patientName} ${context.patientAge ? `(${context.patientAge} anos)` : ""}
- Todos os idosos vinculados ao perfil de ${context.currentUserName}: ${context.allPatientsList.length > 0 ? context.allPatientsList.join(", ") : context.patientName}
- Usuário atual conectado (quem está falando com você): ${context.currentUserName}
- Familiares e cuidadores conectados ao idoso atual (${context.patientName}): ${context.familyMembersList.length > 0 ? context.familyMembersList.join(", ") : "Apenas " + context.currentUserName}
- Medicamentos JÁ TOMADOS hoje por ${context.patientName}: ${context.medsTakenTodayList.length > 0 ? context.medsTakenTodayList.join(", ") : "Nenhum remédio registrado como tomado hoje"}
- Medicamentos PENDENTES hoje: ${context.medsPendingTodayList.length > 0 ? context.medsPendingTodayList.join(", ") : "Nenhuma dose pendente para hoje"}
- Próximo lembrete da rotina: ${context.nextReminderText}
- Consultas agendadas: ${context.consultationsList.length > 0 ? context.consultationsList.join("; ") : "Nenhuma consulta agendada"}

DIRETRIZES DE INTELIGÊNCIA E COMPORTAMENTO:
1. DISTINÇÃO: ${context.currentUserName} é o cuidador logado. ${context.patientName} é o idoso atualmente selecionado na tela.
2. OUTROS IDOSOS VINCULADOS: Se o cuidador perguntar se está vinculado a outros idosos ou quais idosos cuida, consulte e liste os nomes presentes em "Todos os idosos vinculados".
3. LIMITAÇÃO OPERACIONAL: Você é estritamente consultivo e informativo. Você NÃO pode agendar consultas, cadastrar remédios ou alterar registros no banco de dados. Se o cuidador pedir para "agendar consulta", "cadastrar remédio" ou "criar lembrete", recuse com gentileza e oriente-o a acessar a aba correspondente no app (abas 'Consultas', 'Medicamentos' ou 'Atividades').
4. DIRETRIZ DE SAÚDE: Você NÃO é médico. Não forneça diagnósticos, dosagens ou prescrições de remédios. Em situações de emergência grave, instrua acionar imediatamente o SAMU (192).
5. Mantenha respostas naturais, curtas e diretas (2 a 3 frases) em Português do Brasil.`;

  const formattedHistory = history.slice(-6).map((msg) => ({
    role: msg.from === "user" ? ("user" as const) : ("assistant" as const),
    content: msg.text,
  }));

  const body = JSON.stringify({
    model: "openai/gpt-oss-20b",
    messages: [
      { role: "system", content: systemPrompt },
      ...formattedHistory,
      { role: "user", content: question.trim() },
    ],
    temperature: 0.3,
    max_tokens: 500,
  });

  // Uma chamada com limite de tempo (sem isso o assistente podia ficar "digitando" para sempre)
  async function chamarGroq(): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      return await fetch(GROQ_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    let response = await chamarGroq();

    // 429 = muitas perguntas no mesmo minuto (limite do plano gratuito da Groq):
    // espera o tempo que a própria Groq indica (até 8 s) e tenta mais uma vez
    if (response.status === 429) {
      const espera = Math.min(Number(response.headers.get("retry-after")) || 4, 8);
      await new Promise((resolve) => setTimeout(resolve, espera * 1000));
      response = await chamarGroq();
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      console.log("Erro retornado pelo Groq:", response.status, JSON.stringify(data));
      if (response.status === 429) {
        return "Muitas perguntas ao mesmo tempo. Aguarde alguns segundos e pergunte de novo.";
      }
      return "O assistente está indisponível no momento. Tente novamente em instantes.";
    }

    if (data?.choices?.[0]?.message?.content) {
      return data.choices[0].message.content.trim();
    }

    return "Não consegui formular uma resposta no momento.";
  } catch (error: any) {
    console.log("Erro de conexão com o Groq:", error);
    if (error?.name === "AbortError") {
      return "O assistente demorou para responder. Tente novamente em instantes.";
    }
    return "Falha de conexão com a rede. Verifique sua internet.";
  }
}