import type {
  AffectedCitation,
  AgentEventList,
  AgentRunDetail,
  AgentRunList,
  AgentRuntimeSettings,
  WorkspaceAgentRunPayload,
  AgentRuntimeSettingsState,
  AgentSkillConfig,
  AgentSkillList,
  AgentTestResult,
  Capabilities,
  CaseDashboardData,
  CaseItem,
  CaseList,
  CaseUpdatePayload,
  ClientCreatePayload,
  ClientItem,
  ClientList,
  ClientUpdatePayload,
  ConsultationItem,
  ConsultationList,
  ContactCreate,
  ContactItem,
  ContactList,
  ContractReviewCreate,
  ContractReviewDetail,
  ContractReviewList,
  DeliveryList,
  DeliveryVersion,
  DemoOutcome,
  DocumentTemplateList,
  EvidenceDetail,
  FactSheet,
  FactSheetList,
  CaseFacts,
  FileEntryList,
  HomeData,
  HomeItemList,
  LitigationDocumentCreate,
  LitigationDocumentDetail,
  LitigationDocumentList,
  Material,
  MaterialDetail,
  MaterialList,
  MaterialUploadResult,
  McpServerConfig,
  McpServerList,
  ModelProfile,
  ModelSettingsState,
  ModelUsageResponse,
  ReadinessReport,
  RedlineExportResult,
  RiskDecision,
  RiskDecisionList,
  RiskDecisionUpsert,
  CitationIssue,
  SearchAttemptView,
  SearchCreate,
  SearchHistory,
  SegmentList,
  SummaryCreate,
  SummaryDetail,
  SummaryList,
  SummarySourcesUpdate,
  TaskDetail,
  TaskItem,
  TaskList,
  TaskTemplateList,
  TemplateCreatePayload,
  TemplateDetail,
  TemplateRenderResult,
  TemplateVersionItem,
  TemplateVersionPayload,
  TemplateTaskCreate,
  TimelinePage,
  Deadline,
  AuditLog,
  InboxItem,
  ExtractionTable,
  ExtractionCell,
  PlaybookRule,
} from "./types";
import type { AgentConfig, AgentTaskRecord } from "./agents";

export class ApiRequestError extends Error {
  status: number;
  code: string | null;
  duplicates: Material[];
  affected: AffectedCitation[];
  issues: CitationIssue[];

  constructor(
    message: string,
    status: number,
    code: string | null = null,
    duplicates: Material[] = [],
    affected: AffectedCitation[] = [],
    issues: CitationIssue[] = [],
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.duplicates = duplicates;
    this.affected = affected;
    this.issues = issues;
  }
}

/**
 * 阶段 1.4：工作台 API 内部 token。
 * 分发版：后端在 index.html 注入 <meta name="slp-token">（跨源页面读不到）；
 * 开发版：start.sh 导出 VITE_SLP_TOKEN 给 vite。
 * 未配置时为空串，后端同样跳过校验（开发/测试模式）。
 */
function resolveInternalToken(): string {
  if (typeof document !== "undefined") {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="slp-token"]');
    const fromMeta = meta?.getAttribute("content");
    if (fromMeta) return fromMeta;
  }
  return (import.meta.env.VITE_SLP_TOKEN as string | undefined) ?? "";
}

const INTERNAL_TOKEN = resolveInternalToken();

// 连接层：Tauri 本机/远程模式需要绝对地址；浏览器保持相对路径
import { isTauri, apiToken, apiUrl } from './connection';

export function baseToken(): string {
  return isTauri() ? apiToken() : INTERNAL_TOKEN;
}

