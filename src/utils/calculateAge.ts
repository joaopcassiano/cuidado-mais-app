export function calculateAge(birthDate: string): number | null {
  const parts = birthDate.split("/");
  if (parts.length !== 3) return null;

  const [day, month, year] = parts.map(Number);
  const birth = new Date(year, month - 1, day);
  if (isNaN(birth.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const hasHadBirthdayThisYear =
    today.getMonth() > birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
  if (!hasHadBirthdayThisYear) age--;

  return age;
}