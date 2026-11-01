<p align="center">
  <img src="assets/logo-cuidadomais.png" alt="Cuidado+" width="180" />
</p>

<h1 align="center">Cuidado+</h1>

<p align="center">
  Aplicativo mobile para cuidadores e familiares acompanharem a rotina de saúde de idosos:
  medicamentos, atividades físicas, consultas, contatos de emergência e relatórios.
</p>

<p align="center">
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo" />
  <img alt="React Native 0.88" src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white" />
  <img alt="Firebase" src="https://img.shields.io/badge/Firebase-Auth%20%2B%20Firestore-FFCA28?logo=firebase&logoColor=black" />
</p>

---

## Sumário

- [Visão geral](#visão-geral)
- [Funcionalidades](#funcionalidades)
- [Stack](#stack)
- [Arquitetura](#arquitetura)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Modelo de dados (Firestore)](#modelo-de-dados-firestore)
- [Regras de segurança](#regras-de-segurança)
- [Notificações locais](#notificações-locais)
- [Assistente com IA](#assistente-com-ia)
- [Como rodar o projeto](#como-rodar-o-projeto)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Scripts](#scripts)
- [Limitações conhecidas](#limitações-conhecidas)

## Visão geral

O Cuidado+ centraliza as informações de cuidado de um idoso em um único lugar e permite que vários cuidadores (filhos, netos, profissionais) acompanhem o mesmo perfil ao mesmo tempo.

Cada idoso tem um **código de acesso** de 6 caracteres. Quem cria o perfil compartilha esse código (por WhatsApp ou pelo menu de compartilhamento do sistema) e os outros cuidadores entram no perfil com ele. Um mesmo cuidador pode acompanhar mais de um idoso e alternar entre eles.

Página de apresentação: <https://joaopcassiano.github.io/cuidado-mais-web/>

## Funcionalidades

| Área | O que faz |
| --- | --- |
| **Autenticação** | Cadastro e login com e-mail e senha, recuperação de senha por e-mail e sessão persistida no aparelho (o app abre direto no painel se já houver login). |
| **Perfil do idoso** | Criação do perfil (nome, data de nascimento, gênero, telefone, observações e avatar), geração do código de acesso e vínculo a um perfil existente pelo código. |
| **Início** | Painel do dia com medicamentos e atividades pendentes ou concluídos, próximas consultas, troca entre idosos vinculados e atalho para emergências. |
| **Medicamentos** | Cadastro com dosagem, horários e dias da semana, registro de dose tomada ou não tomada, encerramento/reativação e exclusão. |
| **Atividades físicas** | Cadastro com horário e dias da semana e registro diário (realizada ou ausente). |
| **Consultas** | Agendamento com especialidade, data, hora e local, e marcação como realizada ou ausência. |
| **Emergências** | Lista de contatos de emergência do idoso com ligação direta (`tel:`). |
| **Cuidadores familiares** | Lista de quem acompanha o idoso e remoção de cuidadores do perfil. |
| **Relatórios** | PDF diário, semanal ou mensal com medicamentos, atividades e consultas, gerado com `expo-print` e compartilhado com `expo-sharing`. |
| **Notificações** | Lembretes locais de medicamentos, atividades e consultas, que podem ser ligados e desligados por categoria. |
| **Meu perfil** | Edição dos dados do cuidador e do idoso, cópia do código de acesso e troca de senha com reautenticação. |
| **Assistente Cuidado+** | Chat com IA que responde perguntas sobre a rotina do idoso usando os dados reais do app. |

## Stack

| Camada | Tecnologia |
| --- | --- |
| Framework | [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/) + React Native 0.88 + React 19 |
| Linguagem | TypeScript |
| Navegação | React Navigation 7 (native stack + bottom tabs) |
| Backend | Firebase Authentication + Cloud Firestore (SDK web `firebase` v12) |
| Persistência local | `@react-native-async-storage/async-storage` (sessão do Firebase e preferências de notificação) |
| Notificações | `expo-notifications` (agendamento local, sem servidor de push) |
| PDF | `expo-print` + `expo-sharing` |
| IA | API da [Groq](https://groq.com/) (compatível com OpenAI), modelo `openai/gpt-oss-20b` |
| UI | `@expo/vector-icons` (Ionicons), `react-native-element-dropdown`, `expo-clipboard` |

## Arquitetura

```
index.js ─► App.js ─► SafeAreaProvider ─► AppNavigator
                                            │
             RootStack (não autenticado) ───┤
               Login · SignUp · CreateElderlyProfile · CaregiverSignup
               JoinExistingProfile · ProfileCreated
                                            │
             Dashboard ─► PatientProvider ──┘
                            │
                            ├─ MainTabNavigator
                            │    ├─ Início ─► HomeStack (HomeMain, Emergencias)
                            │    ├─ Atividades Físicas
                            │    ├─ Medicamentos
                            │    ├─ Consultas
                            │    └─ Mais ─► MaisStack (MaisHome, MeuPerfil,
                            │                          CuidadoresFamiliares, Notificacoes)
                            └─ AssistenteCuidadoMais
```

**Pontos principais:**

- **Rota inicial.** O `AppNavigator` escuta o primeiro evento de `onAuthStateChanged`. Se houver usuário logado, busca os idosos em que o `uid` está em `caregiverIds` e abre o `Dashboard`. Se não houver, abre o `Login`.
- **Estado global.** O `PatientContext` guarda o idoso selecionado (`patientId`), a lista de idosos vinculados (`patientIds`) e a função `refreshNotifications()`. Todas as telas autenticadas leem o idoso atual pelo hook `usePatient()`.
- **Acesso a dados.** As telas falam direto com o Firestore (`getDocs`, `addDoc`, `updateDoc`, `deleteDoc`), sempre filtrando por `patientId`. Não há camada de API intermediária.
- **Datas.** `src/utils/dateKeys.ts` gera as chaves de data no fuso local do aparelho (`AAAA-MM-DD` e `DD/MM/AAAA`). Isso evita o problema do `toISOString()`, que usa UTC e no Brasil "vira o dia" às 21h.

## Estrutura de pastas

```
.
├── App.js                  # Componente raiz
├── index.js                # Registro do app no Expo
├── app.json                # Configuração do Expo (ícones, splash, plugins)
├── firestore.rules         # Regras de segurança do Firestore
├── .env.example            # Modelo das variáveis de ambiente
├── assets/                 # Ícones, splash, avatares e ilustrações
└── src/
    ├── context/
    │   └── PatientContext.tsx      # Idoso selecionado + reagendamento de lembretes
    ├── navigation/
    │   ├── AppNavigator.tsx        # Stack raiz e decisão da rota inicial
    │   ├── MainTabNavigator.tsx    # Abas inferiores
    │   ├── HomeStackNavigator.tsx  # Início + Emergências
    │   └── MaisStackNavigator.tsx  # Perfil, cuidadores e notificações
    ├── screens/                    # Uma tela por arquivo
    ├── services/
    │   ├── firebaseConfig.ts       # Inicialização do Firebase (Auth + Firestore)
    │   └── aiAssistant.ts          # Integração com a API da Groq
    ├── types/
    │   └── navigation.ts           # Tipos compartilhados entre telas
    └── utils/
        ├── calculateAge.ts
        ├── dateKeys.ts             # Datas no fuso local
        ├── generateAccessCode.ts   # Código de acesso de 6 caracteres
        ├── notifications.ts        # Agendamento de lembretes locais
        └── timelineLogger.ts       # Registro de eventos na linha do tempo
```

## Modelo de dados (Firestore)

Todas as coleções ficam na raiz do banco. Os dados do dia a dia são ligados ao idoso pelo campo `patientId`.

| Coleção | Descrição | Campos principais |
| --- | --- | --- |
| `caregivers` | Cuidador (id = `uid` do Firebase Auth) | `name`, `email`, `phone`, `vinculo`, `createdAt` |
| `patients` | Idoso | `name`, `birthDate`, `gender`, `phone`, `notes`, `avatarId`, `accessCode`, `caregiverIds[]` |
| `medications` | Medicamento cadastrado | `patientId`, `name`, `dosage`, `times[]`, `daysOfWeek[]`, `status` (`active` \| `ended`) |
| `medicationLogs` | Registro de dose | `patientId`, `medicationId`, `date`, `time`, `status` (`taken` \| `missed`) |
| `activities` | Atividade física | `patientId`, `name`, `time`, `daysOfWeek[]` |
| `activityLogs` | Registro diário da atividade | `patientId`, `activityId`, `date`, `status` (`completed` \| `absent`) |
| `consultations` | Consulta | `patientId`, `specialty`, `date` (`DD/MM/AAAA`), `time`, `location`, `status` (`scheduled` \| `completed` \| `missed`) |
| `emergencyContacts` | Contato de emergência | `patientId`, `name`, `parentesco`, `phone`, `email` |
| `timelineEvents` | Histórico de ações dos cuidadores | `patientId`, `caregiverId`, `caregiverName`, `message`, `type`, `createdAt` |

Os dias da semana são gravados como `Seg`, `Ter`, `Qua`, `Qui`, `Sex`, `Sáb` e `Dom`.

## Regras de segurança

O arquivo [`firestore.rules`](firestore.rules) define:

- **Toda** leitura e escrita exige usuário autenticado.
- `caregivers/{uid}`: qualquer cuidador logado pode ler, mas só o dono do documento pode criar ou alterar. Exclusão bloqueada.
- `patients/{id}`:
  - na criação, quem cria precisa estar em `caregiverIds`;
  - cuidadores já vinculados podem editar o perfil;
  - outros usuários só podem **se adicionar** a `caregiverIds` (fluxo de entrar pelo código de acesso). A regra confere que nenhum outro campo mudou e que apenas o próprio `uid` foi incluído;
  - exclusão bloqueada.
- Coleções de rotina (`medications`, `medicationLogs`, `activities`, `activityLogs`, `consultations`, `emergencyContacts`, `timelineEvents`): leitura e escrita para usuários logados.

Para aplicar: **Firebase Console › Firestore Database › Regras**, cole o conteúdo do arquivo e clique em **Publicar**.

## Notificações locais

Implementadas em [`src/utils/notifications.ts`](src/utils/notifications.ts):

- Não há servidor de push. Os lembretes são **agendados no próprio aparelho** a partir dos dados do Firestore.
- `rescheduleAllNotifications(patientIds)` cancela todos os agendamentos e recria os lembretes de todos os idosos vinculados. Ela roda ao entrar no app e sempre que um medicamento, atividade ou consulta é criado, editado ou removido (via `refreshNotifications()` do contexto).
- Medicamentos e atividades usam gatilho `DAILY` quando valem para todos os dias e `WEEKLY` (um por dia escolhido) nos outros casos. O gatilho `CALENDAR` não funciona no Android.
- Consultas futuras com status `scheduled` usam gatilho `DATE`.
- No Android é criado o canal `lembretes` com importância alta.
- As preferências (geral, medicamentos, atividades, consultas) ficam no AsyncStorage, na chave `@cuidadomais:notificationSettings`.
- Na versão web, o agendamento é ignorado.

## Assistente com IA

Implementado em [`src/services/aiAssistant.ts`](src/services/aiAssistant.ts) e [`AssistenteCuidadoMaisScreen.tsx`](src/screens/AssistenteCuidadoMaisScreen.tsx):

- A tela monta um **contexto em tempo real**: cuidador logado, idoso selecionado e idade, outros idosos vinculados, familiares conectados, medicamentos tomados e pendentes no dia, próximo lembrete e consultas agendadas.
- Esse contexto vai no *system prompt*, junto com as últimas 6 mensagens do histórico, para a API de chat da Groq (`temperature: 0.3`, `max_tokens: 500`).
- O assistente é **apenas consultivo**: não altera dados, não faz diagnósticos nem indica dosagens, e em emergências orienta ligar para o SAMU (192).

## Como rodar o projeto

### Pré-requisitos

- Node.js 20 ou superior e npm
- App **Expo Go** no celular, ou um emulador Android ou simulador iOS
- Um projeto no Firebase com **Authentication (e-mail/senha)** e **Cloud Firestore** ativados
- (Opcional) Uma chave da [Groq](https://console.groq.com/keys) para o assistente

### Passo a passo

```bash
git clone https://github.com/joaopcassiano/cuidado-mais-app.git
cd cuidado-mais-app
npm install
```

1. Crie o arquivo de ambiente a partir do modelo:

   ```bash
   cp .env.example .env.local
   ```

2. Preencha `EXPO_PUBLIC_GROQ_API_KEY` no `.env.local`.
3. Para usar outro projeto Firebase, troque o objeto `firebaseConfig` em [`src/services/firebaseConfig.ts`](src/services/firebaseConfig.ts) e publique as regras de [`firestore.rules`](firestore.rules).
4. Inicie o servidor de desenvolvimento:

   ```bash
   npx expo start
   ```

5. Leia o QR code com o Expo Go, ou pressione `a` (Android), `i` (iOS) ou `w` (web) no terminal.

> Se o celular não estiver na mesma rede do computador, use `npx expo start --tunnel` (o `@expo/ngrok` já está nas dependências de desenvolvimento).

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `EXPO_PUBLIC_GROQ_API_KEY` | Só para o assistente | Chave da API da Groq. Sem ela, o assistente mostra uma mensagem pedindo a configuração. |

O `.env.local` está no `.gitignore` e não deve ser versionado.

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm start` | Inicia o Metro/Expo (`expo start`) |
| `npm run android` | Inicia e abre no Android |
| `npm run ios` | Inicia e abre no iOS |
| `npm run web` | Inicia a versão web |

## Limitações conhecidas

- Variáveis `EXPO_PUBLIC_*` são embutidas no app compilado. Em produção, a chamada à Groq deveria passar por um backend próprio (por exemplo, Cloud Functions) para não expor a chave.
- As coleções de rotina aceitam leitura e escrita de qualquer usuário logado. Uma evolução natural é conferir se o `uid` está em `caregiverIds` do idoso referenciado por `patientId`.
- Notificações são locais e não funcionam na versão web.
- Algumas dependências do `package.json` (`@emailjs/browser`, `expo-image-picker`, `expo-linear-gradient`, `@react-native-picker/picker`) não são usadas no código atual.
