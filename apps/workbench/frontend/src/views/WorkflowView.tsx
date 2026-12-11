/** D1 工作流：模板 → 案件实例 → 步骤勾选 */

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { IconFlow } from '../icons';
import './WorkflowView.css';

interface Props {
  caseId: string;
  archived: boolean;
}

interface RunStep {
  id: string;
  step_key: string;
  title: string;
  task_type: string | null;
  status: string;
  task_id: string | null;
}

interface Run {
  id: string;
  name: string;
  total: number;
  done: number;
  steps: RunStep[];
}

interface Template {
  id: string;
  name: string;
  description: string;
  steps: Array<{ key: string; title: string; task_type?: string | null }>;
}

const STEP_DRAFT = '解析合同|parse\n生成审查|review\n律师确认';

export default function WorkflowView({ caseId, archived }: Props) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [stepDraft, setStepDraft] = useState(STEP_DRAFT);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [templateList, runList] = await Promise.all([
        api.listWorkflowTemplates(),
        api.listWorkflowRuns(caseId),
      ]);
      setTemplates(templateList);
      setRuns(runList as Run[]);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '工作流加载失败');
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  function parseSteps(): Array<{ title: string; task_type: string | null }> {
    return stepDraft
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const [title, taskType] = line.split('|').map(part => part.trim());
        return {
          title: title || '未命名步骤',
          task_type: taskType && taskType.length > 0 ? taskType : null,
        };
      });
  }

  async function createTemplate() {
    const steps = parseSteps();
    if (!templateName.trim() || steps.length === 0) {
      setError('请填写模板名与至少一个步骤');
      return;
    }
    setBusy(true);
    try {
      await api.createWorkflowTemplate({ name: templateName.trim(), steps });
      setTemplateName('');
      setNotice('模板已创建');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  async function startRun(templateId: string) {
    try {
      const run = await api.createWorkflowRun(caseId, { template_id: templateId });
      setNotice(`已启动「${run.name}」`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '启动失败');
    }
  }

  async function toggleStep(runId: string, step: RunStep) {
    const next = step.status === 'done' ? 'pending' : 'done';
    try {
      await api.updateWorkflowStep(runId, step.id, { status: next });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '更新失败');
    }
  }

  async function removeTemplate(templateId: string) {
    if (!window.confirm('删除该模板？')) return;
    try {
      await api.deleteWorkflowTemplate(templateId);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败');
    }
  }

  async function removeRun(runId: string) {
    if (!window.confirm('删除该工作流实例？')) return;
    try {
      await api.deleteWorkflowRun(runId);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败');
    }
  }

  return (
    <div className="workflow-main">
      <div className="workflow-header">
        <h2 className="page-heading">
          <IconFlow size={20} />
          工作流
        </h2>
        <span className="workflow-sub">按模板推进案件流程，步骤可关联任务类型</span>
      </div>

      {error && <div className="view-error" role="alert">{error}</div>}
      {notice && <div className="workflow-notice">{notice}</div>}

      <div className="workflow-layout">
        <aside className="workflow-sidebar">
          {!archived && (
            <div className="workflow-create">
              <input
                className="text-input"
                placeholder="模板名，如：合同审查标准流程"
                value={templateName}
                onChange={event => setTemplateName(event.target.value)}
                disabled={busy}
              />
              <textarea
                className="text-input"
                rows={4}
                placeholder="每行一个步骤：标题|任务类型（parse/search/summarize/review/litigation，可留空）"
                value={stepDraft}
                onChange={event => setStepDraft(event.target.value)}
                disabled={busy}
              />
              <button className="btn-primary" type="button" onClick={() => void createTemplate()} disabled={busy}>
                新建模板
              </button>
            </div>
          )}

          <div className="workflow-template-list">
            <h4>模板</h4>
            {templates.length === 0 && <div className="workflow-empty">暂无模板</div>}
            {templates.map(template => (
              <div key={template.id} className="workflow-template">
                <div className="workflow-template-head">
                  <span className="workflow-template-name">{template.name}</span>
                  <span className="workflow-template-count">{template.steps.length} 步</span>
                </div>
                <div className="workflow-template-actions">
                  <button
                    className="btn-secondary"
                    type="button"
                    disabled={archived}
                    onClick={() => void startRun(template.id)}
                  >
                    启动
                  </button>
                  {!archived && (
                    <button className="workflow-link" type="button" onClick={() => void removeTemplate(template.id)}>
                      删除
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <section className="workflow-canvas">
          {runs.length === 0 ? (
            <div className="workflow-empty">从左侧模板启动一个工作流</div>
          ) : (
            runs.map(run => (
              <div key={run.id} className="workflow-run">
                <div className="workflow-run-head">
                  <h3>{run.name}</h3>
                  <span className="workflow-progress">
                    {run.done}/{run.total}
                  </span>
                  {!archived && (
                    <button className="workflow-link" type="button" onClick={() => void removeRun(run.id)}>
                      删除
                    </button>
                  )}
                </div>
                <ul className="workflow-steps">
                  {run.steps.map(step => (
                    <li key={step.id} className={`workflow-step ${step.status === 'done' ? 'done' : ''}`}>
                      <label>
                        <input
                          type="checkbox"
                          checked={step.status === 'done'}
                          disabled={archived}
                          onChange={() => void toggleStep(run.id, step)}
                        />
                        <span className="workflow-step-title">{step.title}</span>
                        {step.task_type && <span className="workflow-step-type">{step.task_type}</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
