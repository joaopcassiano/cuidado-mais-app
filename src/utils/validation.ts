// Validações compartilhadas entre as telas

// Data de nascimento "DD/MM/AAAA": precisa existir (31/02 não) e não pode ser futura
export function isValidBirthDate(dateString: string): boolean {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dateString)) return false;
  const [day, month, year] = dateString.split("/").map((p) => parseInt(p, 10));
  if (year < 1900) return false;
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date <= new Date()
  );
}

// Telefone com máscara "+55 (XX) 9XXXX-XXXX": vazio quando só tem o prefixo do país
export function isPhoneEmpty(phone: string): boolean {
  return phone.replace(/\D/g, "").length <= 2;
}
