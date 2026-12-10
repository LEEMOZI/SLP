import { useEffect, useState } from 'react';
import { api } from './api';
import type { CaseItem, CaseUpdatePayload } from './types';
import CaseDashboard from './CaseDashboard';
import CaseTimeline from './CaseTimeline';
import CaseFactSheetPanel from './CaseFactSheetPanel';
import MaterialsPanel from './MaterialsPanel';
import SearchPanel from './SearchPanel';
import ResearchPanel from './ResearchPanel';
import ContractReviewPanel from './ContractReviewPanel';
import LitigationDraftingPanel from './LitigationDraftingPanel';
import TaskTemplatesPanel from './TaskTemplatesPanel';
import TaskCenter from './TaskCenter';
import CaseEditDialog from './CaseEditDialog';

type CaseWorkspaceTab =
  'dashboard' | 'materials' | 'search' | 'research' | 'contract' | 'litigation' | 'tasks';

interface Props {
  caseItem: CaseItem;
  onArchive: () => void;
  onEdit: () => void;
  onUpdated: () => void;
}

export default function CaseWorkspace({ caseItem, onArchive, onEdit, onUpdated }: Props) {
  const [activeTab, setActiveTab] = useState<CaseWorkspaceTab>('dashboard');
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [retryTask, setRetryTask] = useState<any>(null);
  const [researchRefreshToken, setResearchRefreshToken] = useState(0);
  const [activeSummaryId, setActiveSummaryId] = useState<string | null>(null);
  const [stagedSources, setStagedSources] = useState<any[]>([]);
  const [addingResearch, setAddingResearch] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const clearRetryRequest = () => setRetryTask(null);

  const handleAddResearchSources = (sources: any[]) => {
    if (!caseItem.archived_at || sources.length === 0 || addingResearch) return;
    const uniqueSources = sources.filter(
      (source, index) =>
        sources.findIndex(item => item.kind === source.kind && item.id === source.id) === index
    );
    setActiveTab('research');
    setRetryTask(null);
    setAddingResearch(true);
    void (async () => {
      try {
        let summaryId = activeSummaryId;
        if (!summaryId) {
          const existing = await api.listSummaries(caseItem.id);
          summaryId = existing.items[0]?.id || null;
        }
        if (summaryId) {
          await api.updateSummarySources(summaryId, { add: uniqueSources, remove: [] });
        } else {
          const created = await api.createSummary(caseItem.id, {
            title: '研究摘要',
            question: '',
            sources: uniqueSources,
          });
          summaryId = created.summary.id;
        }
        setActiveSummaryId(summaryId);
        const addedKeys = new Set(uniqueSources.map(source => `${source.kind}:${source.id}`));
        setStagedSources(current =>
          current.filter(source => !addedKeys.has(`${source.kind}:${source.id}`))
        );
        setResearchRefreshToken(value => value + 1);
        setNotice(`已将 ${uniqueSources.length} 个来源加入当前研究摘要`);
        setError('');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '来源加入研究失败');
      } finally {
        setAddingResearch(false);
      }
    })();
  };

  const handleToggleResearchSource = (source: any) => {
    setStagedSources(current => {
      const exists = current.some(item => item.kind === source.kind && item.id === source.id);
      return exists
        ? current.filter(item => item.kind !== source.kind || item.id !== source.id)
        : [...current, source];
    });
  };

  const handleRetryTask = (task: any) => {
    setRetryTask(task);
    setActiveTab(
      task.task_type === 'parse'
        ? 'materials'
        : task.task_type === 'summarize'
          ? 'research'
          : 'search'
    );
  };

  const formatTime = (value: string | null) => {
    if (!value) return '尚未打开';
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  };

  return (
    <div className="case-workspace" aria-label="案件详情">
      {/* 案件头部信息 */}
      <div className="workspace-heading">
        <div>
          <span className="eyebrow">CURRENT CASE</span>
          <div className="case-title-row">
            <h2>{caseItem.name}</h2>
            {caseItem.archived_at && <span className="archived-badge">已归档</span>}
            {caseItem.confidentiality !== 'normal' && (
              <span className={`archived-badge confidentiality-${caseItem.confidentiality}`}>
                {caseItem.confidentiality === 'secret' ? '绝密' : '保密'}
              </span>
            )}
          </div>
          <p>案件编号 {caseItem.id}</p>
          <div className="case-tags">
            {caseItem.case_no && <span className="case-tag">案号：{caseItem.case_no}</span>}
            {caseItem.case_type && <span className="case-tag">{caseItem.case_type}</span>}
            {caseItem.jurisdiction && <span className="case-tag">{caseItem.jurisdiction}</span>}
            {caseItem.stage && <span className="case-tag">阶段：{caseItem.stage}</span>}
            {caseItem.client_name && <span className="case-tag">客户：{caseItem.client_name}</span>}
            {caseItem.lead_user && <span className="case-tag">负责人：{caseItem.lead_user}</span>}
            {caseItem.opposing_party && (
              <span className="case-tag">对方：{caseItem.opposing_party}</span>
            )}
          </div>
        </div>
        {!caseItem.archived_at && (
          <div className="workspace-actions">
            <button className="button secondary" type="button" onClick={onEdit}>
              编辑信息
            </button>
            <button className="button danger-quiet" type="button" onClick={onArchive}>
              归档案件
            </button>
          </div>
        )}
      </div>

      {/* 案件元数据 */}
      <div className="case-metadata">
        <div>
          <span>创建时间</span>
          <strong>{formatTime(caseItem.created_at)}</strong>
        </div>
        <div>
          <span>最近打开</span>
          <strong>{formatTime(caseItem.last_opened_at)}</strong>
        </div>
        <div>
          <span>最近更新</span>
          <strong>{formatTime(caseItem.updated_at)}</strong>
        </div>
      </div>

      {/* 案件概览 */}
      <CaseDashboard caseId={caseItem.id} refreshToken={researchRefreshToken} />

      {/* 案件时间线 */}
      <CaseTimeline caseId={caseItem.id} refreshToken={researchRefreshToken} />

      {/* 结构化事实表 */}
      <CaseFactSheetPanel
        caseId={caseItem.id}
        archived={Boolean(caseItem.archived_at)}
        refreshToken={researchRefreshToken}
      />

      {/* 任务模板面板 */}
      {!caseItem.archived_at && (
        <TaskTemplatesPanel
          caseId={caseItem.id}
          onCreated={(_task, template) => {
            setNotice(`已按模板“${template.name}”创建任务`);
            setError('');
            setResearchRefreshToken(current => current + 1);
            void api.home();
          }}
          onExported={(delivery, template) => {
            setNotice(`已生成“${template.name}”：${delivery.summary_title}`);
            setError('');
            setResearchRefreshToken(current => current + 1);
            void api.home();
          }}
        />
      )}

      {/* 工作区标签页 */}
      <div className="workspace-tabs" role="tablist" aria-label="案件功能">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dashboard'}
          className={activeTab === 'dashboard' ? 'active' : ''}
          onClick={() => {
            setActiveTab('dashboard');
            setRetryTask(null);
          }}
        >
          概览
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'materials'}
          className={activeTab === 'materials' ? 'active' : ''}
          onClick={() => {
            setActiveTab('materials');
            setRetryTask(null);
          }}
        >
          材料
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'search'}
          className={activeTab === 'search' ? 'active' : ''}
          onClick={() => {
            setActiveTab('search');
            setRetryTask(null);
          }}
        >
          检索
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'research'}
          className={activeTab === 'research' ? 'active' : ''}
          onClick={() => {
            setActiveTab('research');
            setRetryTask(null);
          }}
        >
          研究
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'contract'}
          className={activeTab === 'contract' ? 'active' : ''}
          onClick={() => {
            setActiveTab('contract');
            setRetryTask(null);
          }}
        >
          合同审查
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'litigation'}
          className={activeTab === 'litigation' ? 'active' : ''}
          onClick={() => {
            setActiveTab('litigation');
            setRetryTask(null);
          }}
        >
          诉讼文书
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tasks'}
          className={activeTab === 'tasks' ? 'active' : ''}
          onClick={() => {
            setActiveTab('tasks');
            setRetryTask(null);
          }}
        >
          任务
        </button>
      </div>

      {/* 工作区内容 */}
      <div className="workspace-tab-content" role="tabpanel">
        {activeTab === 'dashboard' && (
          <CaseDashboard caseId={caseItem.id} refreshToken={researchRefreshToken} />
        )}
        {activeTab === 'materials' && (
          <MaterialsPanel
            caseId={caseItem.id}
            archived={Boolean(caseItem.archived_at)}
            retryTask={retryTask?.task_type === 'parse' ? retryTask : null}
            onRetryHandled={clearRetryRequest}
            addingResearch={addingResearch}
            onAddResearchSource={source => handleAddResearchSources([source])}
          />
        )}
        {activeTab === 'search' && (
          <SearchPanel
            caseId={caseItem.id}
            archived={Boolean(caseItem.archived_at)}
            retryTask={retryTask?.task_type === 'search' ? retryTask : null}
            onRetryHandled={clearRetryRequest}
            stagedSources={stagedSources}
            addingResearch={addingResearch}
            onToggleResearchSource={handleToggleResearchSource}
            onAddResearchSources={handleAddResearchSources}
          />
        )}
        {activeTab === 'research' && (
          <ResearchPanel
            caseId={caseItem.id}
            archived={Boolean(caseItem.archived_at)}
            activeSummaryId={activeSummaryId}
            onActiveSummaryChange={setActiveSummaryId}
            refreshToken={researchRefreshToken}
            retryTask={retryTask?.task_type === 'summarize' ? retryTask : null}
            onRetryHandled={clearRetryRequest}
          />
        )}
        {activeTab === 'contract' && (
          <ContractReviewPanel
            caseId={caseItem.id}
            archived={Boolean(caseItem.archived_at)}
            refreshToken={researchRefreshToken}
          />
        )}
        {activeTab === 'litigation' && (
          <LitigationDraftingPanel
            caseId={caseItem.id}
            archived={Boolean(caseItem.archived_at)}
            refreshToken={researchRefreshToken}
          />
        )}
        {activeTab === 'tasks' && (
          <TaskCenter cases={[]} caseId={caseItem.id} onRetryTask={handleRetryTask} />
        )}
      </div>

      {/* 错误和通知 */}
      {(error || notice) && (
        <div className={`message ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              setNotice('');
            }}
            aria-label="关闭提示"
          >
            ×
          </button>
        </div>
      )}

      {/* 编辑对话框 */}
      {editDialogOpen && (
        <CaseEditDialog
          caseItem={caseItem}
          clients={[]}
          busy={false}
          onSave={() => {
            setEditDialogOpen(false);
            onUpdated();
          }}
          onClose={() => setEditDialogOpen(false)}
        />
      )}
    </div>
  );
}
