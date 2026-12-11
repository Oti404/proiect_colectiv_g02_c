/** Vârsta în ani, față de `referenceIso` (implicit: acum). `null` dacă nu știm data nașterii. */
function dogAgeYears(birthDate: string | null, referenceIso: string): number | null {
  if (!birthDate) {
    return null;
  }
  const birth = new Date(birthDate);
  const ref = new Date(referenceIso);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(ref.getTime())) {
    return null;
  }
  const diffMs = ref.getTime() - birth.getTime();
  if (diffMs < 0) {
    return 0;
  }
  return diffMs / (1000 * 60 * 60 * 24 * 365.25);
}

/** Eticheta de vârstă afișată: „5 mo”, „1 yr”, „3 yrs”. Grupa de vârstă o dă API-ul. */
export function formatDogAge(
  birthDate: string | null,
  referenceIso: string = new Date().toISOString(),
): string {
  const years = dogAgeYears(birthDate, referenceIso);
  if (years === null) {
    return 'Age unknown';
  }
  if (years < 1) {
    const months = Math.max(1, Math.round(years * 12));
    return `${months} mo`;
  }
  const wholeYears = Math.floor(years);
  return wholeYears === 1 ? '1 yr' : `${wholeYears} yrs`;
}
