export function getInviteUrl(sessionCode: string, inviteUrl?: string): string {
  const normalizedCode = sessionCode.toUpperCase();
  const fallbackUrl = `${window.location.origin}/join/${normalizedCode}`;

  if (!inviteUrl) {
    return fallbackUrl;
  }

  try {
    const parsed = new URL(inviteUrl);
    const key = parsed.searchParams.get('key');
    if (!key) {
      return fallbackUrl;
    }
    return `${window.location.origin}/join/${normalizedCode}?key=${encodeURIComponent(key)}`;
  } catch {
    return fallbackUrl;
  }
}


export function getInviteKey(inviteUrl?: string): string | undefined {
  if (!inviteUrl) {
    return undefined;
  }

  try {
    const parsed = new URL(inviteUrl);
    return parsed.searchParams.get('key') || undefined;
  } catch {
    return undefined;
  }
}
