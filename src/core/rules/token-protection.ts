/**
 * Token protection sign-in session status codes, as documented by Microsoft in "Deploy token
 * protection on Windows" (learn.microsoft.com/entra/identity/conditional-access/
 * deployment-guide-token-protection-windows), retrieved 2026-12-20. No other codes are documented.
 */
const CODES: Record<number, string> = {
  1002: 'unbound because the device has no Microsoft Entra device state',
  1003: "unbound because the device's Microsoft Entra state doesn't meet the token protection requirements",
  1005: 'unbound for other, unspecified reasons',
  1006: 'unbound because the operating system version is not supported',
  1008: "unbound because the client isn't integrated with the platform broker (such as Windows Account Manager)",
};

export function tokenProtectionMeaning(code: number | null): string | null {
  if (code === null) return null;
  return CODES[code] ?? `status code ${code}, which Microsoft's documentation doesn't describe`;
}
