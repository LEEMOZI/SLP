import type { WorkspaceAgentStructuredResult } from './types';

export interface StructuredOutlineItem {
  id: string;
  label: string;
  children?: Array<{ id: string; label: string }>;
}

export function buildStructuredOutline(
  result: WorkspaceAgentStructuredResult | undefined,
  prefix: string,
): StructuredOutlineItem[] {
  if (!result) return [];
  const conclusions = Array.isArray(result.conclusions) ? result.conclusions.filter(Boolean) : [];
  const sections = Array.isArray(result.sections) ? result.sections : [];
  const tables = Array.isArray(result.tables)
    ? result.tables.filter(table => Array.isArray(table.columns) && table.columns.length > 0)
    : [];
  const contractRisks = Array.isArray(result.contract_risks) ? result.contract_risks : [];
  const timeline = Array.isArray(result.timeline) ? result.timeline : [];
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const nextActions = Array.isArray(result.next_actions) ? result.next_actions : [];
  const unresolved = Array.isArray(result.unresolved_questions) ? result.unresolved_questions : [];
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];

  const items: StructuredOutlineItem[] = [];
  if (conclusions.length > 0 || result.overall_risk) {
    items.push({ id: `${prefix}-conclusions`, label: '核心结论' });
  }
  if (contractRisks.length > 0) {
    items.push({ id: `${prefix}-contract-risks`, label: '合同风险与修订意见表' });
  }
  if (sections.length > 0) {
    items.push({
      id: `${prefix}-section-0`,
      label: '详细分析',
      children: sections.map((section, index) => ({
        id: `${prefix}-section-${index}`,
        label: section.heading || `章节 ${index + 1}`,
      })),
    });
  }
  if (tables.length > 0) {
    items.push({
      id: `${prefix}-table-0`,
      label: '表格',
      children: tables.map((table, index) => ({
        id: `${prefix}-table-${index}`,
        label: table.title || `对比表 ${index + 1}`,
      })),
    });
  }
  if (timeline.length > 0) items.push({ id: `${prefix}-timeline`, label: '时间线' });
  if (sources.length > 0) items.push({ id: `${prefix}-sources`, label: `引用来源（${sources.length}）` });
  if (nextActions.length > 0) items.push({ id: `${prefix}-actions`, label: '下一步建议' });
  if (unresolved.length > 0) items.push({ id: `${prefix}-unresolved`, label: '待核实事项' });
  if (warnings.length > 0) items.push({ id: `${prefix}-warnings`, label: '执行提示' });
  return items;
}
