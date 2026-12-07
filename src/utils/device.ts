import type { PlatformKind } from '../types/todo';

const SPACE_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;

export function isValidSpaceId(value: string): boolean {
  return SPACE_ID_REGEX.test(value);
}

export function generateRandomId(prefix = 'cl'): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 12);
  return `${prefix}_${token}`;
}

export function parseSpaceIdInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const fromQuery = parsed.searchParams.get('space')?.trim() ?? '';
      return isValidSpaceId(fromQuery) ? fromQuery : null;
    } catch {
      return null;
    }
  }

  return isValidSpaceId(trimmed) ? trimmed : null;
}

export function detectDeviceMeta(): {
  clientId: string;
  platform: PlatformKind;
  label: string;
} {
  const storageKey = 'clearlist_client_id';
  let clientId = '';
  try {
    clientId = localStorage.getItem(storageKey) ?? '';
    if (!clientId || !/^[a-zA-Z0-9_-]{6,48}$/.test(clientId)) {
      clientId = generateRandomId('dev');
      localStorage.setItem(storageKey, clientId);
    }
  } catch {
    clientId = generateRandomId('dev');
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let platform: PlatformKind = 'desktop';
  if (/iPad|Tablet|PlayBook/i.test(ua) || (ua.includes('Android') && !ua.includes('Mobile'))) {
    platform = 'tablet';
  } else if (/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) {
    platform = 'mobile';
  }

  let os = 'Web';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const prefix = platform === 'mobile' ? 'Mobile' : platform === 'tablet' ? 'Tablet' : 'Desktop';
  return {
    clientId,
    platform,
    label: `${prefix} · ${os} (${browser})`,
  };
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDueDateLabel(dueDate: string | null): {
  text: string;
  isOverdue: boolean;
  isToday: boolean;
} | null {
  if (!dueDate) return null;
  const today = getTodayIso();
  const tomorrow = getTomorrowIso();

  if (dueDate === today) {
    return { text: 'Due Today', isOverdue: false, isToday: true };
  }
  if (dueDate === tomorrow) {
    return { text: 'Due Tomorrow', isOverdue: false, isToday: false };
  }

  const isOverdue = dueDate < today;
  const [y, m, d] = dueDate.split('-').map(Number);
  const parsed = new Date(y, (m || 1) - 1, d || 1);
  const formatted = parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  return {
    text: isOverdue ? `Overdue · ${formatted}` : `Due ${formatted}`,
    isOverdue,
    isToday: false,
  };
}
