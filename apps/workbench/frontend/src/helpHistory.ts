/** 使用咨询历史：本地持久化最近问答 */

export interface HelpExchange {
  id: string;
  question: string;
  answer: string;
  mode: 'local' | 'remote';
  model: string;
  createdAt: string;
}

const STORAGE_KEY = 'slp-help-history';
const MAX_ITEMS = 200;

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadHelpHistory(): HelpExchange[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        item =>
          item &&
          typeof item.id === 'string' &&
          typeof item.question === 'string' &&
          typeof item.answer === 'string' &&
          typeof item.createdAt === 'string',
      )
      .map(item => {
        const mode: HelpExchange['mode'] = item.mode === 'remote' ? 'remote' : 'local';
        return {
          id: String(item.id),
          question: String(item.question),
          answer: String(item.answer),
          mode,
          model: typeof item.model === 'string' ? item.model : '',
          createdAt: String(item.createdAt),
        };
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function appendHelpExchange(
  input: Omit<HelpExchange, 'id' | 'createdAt'> & { createdAt?: string },
): HelpExchange {
  const entry: HelpExchange = {
    id: makeId(),
    question: input.question,
    answer: input.answer,
    mode: input.mode,
    model: input.model,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
  try {
    const next = [entry, ...loadHelpHistory()].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 存储不可用时仅保留当前会话
  }
  return entry;
}

export function formatHelpTime(iso: string, full = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (full) {
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
