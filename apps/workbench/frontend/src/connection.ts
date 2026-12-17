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
let paired: ConnectionConfig | undefined;
let workspaceId = '';
export function currentWorkspace() { return workspaceId; }
let sessionToken = '';
export function setSessionToken(token: string) { sessionToken = token; }

/** 是否运行在 Tauri 容器内（而非浏览器） */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function loadConnection(): ConnectionConfig {
  if (paired) return { ...paired };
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

export function normalizeRemoteBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

function normalizeConnection(config: ConnectionConfig): ConnectionConfig {
  return { ...config, remoteBase: normalizeRemoteBase(config.remoteBase) };
}

export function saveConnection(config: ConnectionConfig): void {
  paired = normalizeConnection(config);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...paired, token: '' }));
}

/** 同步保存到 localStorage，并在 Tauri 桌面端写入 ~/.slp-workbench/connection.json。 */
export async function persistConnection(config: ConnectionConfig): Promise<void> {
  const normalized = normalizeConnection(config);
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('save_connection_config', { config: normalized });
  }
  saveConnection(normalized);
}

export interface ConnectionInfo {
  ok: boolean;
  message: string;
  device: string;
  version: string;
  latencyMs: number;
  workspaceId?: string;
}

function internalToken(): string {
  if (typeof document !== 'undefined') {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="slp-token"]');
    if (meta?.getAttribute('content')) return meta.getAttribute('content') ?? '';
  }
  if (typeof window === 'undefined') return '';
  return (
    sessionToken ||
    ((import.meta.env.VITE_SLP_TOKEN as string | undefined) ?? '')
  );
}

/** 探测连接并返回服务器设备名、版本与延迟。 */
export async function inspectConnection(config: ConnectionConfig): Promise<ConnectionInfo> {
  const failed = (message: string, latencyMs = 0): ConnectionInfo => ({
    ok: false,
    message,
    device: '',
    version: '',
    latencyMs,
  });

  if (config.mode === 'remote' && !config.remoteBase.trim()) {
    return failed('请填写远程后端地址');
  }
  if (isTauri() && config.mode === 'remote' && !config.token.trim()) {
    return failed('远程模式需要填写访问令牌');
  }

  const base = isTauri()
    ? config.mode === 'remote'
      ? normalizeRemoteBase(config.remoteBase)
      : LOCAL_BASE
    : '';
  if (base) {
    try {
      const parsed = new URL(base);
      if (parsed.username || parsed.password || parsed.search || parsed.hash || !/^https?:$/.test(parsed.protocol)) {
        return failed('后端地址格式无效：请填写 http:// 或 https:// 开头的地址');
      }
    } catch {
      return failed('后端地址格式无效：请填写完整地址，例如 http://100.96.210.55:8780');
    }
  }
  const headers: HeadersInit = {};
  const token = config.mode === 'remote' ? config.token.trim() : internalToken();
  if (token) {
    headers['X-SLP-Token'] = token;
  }

  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(`${base}/api/meta`, { headers, redirect: 'error', signal: controller.signal });
    const latencyMs = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started,
    );
    if (response.status === 401 || response.status === 403) {
      return failed(
        config.mode === 'remote'
          ? '令牌无效或缺失：请填写与服务端一致的访问令牌'
          : '后端拒绝了访问令牌：8780 可能被开发预览或其他实例占用',
        latencyMs,
      );
    }
    if (!response.ok) return failed(`后端返回 ${response.status}`, latencyMs);
    const data = (await response.json()) as { version?: string; device?: string; workspace_id?: string };
    if (!data.version) return failed('后端响应异常', latencyMs);
    return {
      ok: true,
      message: '',
      device:
        typeof data.device === 'string' ? data.device.replace(/\.local$/i, '') : '',
      version: data.version,
      workspaceId: data.workspace_id,
      latencyMs,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return failed('连接超时：请确认后端已启动、Tailscale 已连接');
    }
    return failed('无法连接到后端：请检查地址、端口与网络');
  } finally {
    clearTimeout(timer);
  }
}

/** 探测候选配置是否可用；返回空串表示成功。 */
export async function probeConnection(config: ConnectionConfig): Promise<string> {
  const info = await inspectConnection(config);
  if (info.ok) workspaceId = info.workspaceId || '';
  return info.ok ? '' : info.message;
}

export function clearConnection(): void {
  paired = undefined;
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * API 基址：
 * - 浏览器（开发/网页预览）：空字符串，走相对路径 + vite 代理
 * - Tauri + 本机模式：http://127.0.0.1:8780
 * - Tauri + 远程模式：用户配置的地址
 */
// 当前窗口绑定单一服务，切换在重新加载后生效。
let active: ConnectionConfig | undefined;
export function activeConnection() {
  return active ??= loadConnection();
}

export function apiBase(): string {
  if (!isTauri()) return '';
  const config = activeConnection();
  if (config.mode === 'remote') {
    return normalizeRemoteBase(config.remoteBase);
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
  const config = activeConnection();
  if (isTauri() && config.mode === 'remote') {
    return config.token.trim();
  }
  // 本地凭据只保留在本次窗口的内存中。
  return sessionToken;
}
