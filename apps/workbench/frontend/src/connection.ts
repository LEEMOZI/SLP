/** 后端连接配置：本机 / 远程，持久化在 localStorage。 */

export type ConnectionMode = 'local' | 'remote';

export interface ConnectionConfig {
  mode: ConnectionMode;
  /** 远程模式下的完整地址，例如 http://studio.tailnet:8780 */
  remoteBase: string;
  /** 远程模式下的访问令牌（X-SLP-Token） */
  token: string;
}

const STORAGE_KEY = 'slp-connection';
const LOCAL_BASE = 'http://127.0.0.1:8780';
const LOCAL_TOKEN_KEY = 'slp-workbench-token';

/** 是否运行在 Tauri 容器内（而非浏览器） */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function loadConnection(): ConnectionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionConfig>;
      return {
        mode: parsed.mode === 'remote' ? 'remote' : 'local',
        remoteBase: typeof parsed.remoteBase === 'string' ? parsed.remoteBase : '',
        token: typeof parsed.token === 'string' ? parsed.token : '',
      };
    }
  } catch {
    // 配置损坏时回退到默认
  }
  return { mode: 'local', remoteBase: '', token: '' };
}

export function saveConnection(config: ConnectionConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearConnection(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * API 基址：
 * - 浏览器（开发/网页预览）：空字符串，走相对路径 + vite 代理
 * - Tauri + 本机模式：http://127.0.0.1:8780
 * - Tauri + 远程模式：用户配置的地址
 */
export function apiBase(): string {
  if (!isTauri()) return '';
  const config = loadConnection();
  if (config.mode === 'remote') {
    return config.remoteBase.replace(/\/+$/, '');
  }
  return LOCAL_BASE;
}

/** 统一的 URL 拼接：base 为空时保持相对路径 */
export function apiUrl(path: string): string {
  const base = apiBase();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

/** 请求令牌：远程模式用用户配置；本机模式沿用原有注入方式 */
export function apiToken(): string {
  if (typeof window === 'undefined') return '';
  const config = loadConnection();
  if (config.mode === 'remote' && config.token.trim()) {
    return config.token.trim();
  }
  // 兼容已有实现：打包环境由 Tauri 注入到 localStorage
  return localStorage.getItem(LOCAL_TOKEN_KEY) ?? '';
}
