// Datas sempre no horário local do aparelho (toISOString usa UTC e,
// no Brasil, "vira o dia" às 21h).

const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const pad = (n: number) => String(n).padStart(2, "0");

// "AAAA-MM-DD" (formato gravado nos logs)
export function todayKeyISO(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// "DD/MM/AAAA"
export function todayKeyBR(date: Date = new Date()): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

// "Seg", "Ter", ... "Dom"
export function todayWeekday(date: Date = new Date()): string {
  return DIAS_SEMANA[(date.getDay() + 6) % 7];
}