const REQUEST_TIMEOUT_MS = 20_000;
const GET_RETRIES = 1;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(
  url: string,
  init?: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (typeof init?.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = baseToken();
  if (token) {
    headers.set("X-SLP-Token", token);
  }

  // 只对幂等的 GET 做一次重试，避免重复写入
  const method = (init?.method ?? "GET").toUpperCase();
  const attempts = method === "GET" ? GET_RETRIES + 1 : 1;
  let response: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      response = await fetchWithTimeout(apiUrl(url), { ...init, headers }, timeoutMs);
      if (response.status >= 500 && attempt < attempts - 1) {
        continue;
      }
      break;
    } catch (error) {
      lastError = error;
      if (attempt >= attempts - 1) break;
    }
  }

  if (!response) {
    const aborted = lastError instanceof DOMException && lastError.name === "AbortError";
    throw new ApiRequestError(
      aborted ? "请求超时：请检查网络或后端服务" : "网络错误：无法连接后端",
      0,
    );
  }
  if (!response.ok) {
    let message = `请求失败（${response.status}）`;
    let code: string | null = null;
    let duplicates: Material[] = [];
    let affected: AffectedCitation[] = [];
    let issues: CitationIssue[] = [];
    try {
      const payload = await response.json();
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (payload.detail && typeof payload.detail === "object") {
        if (typeof payload.detail.message === "string") message = payload.detail.message;
        if (typeof payload.detail.code === "string") code = payload.detail.code;
        if (Array.isArray(payload.detail.duplicates)) duplicates = payload.detail.duplicates;
        if (Array.isArray(payload.detail.affected)) affected = payload.detail.affected;
        if (Array.isArray(payload.detail.issues)) issues = payload.detail.issues;
      }
    } catch {
      // 保留 HTTP 状态错误。
    }
    throw new ApiRequestError(message, response.status, code, duplicates, affected, issues);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export function createRequestKey() {
  return crypto.randomUUID();
}

export const api = {
  getMeta: () => request<{ name: string; version: string; device?: string; released_at?: string }>("/api/meta"),
  readiness: () => request<ReadinessReport>("/api/readiness"),
  home: () => request<HomeData>("/api/home"),
  homeItems: (kind: "todo" | "active" | "review", limit = 50) =>
    request<HomeItemList>(`/api/home/items?kind=${kind}&limit=${limit}`),
  capabilities: () => request<Capabilities>("/api/capabilities"),
  listTaskTemplates: () => request<TaskTemplateList>("/api/task-templates"),
  createTaskFromTemplate: (caseId: string, templateId: string, payload: TemplateTaskCreate) =>
    request<TaskItem>(`/api/cases/${caseId}/task-templates/${templateId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  exportTemplate: (caseId: string, templateId: string) =>
    request<DeliveryVersion>(`/api/cases/${caseId}/template-exports/${templateId}`, {
      method: "POST",
    }),
  listCases: (includeArchived: boolean) =>
    request<CaseList>(`/api/cases?include_archived=${includeArchived}`),
  createCase: (
    payload:
      | string
      | { name: string; case_category?: string; case_subcategory?: string | null; case_no?: string },
  ) =>
    request<CaseItem>("/api/cases", {
      method: "POST",
      body: JSON.stringify(typeof payload === "string" ? { name: payload } : payload),
    }),
  updateCase: (caseId: string, payload: CaseUpdatePayload) =>
    request<CaseItem>(`/api/cases/${caseId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  caseTimeline: (caseId: string, cursor = 0, limit = 20, types?: string) => {
    const params = new URLSearchParams({ cursor: String(cursor), limit: String(limit) });
    if (types) params.set("types", types);
    return request<TimelinePage>(`/api/cases/${caseId}/timeline?${params}`);
  },
  listClients: (category?: string) =>
    request<ClientList>(
      `/api/clients${category ? `?category=${encodeURIComponent(category)}` : ""}`,
    ),
  createClient: (payload: ClientCreatePayload) =>
    request<ClientItem>("/api/clients", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateClient: (clientId: string, payload: ClientUpdatePayload) =>
    request<ClientItem>(`/api/clients/${clientId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listContacts: (clientId: string) =>
    request<ContactList>(`/api/clients/${clientId}/contacts`),
  createContact: (clientId: string, payload: ContactCreate) =>
    request<ContactItem>(`/api/clients/${clientId}/contacts`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateContact: (clientId: string, contactId: string, payload: Partial<ContactCreate>) =>
    request<ContactItem>(`/api/clients/${clientId}/contacts/${contactId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteContact: (clientId: string, contactId: string) =>
    request<void>(`/api/clients/${clientId}/contacts/${contactId}`, {
      method: "DELETE",
    }),
  listConsultations: (status?: string) =>
    request<ConsultationList>(
      `/api/consultations${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    ),
  createConsultation: (payload: {
    title: string;
    summary?: string;
    client_id?: string | null;
  }) =>
    request<ConsultationItem>("/api/consultations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  convertConsultation: (consultationId: string, name?: string) =>
    request<CaseItem>(`/api/consultations/${consultationId}/convert`, {
      method: "POST",
      body: JSON.stringify(name ? { name } : {}),
    }),
  openCase: (caseId: string) =>
    request<CaseItem>(`/api/cases/${caseId}/open`, { method: "POST" }),
  archiveCase: (caseId: string) =>
    request<CaseItem>(`/api/cases/${caseId}/archive`, { method: "POST" }),
  caseDashboard: (caseId: string) =>
    request<CaseDashboardData>(`/api/cases/${caseId}/dashboard`),
  listMaterials: (caseId: string) => request<MaterialList>(`/api/cases/${caseId}/materials`),
  uploadMaterial: (caseId: string, file: File, confirmDuplicate: boolean, idempotencyKey: string) => {
    const body = new FormData();
    body.append("file", file);
    body.append("confirm_duplicate", String(confirmDuplicate));
    return request<MaterialUploadResult>(`/api/cases/${caseId}/materials`, {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    });
  },
  getMaterial: (materialId: string) => request<MaterialDetail>(`/api/materials/${materialId}`),
  listMaterialSegments: (materialId: string, versionId: string, cursor = 0) =>
    request<SegmentList>(`/api/materials/${materialId}/versions/${versionId}/segments?cursor=${cursor}&limit=100`),
  createSearch: (caseId: string, payload: SearchCreate, idempotencyKey: string) =>
    request<TaskItem>(`/api/cases/${caseId}/searches`, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  listSearches: (caseId: string) => request<SearchHistory>(`/api/cases/${caseId}/searches`),
  getSearchAttempt: (taskId: string, attemptId: string) =>
    request<SearchAttemptView>(`/api/searches/${taskId}/attempts/${attemptId}`),
  getEvidence: (evidenceId: string) => request<EvidenceDetail>(`/api/evidence/${evidenceId}`),
  createSummary: (caseId: string, payload: SummaryCreate) =>
    request<SummaryDetail>(`/api/cases/${caseId}/summaries`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSummaries: (caseId: string) => request<SummaryList>(`/api/cases/${caseId}/summaries`),
  getSummary: (summaryId: string) => request<SummaryDetail>(`/api/summaries/${summaryId}`),
  updateSummarySources: (summaryId: string, payload: SummarySourcesUpdate) =>
    request<SummaryDetail>(`/api/summaries/${summaryId}/sources`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  saveSummaryVersion: (summaryId: string, body: string, baseVersionId: string | null) =>
    request<SummaryDetail>(`/api/summaries/${summaryId}/versions`, {
      method: "POST",
      body: JSON.stringify({ body, base_version_id: baseVersionId }),
    }),
  generateSummary: (summaryId: string, idempotencyKey: string) =>
    request<TaskItem>(`/api/summaries/${summaryId}/generate`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
    }),
  confirmSummary: (summaryId: string, version?: string) =>
    request<SummaryDetail>(`/api/summaries/${summaryId}/confirm`, { headers: { "X-SLP-Version": version ?? "none" }, method: "POST" }),
  createExport: (summaryId: string, format: "markdown" | "docx", keepIssues: boolean, version?: string) =>
    request<DeliveryVersion>(`/api/summaries/${summaryId}/exports`, {
      headers: { "X-SLP-Version": version ?? "none" }, method: "POST",
      body: JSON.stringify({ format, keep_issues: keepIssues }),
    }),
  listDeliveries: (caseId: string) => request<DeliveryList>(`/api/cases/${caseId}/deliveries`),
  createReviewExport: (reviewId: string, format: "markdown" | "docx", keepIssues: boolean, version?: string) =>
    request<DeliveryVersion>(`/api/reviews/${reviewId}/exports`, {
      headers: { "X-SLP-Version": version ?? "none" }, method: "POST",
      body: JSON.stringify({ format, keep_issues: keepIssues }),
    }),
  listReviews: (caseId: string) => request<ContractReviewList>(`/api/cases/${caseId}/reviews`),
  createReview: (caseId: string, materialId: string, title: string, contractType: string, focusPoints: string) =>
    request<ContractReviewDetail>(`/api/cases/${caseId}/reviews`, {
      method: "POST",
      body: JSON.stringify({ material_id: materialId, title, contract_type: contractType, focus_points: focusPoints }),
    }),
  getReview: (reviewId: string) => request<ContractReviewDetail>(`/api/reviews/${reviewId}`),
  saveReviewVersion: (reviewId: string, body: string, baseVersionId?: string) =>
    request<ContractReviewDetail>(`/api/reviews/${reviewId}/versions`, {
      method: "POST",
      body: JSON.stringify({ body, base_version_id: baseVersionId ?? null }),
    }),
  confirmReview: (reviewId: string, version?: string) => request<ContractReviewDetail>(`/api/reviews/${reviewId}/confirm`, { headers: { "X-SLP-Version": version ?? "none" }, method: "POST" }),
  exportRedline: (reviewId: string, version?: string) =>
    request<RedlineExportResult>(`/api/reviews/${reviewId}/redline`, {
      headers: { "X-SLP-Version": version ?? "none" }, method: "POST",
      body: JSON.stringify({}),
    }),
  listRiskDecisions: (reviewId: string) =>
    request<RiskDecisionList>(`/api/reviews/${reviewId}/decisions`),
  putRiskDecision: (reviewId: string, riskIndex: number, payload: RiskDecisionUpsert, version?: string) =>
    request<RiskDecision>(`/api/reviews/${reviewId}/decisions/${riskIndex}`, {
      headers: { "X-SLP-Version": version ?? "none" }, method: "PUT",
      body: JSON.stringify(payload),
    }),
  listFactSheets: (caseId: string) =>
    request<FactSheetList>(`/api/cases/${caseId}/fact-sheets`),
  latestFactSheet: (caseId: string) =>
    request<FactSheet>(`/api/cases/${caseId}/fact-sheets/latest`),
  createFactSheet: (caseId: string, facts: CaseFacts) =>
    request<FactSheet>(`/api/cases/${caseId}/fact-sheets`, {
      method: "POST",
      body: JSON.stringify(facts),
    }),
  confirmFactSheet: (caseId: string, sheetId: string) =>
    request<FactSheet>(`/api/cases/${caseId}/fact-sheets/${sheetId}/confirm`, {
      method: "POST",
    }),
  listDocumentTemplates: () => request<DocumentTemplateList>("/api/templates"),
  getDocumentTemplate: (templateId: string) =>
    request<TemplateDetail>(`/api/templates/${templateId}`),
  createDocumentTemplate: (payload: TemplateCreatePayload) =>
    request<TemplateDetail>("/api/templates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  addDocumentTemplateVersion: (templateId: string, payload: TemplateVersionPayload) =>
    request<TemplateVersionItem>(`/api/templates/${templateId}/versions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  approveDocumentTemplate: (templateId: string) =>
    request<TemplateVersionItem>(`/api/templates/${templateId}/approve`, {
      method: "POST",
    }),
  renderDocumentTemplate: (
    templateId: string,
    variables: Record<string, string>,
    versionId: string | null = null,
  ) =>
    request<TemplateRenderResult>(`/api/templates/${templateId}/render`, {
      method: "POST",
      body: JSON.stringify({ variables, version_id: versionId }),
    }),
  generateReview: (reviewId: string, clientRequestId?: string) =>
    request<TaskDetail>(`/api/reviews/${reviewId}/generate`, {
      method: "POST",
      headers: clientRequestId ? { "Idempotency-Key": clientRequestId } : undefined,
    }),
  generateAgentReview: (reviewId: string, clientRequestId?: string) =>
    request<TaskDetail>(`/api/reviews/${reviewId}/agent-generate`, {
      method: "POST",
      headers: clientRequestId ? { "Idempotency-Key": clientRequestId } : undefined,
    }),
  getReviewAgentRun: (reviewId: string) =>
    request<AgentRunDetail>(`/api/reviews/${reviewId}/agent-run`),
  generateAgentLitigation: (documentId: string, clientRequestId?: string) =>
    request<TaskDetail>(`/api/litigation-docs/${documentId}/agent-generate`, {
      method: "POST",
      headers: clientRequestId ? { "Idempotency-Key": clientRequestId } : undefined,
    }),
  getLitigationAgentRun: (documentId: string) =>
    request<AgentRunDetail>(`/api/litigation-docs/${documentId}/agent-run`),
  listAgentRuns: (params: {
    status?: string;
    workflow?: string;
    caseId?: string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const search = new URLSearchParams();
    if (params.status) search.set("status", params.status);
    if (params.workflow) search.set("workflow", params.workflow);
    if (params.caseId) search.set("case_id", params.caseId);
    if (params.limit) search.set("limit", String(params.limit));
    if (params.offset) search.set("offset", String(params.offset));
    const query = search.toString();
    return request<AgentRunList>(`/api/agent-runs${query ? `?${query}` : ""}`);
  },
  getAgentRun: (runId: string) => request<AgentRunDetail>(`/api/agent-runs/${runId}`),
  getAgentRunEvents: (runId: string, limit = 200) =>
    request<AgentEventList>(`/api/agent-runs/${runId}/events?limit=${limit}`),
  resumeAgentRun: (runId: string, decision: "approve" | "reject", comment = "") =>
    request<AgentRunDetail>(`/api/agent-runs/${runId}/resume`, {
      method: "POST",
      body: JSON.stringify({ decision, comment }),
    }),
  // ---- 诉讼文书起草 ----
  listLitigationDocs: (caseId: string) =>
    request<LitigationDocumentList>(`/api/cases/${caseId}/litigation-docs`),
  createLitigationDoc: (caseId: string, payload: LitigationDocumentCreate) =>
    request<LitigationDocumentDetail>(`/api/cases/${caseId}/litigation-docs`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getLitigationDoc: (docId: string) =>
    request<LitigationDocumentDetail>(`/api/litigation-docs/${docId}`),
  saveLitigationVersion: (docId: string, body: string, baseVersionId?: string) =>
    request<LitigationDocumentDetail>(`/api/litigation-docs/${docId}/versions`, {
      method: "POST",
      body: JSON.stringify({ body, base_version_id: baseVersionId ?? null }),
    }),
  generateLitigation: (docId: string, clientRequestId?: string) =>
    request<TaskItem>(`/api/litigation-docs/${docId}/generate`, {
      method: "POST",
      headers: clientRequestId ? { "Idempotency-Key": clientRequestId } : undefined,
    }),
  confirmLitigation: (docId: string, version?: string) =>
    request<LitigationDocumentDetail>(`/api/litigation-docs/${docId}/confirm`, { headers: { "X-SLP-Version": version ?? "none" }, method: "POST" }),
  createLitigationExport: (docId: string, format: "markdown" | "docx", keepIssues: boolean, version?: string) =>
    request<DeliveryVersion>(`/api/litigation-docs/${docId}/exports`, {
      headers: { "X-SLP-Version": version ?? "none" }, method: "POST",
      body: JSON.stringify({ format, keep_issues: keepIssues }),
    }),
  listTasks: (caseId?: string) =>
    request<TaskList>(`/api/tasks${caseId ? `?case_id=${encodeURIComponent(caseId)}` : ""}`),
  getTask: (taskId: string) => request<TaskDetail>(`/api/tasks/${taskId}`),
  cancelTask: (taskId: string) =>
    request<TaskItem>(`/api/tasks/${taskId}/cancel`, { method: "POST" }),
  retryTask: (taskId: string, scope?: SearchCreate | Record<string, unknown>) =>
    request<TaskItem>(`/api/tasks/${taskId}/retry`, {
      method: "POST",
      body: JSON.stringify(scope === undefined ? {} : { scope }),
    }),
  createDemoTask: (caseId: string, outcome: DemoOutcome) =>
    request<TaskItem>("/api/demo/tasks", {
      method: "POST",
      body: JSON.stringify({ case_id: caseId, outcome, delay_ms: 50 }),
    }),

  // ---- 提醒 ----
  getUnreadRemindersCount: () => request<{ count: number }>(`/api/reminders/unread-count`),
  getReminders: () => request<import('./types').Deadline[]>(`/api/reminders/reminders`),
  createDeadline: (caseId: string, payload: { title: string; due_date: string }) =>
    request<Deadline>(`/api/cases/${caseId}/deadlines`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDeadline: (
    caseId: string,
    deadlineId: string,
    payload: { title?: string; due_date?: string; is_completed?: boolean },
  ) =>
    request<Deadline>(`/api/cases/${caseId}/deadlines/${deadlineId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  // ---- 工作流 ----
  listWorkflowTemplates: () =>
    request<Array<{ id: string; name: string; description: string; steps: Array<{ key: string; title: string; task_type?: string | null }>; created_at: string }>>(
      "/api/workflow-templates",
    ),
  createWorkflowTemplate: (payload: {
    name: string;
    description?: string;
    steps: Array<{ key?: string; title: string; task_type?: string | null }>;
  }) =>
    request<{ id: string; name: string }>("/api/workflow-templates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteWorkflowTemplate: (templateId: string) =>
    request<void>(`/api/workflow-templates/${templateId}`, { method: "DELETE" }),
  listWorkflowRuns: (caseId: string) =>
    request<Array<{
      id: string;
      case_id: string;
      name: string;
      total: number;
      done: number;
      steps: Array<{ id: string; step_key: string; title: string; task_type: string | null; status: string; task_id: string | null }>;
    }>>(`/api/cases/${caseId}/workflow-runs`),
  createWorkflowRun: (caseId: string, payload: { template_id?: string; name?: string; steps?: Array<{ title: string; task_type?: string | null }> }) =>
    request<{ id: string; name: string }>(`/api/cases/${caseId}/workflow-runs`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateWorkflowStep: (runId: string, stepId: string, payload: { status: "pending" | "done"; task_id?: string }) =>
    request<{ id: string; status: string }>(`/api/workflow-runs/${runId}/steps/${stepId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteWorkflowRun: (runId: string) =>
    request<void>(`/api/workflow-runs/${runId}`, { method: "DELETE" }),
  // ---- 模型配置（本地 / 云端） ----
  getModelSettings: () => request<ModelSettingsState>("/api/settings/model"),
  saveModelSettings: (payload: {
    mode?: 'local' | 'cloud';
    active_id?: string;
    profiles?: Array<
      Pick<ModelProfile, 'id' | 'name' | 'kind' | 'base_url' | 'model' | 'quality_model' | 'timeout_s'> & {
        api_key?: string;
      }
    >;
    local?: { base_url: string; model: string; quality_model: string; api_key?: string; timeout_s?: number };
    cloud?: { base_url: string; model: string; quality_model: string; api_key?: string; timeout_s?: number };
  }) =>
    request<ModelSettingsState>("/api/settings/model", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  testModelSettings: (payload: {
    mode?: 'local' | 'cloud';
    profile_id?: string;
    profile: {
      kind?: 'local' | 'cloud';
      base_url?: string;
      model?: string;
      quality_model?: string;
      api_key?: string;
      timeout_s?: number;
    };
  }) =>
    request<{ ok: boolean; message: string; models: string[]; missing?: string[] }>(
      "/api/settings/model/test",
      { method: "POST", body: JSON.stringify(payload) },
    ),
  // ---- 模型用量统计 ----
  getUsage: (range: '7d' | '30d' | '90d' | 'all' = '30d') =>
    request<ModelUsageResponse>(`/api/usage?range=${range}`),
  // ---- Agent Runtime 设置 ----
  getAgentRuntimeSettings: () =>
    request<AgentRuntimeSettingsState>("/api/settings/agent-runtime"),
  saveAgentRuntimeSettings: (payload: Partial<AgentRuntimeSettings>) =>
    request<AgentRuntimeSettingsState>("/api/settings/agent-runtime", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  resetAgentRuntimeSettings: () =>
    request<AgentRuntimeSettingsState>("/api/settings/agent-runtime/reset", {
      method: "POST",
    }),
  // ---- 存储设置（数据目录 / 备份） ----
  getStorageSettings: () =>
    request<{
      data_dir: string;
      data_dir_next: string;
      env_override: boolean;
      backup: {
        local_dir: string;
        auto_enabled: boolean;
        remote_enabled: boolean;
        remote_kind: 'nas' | 'cloud' | 'other';
        remote_dir: string;
      };
    }>("/api/settings/storage"),
  saveStorageBackup: (payload: {
    local_dir: string;
    auto_enabled: boolean;
    remote_enabled: boolean;
    remote_kind: 'nas' | 'cloud' | 'other';
    remote_dir: string;
  }) =>
    request<{
      backup: {
        local_dir: string;
        auto_enabled: boolean;
        remote_enabled: boolean;
        remote_kind: 'nas' | 'cloud' | 'other';
        remote_dir: string;
      };
    }>("/api/settings/storage/backup", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  createStorageBackup: () =>
    request<{
      name: string;
      file: string;
      size_bytes: number;
      remote: string;
      remote_error: string;
    }>("/api/settings/storage/backup-now", { method: "POST" }, 60_000),
  changeStorageDataDir: (path: string) =>
    request<{ data_dir: string; restart_required: boolean; copied: boolean }>(
      "/api/settings/storage/data-dir",
      { method: "PUT", body: JSON.stringify({ path }) },
      120_000,
    ),
  // ---- MCP / SKILL 配置 ----
  getMcpServers: () => request<McpServerList>("/api/settings/agents/mcp"),
  saveMcpServers: (servers: McpServerConfig[]) =>
    request<McpServerList>("/api/settings/agents/mcp", {
      method: "PUT",
      body: JSON.stringify({ servers }),
    }),
  testMcpServer: (server: McpServerConfig) =>
    request<AgentTestResult>("/api/settings/agents/mcp/test", {
      method: "POST",
      body: JSON.stringify({ server }),
    }),
  getAgentSkills: () => request<AgentSkillList>("/api/settings/agents/skills"),
  saveAgentSkills: (skills: AgentSkillConfig[]) =>
    request<AgentSkillList>("/api/settings/agents/skills", {
      method: "PUT",
      body: JSON.stringify({ skills }),
    }),
  // ---- 助手页 Agent Workspace 配置 / 任务历史 ----
  getAgentWorkspace: () =>
    request<{ configs: Record<string, AgentConfig>; tasks: AgentTaskRecord[] }>(
      "/api/agent-workspace",
    ),
  saveAgentWorkspaceConfig: (agentId: string, config: AgentConfig) =>
    request<{ agent_id: string; config: AgentConfig }>(
      `/api/agent-workspace/configs/${agentId}`,
      { method: "PUT", body: JSON.stringify(config) },
    ),
  saveAgentWorkspaceTask: (task: AgentTaskRecord) =>
    request<AgentTaskRecord>("/api/agent-workspace/tasks", {
      method: "POST",
      body: JSON.stringify(task),
    }),
  deleteAgentWorkspaceTask: (taskId: string) =>
    request<void>(`/api/agent-workspace/tasks/${taskId}`, { method: "DELETE" }),
  runWorkspaceAgent: (payload: WorkspaceAgentRunPayload) =>
    request<{ run_id: string }>("/api/agent-workspace/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  // ---- 案件包 ----
  exportCasePackage: (caseId: string) =>
    request<Record<string, unknown>>(`/api/cases/${caseId}/package`),
  importCasePackage: (pkg: unknown) =>
    request<{ case_id: string; case_name: string; deadlines: number; cells: number; note: string }>(
      "/api/cases/import",
      { method: "POST", body: JSON.stringify({ package: pkg }) },
    ),
  // ---- iCloud 日历 ----
  getICloudSettings: () =>
    request<{
      enabled: boolean;
      apple_id: string;
      calendar_name: string;
      password_set: boolean;
      password_hint: string;
      last_sync_at: string | null;
    }>("/api/settings/icloud"),
  saveICloudSettings: (payload: {
    enabled: boolean;
    apple_id: string;
    calendar_name: string;
    password?: string;
  }) =>
    request<{ enabled: boolean; password_set: boolean; password_hint: string }>(
      "/api/settings/icloud",
      { method: "PUT", body: JSON.stringify(payload) },
    ),
  testICloud: () =>
    request<{ ok: boolean; calendar: string }>("/api/settings/icloud/test", { method: "POST" }),
  syncICloud: () =>
    request<{ synced: number; failed: string[]; calendar: string; last_sync_at: string }>(
      "/api/icloud/sync",
      { method: "POST" },
    ),
  // ---- 帮助咨询 ----
  getHelpModels: (mode: 'local' | 'remote') =>
    request<{
      mode: string;
      models: string[];
      configured: string[];
      ok: boolean;
      message: string;
    }>(`/api/settings/model/models?mode=${mode}`),
  helpChat: (payload: {
    question: string;
    mode: 'local' | 'remote';
    model?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    attachments?: Array<{ name: string; text: string }>;
    system_prompt?: string;
    context?: string;
    max_tokens?: number;
  }) =>
    request<{ answer: string; mode: string; model: string }>(
      "/api/help/chat",
      { method: "POST", body: JSON.stringify(payload) },
      180_000,
    ),
  uploadHelpAttachment: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ name: string; size: number; text: string }>(
      "/api/help/attachments",
      { method: "POST", body: form },
      60_000,
    );
  },
  // ---- 消息事项 ----
  refreshInboxItems: () =>
    request<{ created: number }>("/api/inbox/refresh", { method: "POST" }),
  listInboxItems: (params: { status?: string; kind?: string; unreadOnly?: boolean } = {}) => {
    const search = new URLSearchParams();
    if (params.status) search.set("status", params.status);
    if (params.kind) search.set("kind", params.kind);
    if (params.unreadOnly) search.set("unread_only", "true");
    const query = search.toString();
    return request<{ items: InboxItem[]; unread: number }>(
      `/api/inbox/items${query ? `?${query}` : ""}`,
    );
  },
  updateInboxItem: (itemId: string, payload: { priority?: string; status?: string; read?: boolean }) =>
    request<InboxItem>(`/api/inbox/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  readAllInbox: () => request<{ updated: number }>("/api/inbox/read-all", { method: "POST" }),
  getInboxUnreadCount: () => request<{ count: number }>("/api/inbox/unread-count"),
  createInboxItem: (payload: {
    kind: string;
    title: string;
    body?: string;
    ref_type?: string;
    ref_id?: string;
    priority?: string;
  }) =>
    request<InboxItem>("/api/inbox/items", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  // ---- 通知 ----
  getInbox: () =>
    request<{
      overdue: Array<{ id: string; title: string; due_date: string; case_id: string; case_name: string }>;
      upcoming: Array<{ id: string; title: string; due_date: string; case_id: string; case_name: string }>;
      failed_tasks: Array<{ id: string; title: string; task_type: string; case_name: string | null; created_at: string }>;
      recent_activity: Array<{ action_type: string; target_entity: string; target_id: string; created_by?: string; created_at: string; case_name: string | null }>;
      pending_tasks: number;
      total: number;
    }>("/api/inbox"),
  // ---- 期限导出 .ics ----
  exportDeadlinesIcs: async (caseId?: string): Promise<string> => {
    const url = `/api/deadlines/export.ics${caseId ? `?case_id=${encodeURIComponent(caseId)}` : ""}`;
    const headers = new Headers();
    const token = baseToken();
    if (token) headers.set("X-SLP-Token", token);
    const response = await fetch(apiUrl(url), { headers });
    if (!response.ok) {
      throw new ApiRequestError("导出失败", response.status);
    }
    return response.text();
  },
  // ---- 知识库 ----
  searchKnowledge: (q: string, limit = 20) =>
    request<
      Array<{
        kind: 'material_segment' | 'evidence';
        source_id: string;
        case_id: string;
        case_name: string;
        title: string;
        source_label: string;
        locator: Record<string, unknown>;
        snippet: string;
      }>
    >(`/api/knowledge/search?q=${encodeURIComponent(q)}&limit=${limit}`),
  // ---- Playbook 检查 ----
  runPlaybookCheck: (caseId: string, materialId: string, ourRole?: string) =>
    request<{
      material_id: string;
      clause_count: number;
      rule_count: number;
      missing_count: number;
      matched_count: number;
      findings: Array<{
        rule_id: string;
        rule_name: string;
        category: string;
        severity: string;
        clause_topic: string;
        rule_text: string;
        status: 'matched' | 'missing';
        matches: Array<{
          clause_id: string;
          number: string | null;
          title: string | null;
          locator: Record<string, unknown>;
          snippet: string;
        }>;
      }>;
    }>(`/api/cases/${caseId}/playbook/check`, {
      method: "POST",
      body: JSON.stringify({ material_id: materialId, our_role: ourRole }),
    }),
  // ---- 审查表 ----
  listExtractionTables: (caseId: string) =>
    request<ExtractionTable[]>(`/api/cases/${caseId}/extraction-tables`),
  createExtractionTable: (
    caseId: string,
    payload: { name: string; columns: Array<{ key: string; label: string }> },
  ) =>
    request<ExtractionTable>(`/api/cases/${caseId}/extraction-tables`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getExtractionTable: (tableId: string) =>
    request<{ table: ExtractionTable; cells: ExtractionCell[] }>(
      `/api/extraction-tables/${tableId}`,
    ),
  upsertExtractionCell: (
    tableId: string,
    payload: {
      row_key: string;
      row_label: string;
      column_key: string;
      value: string;
      source_id?: string;
      locator?: Record<string, unknown>;
    },
  ) =>
    request<ExtractionCell>(`/api/extraction-tables/${tableId}/cells`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteExtractionTable: (tableId: string) =>
    request<void>(`/api/extraction-tables/${tableId}`, { method: "DELETE" }),
  // ---- 案内助手 ----
  askAssistant: (caseId: string, question: string) =>
    request<{
      answer: string;
      citations: Array<{
        source_id: string;
        title: string;
        locator: Record<string, unknown>;
        source_label: string;
      }>;
      source_count: number;
      warning: string;
    }>(`/api/cases/${caseId}/assistant`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
  // ---- 引用溯源 ----
  getSegmentLocation: (segmentId: string) =>
    request<{
      segment_id: string;
      material_id: string;
      parse_version_id: string;
      sequence: number;
      locator: Record<string, unknown>;
      text: string;
      status: string;
    }>(`/api/material-segments/${segmentId}`),
  // ---- 审计日志 ----
  getAuditLogs: (caseId?: string, actionType?: string, limit = 50, offset = 0) => {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (caseId) params.set("case_id", caseId);
    if (actionType) params.set("action_type", actionType);
    return request<AuditLog[]>(`/api/audit-logs?${params}`);
  },
  // ---- Playbook ----
  getPlaybookRules: (category?: string, active?: boolean) => {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (active !== undefined) params.set("active", String(active));
    const query = params.toString();
    return request<PlaybookRule[]>(`/api/playbook/rules${query ? `?${query}` : ""}`);
  },
  getActivePlaybookRules: () => request<PlaybookRule[]>("/api/playbook/rules/active"),
  createPlaybookRule: (payload: Partial<PlaybookRule> & { name: string; category: string; clause_topic: string; rule_text: string }) =>
    request<PlaybookRule>("/api/playbook/rules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updatePlaybookRule: (ruleId: string, payload: Partial<PlaybookRule>) =>
    request<PlaybookRule>(`/api/playbook/rules/${ruleId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deletePlaybookRule: (ruleId: string) =>
    request<void>(`/api/playbook/rules/${ruleId}`, { method: "DELETE" }),
  deleteDeadline: (caseId: string, deadlineId: string) =>
    request<void>(`/api/cases/${caseId}/deadlines/${deadlineId}`, { method: "DELETE" }),
  // ---- 文件总览 ----
  listFiles: (params: { q?: string; source?: string; ext?: string; caseId?: string } = {}) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.source && params.source !== "all") search.set("source", params.source);
    if (params.ext) search.set("ext", params.ext);
    if (params.caseId) search.set("case_id", params.caseId);
    const query = search.toString();
    return request<FileEntryList>(`/api/files${query ? `?${query}` : ""}`);
  },
  openFile: (fileId: string) =>
    request<{ opened: boolean; name: string }>(
      `/api/files/${encodeURIComponent(fileId)}/open`,
      { method: "POST" },
    ),
  revealFile: (fileId: string) =>
    request<{ revealed: boolean; name: string; folder: string }>(
      `/api/files/${encodeURIComponent(fileId)}/reveal`,
      { method: "POST" },
    ),
  readFileBlob: async (fileId: string): Promise<Blob> => {
    const headers = new Headers();
    const token = baseToken();
    if (token) headers.set("X-SLP-Token", token);
    const response = await fetch(apiUrl(`/api/files/${encodeURIComponent(fileId)}/download`), {
      headers,
    });
    if (!response.ok) {
      throw new ApiRequestError("文件读取失败", response.status);
    }
    return response.blob();
  },
  downloadFile: async (fileId: string, filename: string): Promise<void> => {
    return api.downloadResource(`/api/files/${encodeURIComponent(fileId)}/download`, filename);
  },
  downloadResource: async (path: string, filename: string): Promise<void> => {
    const headers = new Headers();
    const token = baseToken();
    if (token) headers.set("X-SLP-Token", token);
    const response = await fetch(apiUrl(path), {
      headers, redirect: "error",
    });
    if (!response.ok) {
      throw new ApiRequestError("文件下载失败", response.status);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename || "download";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  },
  checkAndNotify: () =>
    request<{ status: string; message: string; created: number }>(
      `/api/reminders/check-and-notify`,
      { method: 'POST' },
    ),
  // 复用已认证的任务详情接口，不在 URL 携带令牌。
  streamTask: (taskId: string, onEvent: (task: TaskDetail) => void, onDone: () => void) => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let task: TaskDetail;
      try {
        task = await api.getTask(taskId);
      } catch {
        if (!closed) onDone();
        return;
      }
      if (closed) return;
      onEvent(task);
      if (task.status === 'queued' || task.status === 'running') {
        timer = setTimeout(refresh, 1500);
      } else onDone();
    }
    void refresh();
    return () => { closed = true; clearTimeout(timer); };
  },
  waitForGeneration: async (id: string) => {
    await new Promise<void>((resolve, reject) => {
      api.streamTask(id, current => {
        if (current.status === 'completed') resolve();
        else if (current.status !== 'queued' && current.status !== 'running') {
          const reason = { failed: '生成失败', partial: '仅部分完成', recovery_pending: '等待恢复', cancelled: '已取消' };
          reject(new Error([reason[current.status], current.error || current.progress_detail].filter(Boolean).join(' · ')));
        }
      }, () => reject(new Error('无法确认生成状态，请在任务中心查看进度')));
    });
  },
};
