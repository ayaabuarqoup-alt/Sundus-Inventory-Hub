/** Invitation secrets live only in URL fragments and in component memory. */
export function invitationTokenFromLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const token = new URLSearchParams(url.hash.slice(1)).get("invite");
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  } catch { return null; }
}

export function pinPairValid(pin: string, confirm: string): boolean {
  return /^[0-9]{4}$/.test(pin) && pin === confirm;
}
