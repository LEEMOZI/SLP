export type Confidentiality = "normal" | "confidential" | "secret";

export interface CaseItem {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
  archived_at: string | null;
  case_no: string;
  case_type: string;
  jurisdiction: string;
  stage: string;
  client_id: string | null;
  client_name: string | null;
  lead_user: string;
  opposing_party: string;
  confidentiality: Confidentiality;
  case_category: string;
  case_subcategory: string | null;
}

export interface CaseUpdatePayload {
  case_no?: string;
  case_type?: string;
  jurisdiction?: string;
  stage?: string;
  client_id?: string | null;
  lead_user?: string;
  opposing_party?: string;
  confidentiality?: Confidentiality;
  case_category?: string;
  case_subcategory?: string | null;
}

export interface ClientItem {
  id: string;
  name: string;
  notes: string;
  category: string;
  entity_type: string;
  id_number: string;
  employer: string;
  legal_code: string;
  registered_address: string;
  contact_person: string;
  address: string;
  phone: string;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface ClientUpdatePayload {
  name?: string;
  notes?: string;
  category?: string;
  entity_type?: string;
  id_number?: string;
  employer?: string;
  legal_code?: string;
  registered_address?: string;
  contact_person?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface ClientCreatePayload {
  name: string;
  notes?: string;
  category?: string;
  entity_type?: string;
  id_number?: string;
  employer?: string;
  legal_code?: string;
  registered_address?: string;
  contact_person?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface ClientList {
  items: ClientItem[];
  total: number;
}

export interface ContactItem {
  id: string;
  client_id: string | null;
  name: string;
  role: string;
  phone: string;
  email: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ContactList {
  items: ContactItem[];
  total: number;
}

export interface ContactCreate {
  name: string;
  role?: string;
  phone?: string;
  email?: string;
  notes?: string;
}

export interface ConsultationItem {
  id: string;
  client_id: string | null;
  title: string;
  summary: string;
  status: "open" | "converted" | "closed";
  case_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConsultationList {
  items: ConsultationItem[];
  total: number;
}

export interface HomeCounts {
  todos: number;
  active_tasks: number;
  unconfirmed_outputs: number;
  failed_materials: number;
}

export interface HomeData {
  recent_cases: CaseItem[];
  open_consultations: ConsultationItem[];
  counts: HomeCounts;
  services: ReadinessReport;
}

export interface TimelineEvent {
  id: string;
  type: string;
  title: string;
  at: string;
  detail: Record<string, unknown>;
}

export interface TimelinePage {
  items: TimelineEvent[];
  total: number;
  next_cursor: number | null;
}

export interface TaskTemplate {
  id: string;
  name: string;
  description: string;
  task_type: string;
  model_role: string | null;
  required_inputs: string[];
  available: boolean;
  unavailable_reason: string | null;
}

export interface TaskTemplateList {
  items: TaskTemplate[];
  total: number;
}

export interface RedlineSuggestionOutcome {
  index: number;
  status: "applied" | "skipped";
  reason: string | null;
}

export interface RedlineReport {
  input_sha256: string;
  output_sha256: string | null;
  applied: number;
  skipped: number;
  outcomes: RedlineSuggestionOutcome[];
}

export interface RedlineExportResult {
  delivery: DeliveryVersion;
  report: RedlineReport;
}

export interface FactParty {
  role: string;
  name: string;
  notes: string;
}

export interface FactAmount {
  label: string;
  amount: string;
  currency: string;
}

export interface FactEvent {
  date: string;
  event: string;
}

export interface CaseFacts {
  parties: FactParty[];
  claims: string[];
  amounts: FactAmount[];
  timeline: FactEvent[];
  evidence: string[];
  jurisdiction: string;
  issues: string[];
  notes: string;
}

export interface FactSheet {
  id: string;
  case_id: string;
  version_number: number;
  status: "draft" | "confirmed";
  facts: CaseFacts;
  missing_fields: string[];
  created_at: string;
  confirmed_at: string | null;
}

export interface FactSheetList {
  items: FactSheet[];
  total: number;
}

export interface TemplateVariable {
  key: string;
  label: string;
  required: boolean;
}

export interface TemplateVersionItem {
  id: string;
  template_id: string;
  version_number: number;
  body: string;
  variables: TemplateVariable[];
  applicable_conditions: string;
  maintainer: string;
  reviewed_at: string | null;
  status: "draft" | "approved";
  created_at: string;
}

export interface TemplateItem {
  id: string;
  name: string;
  category: string;
  current_version_id: string | null;
  current_version_number: number | null;
  created_at: string;
  updated_at: string;
  current_version: TemplateVersionItem | null;
}

export interface TemplateDetail {
  template: TemplateItem;
  versions: TemplateVersionItem[];
}

export interface DocumentTemplateList {
  items: TemplateItem[];
  total: number;
}

export interface TemplateCreatePayload {
  name: string;
  category: string;
  body: string;
  variables: TemplateVariable[];
  applicable_conditions: string;
  maintainer: string;
}

export interface TemplateVersionPayload {
  body: string;
  variables: TemplateVariable[];
  applicable_conditions: string;
  maintainer: string;
}

export interface TemplateRenderResult {
  rendered_content: string;
  missing_variables: string[];
}

export interface TemplateTaskCreate {
  title?: string;
  question?: string;
  sources?: SourceReference[];
  material_id?: string;
  contract_type?: string;
  focus_points?: string;
  doc_type?: string;
  parties?: string;
  claims?: string;
  facts?: string;
}

export interface CaseList {
  items: CaseItem[];
  total: number;
}

export interface CaseDashboardStats {
  materials: number;
  searches: number;
  summaries: number;
  summaries_confirmed: number;
  reviews: number;
  reviews_confirmed: number;
  litigation_docs: number;
  litigation_confirmed: number;
  tasks_total: number;
  tasks_running: number;
  tasks_completed: number;
  tasks_failed: number;
  deliveries: number;
}

export interface RecentTask {
  id: string;
  title: string;
  status: string;
  task_type: string;
  updated_at: string;
}

export interface CaseDashboardData {
  case: CaseItem;
  stats: CaseDashboardStats;
  task_types: Record<string, number>;
  recent_tasks: RecentTask[];
}

export interface ServiceHealth {
  name: string;
  label: string;
  status: "healthy" | "unavailable";
  latency_ms: number;
  detail: string;
  checked_at: string;
}

export interface ReadinessReport {
  status: "ready" | "degraded";
  can_manage_cases: boolean;
  available_count: number;
  total_count: number;
  checked_at: string;
  services: ServiceHealth[];
}

export type TaskStatus =
  | "queued"
  | "running"
  | "completed"
  | "partial"
  | "failed"
  | "cancelled"
  | "recovery_pending";

export interface TaskAttempt {
  id: string;
  task_id: string;
  attempt_number: number;
  status: TaskStatus;
  current_stage: string;
  progress: number | null;
  progress_detail: string;
  input_snapshot: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  cancel_requested: boolean;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface TaskItem {
  id: string;
  case_id: string;
  case_name: string;
  task_type: string;
  title: string;
  status: TaskStatus;
  current_stage: string;
  progress: number | null;
  progress_detail: string;
  model_role: string | null;
  input_snapshot: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  attempt_number: number;
  cancel_requested: boolean;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface TaskDetail extends TaskItem {
  attempts: TaskAttempt[];
}

export interface TaskList {
  items: TaskItem[];
  total: number;
  demo_enabled: boolean;
}

export type DemoOutcome = "completed" | "partial" | "failed" | "cancellable";

export interface ErrorDetail {
  code?: string;
  message?: string;
}

export interface Capabilities {
  version: string;
  parser: {
    formats: string[];
    version: string;
    ocr_available: boolean;
    limits: {
      max_file_bytes: number;
      max_files_per_case: number;
      max_ocr_pages: number;
      max_text_chars: number;
    };
  };
  sources: Array<{ id: string; status: string }>;
  summary?: {
    default_provider: string;
    providers: Array<{ id: string; status: string }>;
  };
}

export type MaterialStatus =
  | "queued"
  | "running"
  | "success"
  | "partial"
  | "failed"
  | "cancelled"
  | "recovery_pending";

export interface Material {
  id: string;
  case_id: string;
  original_name: string;
  format: string;
  size_bytes: number;
  sha256: string;
  status: MaterialStatus;
  current_version_id: string | null;
  latest_task_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParseVersion {
  id: string;
  material_id: string;
  task_id: string;
  attempt_id: string;
  parser_version: string;
  status: Exclude<MaterialStatus, "queued">;
  page_count: number | null;
  segment_count: number;
  char_count: number;
  locator_type: string | null;
  coverage: Record<string, unknown>;
  error: ErrorDetail | null;
  created_at: string;
  finished_at: string | null;
}

export interface MaterialSegment {
  id: string;
  parse_version_id: string;
  sequence: number;
  text: string;
  status: string;
  locator: Record<string, unknown>;
  extraction_method: string | null;
  error: ErrorDetail | null;
}

export interface MaterialList {
  items: Material[];
  total: number;
}

export interface MaterialDetail {
  material: Material;
  versions: ParseVersion[];
}

export interface SegmentList {
  items: MaterialSegment[];
  next_cursor: number | null;
}

export interface MaterialUploadResult {
  material: Material;
  task: TaskItem;
}

export type SearchMode = "auto" | "law" | "cases";

export interface SearchFilters {
  year_from: number | null;
  year_to: number | null;
  court: string;
  cause: string;
}

export interface SearchCreate {
  question: string;
  query?: string | null;
  mode: SearchMode;
  material_version_ids: string[];
  filters: SearchFilters;
  limit: number;
}

export interface MaterialEnrichment {
  material_version_id: string;
  segment_ids: string[];
  terms: string[];
}

export interface SearchPlan {
  mode: SearchMode;
  question: string;
  base_query: string;
  query: string;
  sources: string[];
  source_queries: Record<string, string>;
  filters: SearchFilters;
  material_enrichment: MaterialEnrichment[];
  uncovered_sources: string[];
  routing_reason: string;
}

export interface ExecutedQuery {
  query?: string;
  kind?: string;
  status?: string;
  [key: string]: unknown;
}

export interface SearchSourceState {
  source: string;
  status: string;
  query?: string;
  filters?: Record<string, unknown>;
  executed_queries?: ExecutedQuery[];
  coverage?: Record<string, unknown>;
  error?: ErrorDetail | null;
  evidence_count: number;
}

export interface EvidenceItem {
  id: string;
  case_id: string;
  task_id: string;
  attempt_id: string;
  group_name: "law" | "cases" | "reference";
  source: string;
  title: string;
  source_label: string;
  excerpt: string;
  content: string;
  hit_reason: string;
  match_type: string;
  partial_match: boolean;
  rank: number;
  score: number | null;
  locator: Record<string, unknown>;
  source_ref: Record<string, unknown>;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface SearchAttemptView {
  task_id: string;
  attempt_id: string;
  status: TaskStatus;
  plan: SearchPlan;
  sources: Record<string, SearchSourceState>;
  evidence: {
    law: EvidenceItem[];
    cases: EvidenceItem[];
    reference: EvidenceItem[];
  };
  error: string | null;
}

export interface SearchHistory {
  items: TaskItem[];
  total: number;
}

export interface EvidenceDocument {
  source: string;
  source_ref: Record<string, unknown>;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  fetched_at: string;
  cached: boolean;
}

export interface EvidenceDetail {
  evidence: EvidenceItem;
  document: EvidenceDocument | null;
  source_error: string | null;
}

export interface SourceReference {
  kind: "evidence" | "material_segment";
  id: string;
}

export interface SummarySource {
  handle: string;
  kind: "evidence" | "material_segment";
  source_id: string;
  case_id: string;
  title: string;
  text: string;
  locator: Record<string, unknown>;
  source_label: string;
  origin_status: string;
  attempt_id: string | null;
  task_id: string | null;
  material_id: string | null;
  parse_version_id: string | null;
  sequence: number | null;
  source_ref: Record<string, unknown>;
}

export interface ResearchSummary {
  id: string;
  case_id: string;
  title: string;
  question: string;
  current_version_id: string | null;
  current_version_number: number | null;
  current_sources: SummarySource[];
  latest_task_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SummaryVersion {
  id: string;
  summary_id: string;
  version_number: number;
  status: "draft" | "edited" | "confirmed";
  body: string;
  citations: Record<string, SummarySource>;
  base_version_id: string | null;
  task_id: string | null;
  attempt_id: string | null;
  generator_provider: string | null;
  requested_provider: string | null;
  actual_model: string | null;
  coverage: Record<string, unknown>;
  saved_at: string;
  confirmed_at: string | null;
}

export interface CitationIssue {
  code: string;
  message: string;
  handle: string | null;
}

export interface AffectedCitation {
  handle: string;
  version_id: string;
  version_number: number;
}

export interface SummaryDetail {
  summary: ResearchSummary;
  sources: SummarySource[];
  current_version: SummaryVersion | null;
  versions: SummaryVersion[];
  coverage: Record<string, unknown>;
  issues: CitationIssue[];
}

export interface SummaryList {
  items: ResearchSummary[];
  total: number;
}

export interface DeliveryVersion {
  id: string;
  case_id: string;
  summary_id: string | null;
  review_id: string | null;
  kind: "summary" | "contract_review" | "litigation_document" | "redline" | "template_export";
  version_id: string;
  summary_title: string;
  version_number: number;
  format: "markdown" | "docx";
  status: "official" | "draft";
  sha256: string;
  size_bytes: number;
  facts: Record<string, unknown>;
  issues: CitationIssue[];
  generator_provider: string | null;
  actual_model: string | null;
  task_id: string | null;
  exported_at: string;
}

export interface DeliveryList {
  items: DeliveryVersion[];
  total: number;
}

export interface RiskItem {
  level: "高危" | "中等" | "提示";
  excerpt: string;
  risk_issue: string;
  suggestion: string;
  revision: string;
  legal_basis: string;
  clause_id?: string | null;
}

export type RiskDecisionKind = "accept" | "edit" | "reject";

export interface RiskDecision {
  id: string;
  review_id: string;
  version_id: string;
  risk_index: number;
  decision: RiskDecisionKind;
  revision: string;
  reason: string;
  decided_at: string;
}

export interface RiskDecisionList {
  items: RiskDecision[];
  total: number;
}

export interface RiskDecisionUpsert {
  decision: RiskDecisionKind;
  revision?: string;
  reason?: string;
}

export interface LawSource extends SummarySource {
  law_name?: string;
  article?: number | null;
  law_type?: string;
}

export interface ContractReviewVersion {
  id: string;
  review_id: string;
  version_number: number;
  status: "draft" | "edited" | "confirmed";
  body: string;
  risks: RiskItem[];
  citations: Record<string, LawSource>;
  base_version_id: string | null;
  task_id: string | null;
  attempt_id: string | null;
  generator_provider: string | null;
  requested_provider: string | null;
  actual_model: string | null;
  coverage: Record<string, unknown>;
  saved_at: string;
  confirmed_at: string | null;
}

export interface ContractReview {
  id: string;
  case_id: string;
  material_id: string;
  title: string;
  contract_type: string;
  focus_points: string;
  current_version_id: string | null;
  current_version_number: number | null;
  current_sources: LawSource[];
  latest_task_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractReviewList {
  items: ContractReview[];
  total: number;
}

export interface ContractReviewDetail {
  review: ContractReview;
  sources: LawSource[];
  current_version: ContractReviewVersion | null;
  versions: ContractReviewVersion[];
  coverage: Record<string, unknown>;
  issues: CitationIssue[];
}

export interface ContractReviewCreate {
  material_id: string;
  title: string;
  contract_type: string;
  focus_points: string;
}

export type AgentRunStatus =
  | "queued"
  | "running"
  | "waiting_approval"
  | "approved"
  | "rejected"
  | "completed"
  | "failed"
  | "cancelled"
  | "recovery_pending";

export interface AgentRun {
  id: string;
  task_id: string;
  attempt_id: string;
  case_id: string;
  review_id: string | null;
  document_id: string | null;
  resource_title: string | null;
  workflow: string;
  status: AgentRunStatus;
  thread_id: string;
  input_snapshot: Record<string, unknown>;
  state: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface AgentEvent {
  id: number;
  run_id: string;
  sequence: number;
  type: string;
  node: string | null;
  message: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface AgentRunDetail {
  run: AgentRun;
  events: AgentEvent[];
}

export interface AgentEventList {
  items: AgentEvent[];
  total: number;
}

export interface AgentRunList {
  items: AgentRun[];
  total: number;
  counts: Record<string, number>;
}

export interface WorkspaceAgentExecutionEvent {
  id?: number;
  sequence?: number;
  type: string;
  node?: string | null;
  message: string;
  payload?: Record<string, unknown>;
  created_at?: string;
}

export interface WorkspaceAgentStructuredSource {
  handle?: string;
  source_type?: string;
  title?: string;
  law_name?: string;
  article?: string;
  snippet?: string;
  locator?: Record<string, unknown>;
  source_ref?: Record<string, unknown>;
}

export interface WorkspaceAgentStructuredSection {
  heading: string;
  content?: string;
  points?: string[];
}

export interface WorkspaceAgentStructuredTable {
  title?: string;
  columns: string[];
  rows: string[][];
}

export interface WorkspaceAgentTimelineItem {
  date?: string;
  title: string;
  description?: string;
}

export interface WorkspaceAgentContractRisk {
  clause: string;
  original?: string;
  risk_level?: '高危' | '中等' | '提示' | string;
  risk: string;
  suggestion: string;
  replacement?: string;
  basis?: string;
}

export interface WorkspaceAgentStructuredResult {
  schema_version?: string;
  agent_id?: string;
  title: string;
  summary: string;
  conclusions?: string[];
  overall_risk?: string | null;
  sections?: WorkspaceAgentStructuredSection[];
  tables?: WorkspaceAgentStructuredTable[];
  contract_risks?: WorkspaceAgentContractRisk[];
  timeline?: WorkspaceAgentTimelineItem[];
  sources?: WorkspaceAgentStructuredSource[];
  used_sources?: string[];
  next_actions?: string[];
  unresolved_questions?: string[];
  confidence?: string;
  warnings?: string[];
  structured_mode?: string | null;
  actual_model?: string | null;
}

export interface WorkspaceAgentRunPayload {
  agent_id: string;
  agent_name?: string;
  question: string;
  mode?: 'local' | 'remote';
  model?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: Array<{ name: string; text: string }>;
  system_prompt?: string;
  context?: string;
  case_id?: string;
  case_name?: string;
  params?: Record<string, string>;
  knowledge?: 'none' | 'case' | 'all';
  skills?: string[];
  mcp_servers?: string[];
  max_tokens?: number;
}

export type AgentStructuredMode = "prompt" | "json_object" | "json_schema" | "auto";

export interface AgentRuntimeSettings {
  structured_mode: AgentStructuredMode;
  schema_repair_attempts: number;
  validation_repair_attempts: number;
  require_approval: boolean;
  max_clause_chars: number;
  max_facts_chars: number;
  law_search_limit: number;
  contract_review_max_tokens: number;
  litigation_draft_max_tokens: number;
}

export interface AgentRuntimeSettingsState {
  settings: AgentRuntimeSettings;
  defaults: AgentRuntimeSettings;
  workflows: string[];
  storage: {
    runtime_db: string;
    checkpoint_db: string;
  };
}

export interface ModelProfile {
  id: string;
  name: string;
  kind: "local" | "cloud";
  base_url: string;
  model: string;
  quality_model: string;
  timeout_s: number;
  api_key_set: boolean;
  api_key_hint: string;
}

export interface ModelSettingsState {
  mode: "local" | "cloud";
  active_id: string;
  local: ModelProfile;
  cloud: ModelProfile;
  profiles: ModelProfile[];
}

export interface ModelUsageDailyPoint {
  date: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ModelUsageModelRow {
  model: string;
  provider: string;
  profile_kind: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  last_used: string;
}

export interface ModelUsageTaskRow {
  task: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ModelUsageProviderRow {
  provider: string;
  requests: number;
  total_tokens: number;
  model_count: number;
}

export interface ModelUsageResponse {
  range: string;
  summary: {
    requests: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    cached_tokens: number;
    active_days: number;
    model_count: number;
    avg_tokens_per_request: number;
  };
  daily: ModelUsageDailyPoint[];
  models: ModelUsageModelRow[];
  providers: ModelUsageProviderRow[];
  tasks: ModelUsageTaskRow[];
}

export interface SummaryCreate {
  title: string;
  question: string;
  sources: SourceReference[];
}

export interface SummarySourcesUpdate {
  add: SourceReference[];
  remove: string[];
  confirm_remove?: boolean;
}

export interface Deadline {
  id: string;
  case_id: string;
  case_name: string;
  source_material_id: string | null;
  title: string;
  deadline_type: string;
  due_date: string;
  reminder_rules: string[];
  is_completed: boolean;
  assignee: string | null;
  task_id: string | null;
  task_title: string | null;
  task_status: string | null;
  created_at: string;
}

export interface DeadlineCreate {
  case_id: string;
  title: string;
  due_date: string;
}

export interface AuditLog {
  id: number;
  case_id: string | null;
  actor: string;
  action_type: string;
  target_entity: string;
  target_id: string;
  diff_snapshot: Record<string, unknown> | null;
  created_at: string;
}

export interface PlaybookRule {
  id: string;
  name: string;
  category: string;
  our_role: string | null;
  clause_topic: string;
  rule_text: string;
  severity: string;
  active: boolean;
  created_at: string;
}

// ---- 诉讼文书起草 ----

export type LitigationDocType = "complaint" | "defense" | "representation" | "legal_opinion";

export interface LitigationDocument {
  id: string;
  case_id: string;
  doc_type: LitigationDocType;
  title: string;
  parties: string;
  claims: string;
  facts: string;
  focus_points: string;
  current_version_id: string | null;
  current_version_number: number | null;
  current_sources: LawSource[];
  latest_task_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LitigationDocumentVersion {
  id: string;
  document_id: string;
  version_number: number;
  status: "draft" | "edited" | "confirmed";
  body: string;
  citations: Record<string, LawSource>;
  base_version_id: string | null;
  task_id: string | null;
  attempt_id: string | null;
  generator_provider: string | null;
  requested_provider: string | null;
  actual_model: string | null;
  coverage: Record<string, unknown>;
  saved_at: string;
  confirmed_at: string | null;
}

export interface LitigationDocumentList {
  items: LitigationDocument[];
  total: number;
}

export interface LitigationDocumentDetail {
  document: LitigationDocument;
  sources: LawSource[];
  current_version: LitigationDocumentVersion | null;
  versions: LitigationDocumentVersion[];
  issues: CitationIssue[];
}

export interface LitigationDocumentCreate {
  doc_type: LitigationDocType;
  title: string;
  parties: string;
  claims: string;
  facts: string;
  focus_points: string;
}

// ---- C1 审查表 ----
export interface ExtractionColumn {
  key: string;
  label: string;
}

export interface ExtractionTable {
  id: string;
  case_id: string;
  name: string;
  columns: ExtractionColumn[];
  created_at: string;
}

export interface ExtractionCell {
  row_key: string;
  row_label: string;
  column_key: string;
  value: string | null;
  source_id: string | null;
  locator: Record<string, unknown> | null;
  updated_at: string | null;
}


export interface InboxItem {
  id: string;
  kind: 'deadline' | 'task' | 'update' | 'manual';
  title: string;
  body: string;
  case_id: string | null;
  ref_type: string;
  ref_id: string;
  priority: 'important' | 'normal';
  status: 'todo' | 'doing' | 'done';
  read: boolean;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

/** 文件总览：本地上传材料 + 任务生成交付物，只索引不复制 */
export interface FileEntry {
  id: string;
  source: 'upload' | 'generated';
  name: string;
  filename: string;
  ext: string;
  type_group: string;
  size_bytes: number;
  created_at: string;
  modified_at: string;
  path: string;
  case_id: string;
  case_name: string;
  category: string;
  version: number | null;
  status: string | null;
  available: boolean;
  storage_hint: string;
}

export interface FileEntryList {
  items: FileEntry[];
  total: number;
  uploads: number;
  generated: number;
  exts: Record<string, number>;
}

export interface HomeItem {
  id: string;
  name: string;
  item_type: string;
  case_name: string;
  start_at: string;
  end_at: string;
  status: string;
}

export interface HomeItemList {
  items: HomeItem[];
}

export type HomeItemKind = "todo" | "active" | "review";

export type McpTransport = "stdio" | "streamable-http" | "sse";

export interface McpServerConfig {
  id: string;
  name: string;
  description: string;
  transport: McpTransport;
  command: string;
  args: string[];
  url: string;
  env: Record<string, string>;
  headers: Record<string, string>;
  enabled: boolean;
}

export interface McpServerList {
  servers: McpServerConfig[];
}

export interface AgentSkillConfig {
  id: string;
  name: string;
  description: string;
  prompt: string;
  enabled: boolean;
  builtin: boolean;
}

export interface AgentSkillList {
  skills: AgentSkillConfig[];
}

export interface AgentTestResult {
  ok: boolean;
  message: string;
}
