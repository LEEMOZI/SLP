/** 管理 › 模板库：文书模板与任务模板两个子功能模块 */

import type { CaseItem } from './types';
import TemplatesDialog from './TemplatesDialog';
import TaskTemplatesView from './TaskTemplatesView';
import { IconBookMarked } from './icons';
import './TemplateLibraryView.css';

interface Props {
  cases: CaseItem[];
  onNotify: (message: string, isError?: boolean) => void;
}

export default function TemplateLibraryView({ cases, onNotify }: Props) {
  return (
    <main className="template-library-main">
      <header className="template-library-head">
        <span className="eyebrow">TEMPLATE LIBRARY</span>
        <h1 className="page-heading">
          <IconBookMarked size={20} />
          模板库
        </h1>
        <p>集中管理文书范本与任务工作流模板，两个子模块均可直接创建、复用和维护。</p>
      </header>

      <div className="template-library-blocks">
        <section className="template-library-block" aria-label="文书模板">
          <TemplatesDialog
            asPage
            title="文书模板"
            subtitle="创建和管理可借鉴、参考复用的法律文件范本。"
          />
        </section>
        <section className="template-library-block" aria-label="任务模板">
          <TaskTemplatesView cases={cases} onNotify={onNotify} />
        </section>
      </div>
    </main>
  );
}
