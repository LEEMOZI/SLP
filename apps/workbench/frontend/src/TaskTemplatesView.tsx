/** 管理 › 任务模板：选择案件后查看并套用成熟的任务工作流模板 */

import { useEffect, useMemo, useState } from 'react';
import type { CaseItem } from './types';
import TaskTemplatesPanel from './TaskTemplatesPanel';
import { IconTemplate } from './icons';

interface Props {
  cases: CaseItem[];
  onNotify: (message: string, isError?: boolean) => void;
}

export default function TaskTemplatesView({ cases, onNotify }: Props) {
  const activeCases = useMemo(() => cases.filter(item => !item.archived_at), [cases]);
  const [caseId, setCaseId] = useState(activeCases[0]?.id ?? '');

  useEffect(() => {
    if (caseId && activeCases.some(item => item.id === caseId)) return;
    setCaseId(activeCases[0]?.id ?? '');
  }, [activeCases, caseId]);

  return (
    <main className="task-templates-main">
      <header className="task-templates-head">
        <div>
          <span className="eyebrow">TASK TEMPLATES</span>
          <h1 className="page-heading">
            <IconTemplate size={20} />
            任务模板
          </h1>
          <p>
            管理日常使用频率高、流程成熟的任务工作流模板；选择案件后可直接套用模板创建任务或生成文件。
          </p>
        </div>
        <label className="task-templates-case">
          <span>使用案件</span>
          <select value={caseId} onChange={event => setCaseId(event.target.value)}>
            <option value="">请选择案件</option>
            {activeCases.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.case_no ? `（${item.case_no}）` : ''}
              </option>
            ))}
          </select>
        </label>
      </header>

      {caseId ? (
        <TaskTemplatesPanel
          key={caseId}
          caseId={caseId}
          hideHeading
          onCreated={task => onNotify(`已创建任务：${task.title}`)}
          onExported={() => onNotify('已根据模板生成文件')}
        />
      ) : (
        <div className="empty-state compact">
          <strong>请先选择案件</strong>
          <span>套用任务模板需要案件上下文；可先在「我的案件」中创建案件。</span>
        </div>
      )}
    </main>
  );
}
