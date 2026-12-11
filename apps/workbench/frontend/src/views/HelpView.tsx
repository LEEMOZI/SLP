/** 帮助：上手路径、快捷键、常见问题与数据位置 */

import './HelpView.css';

const FLOW = [
  { step: '1', title: '建案', desc: '「我的案件」→ 新建案件，选择分类并填写案号' },
  { step: '2', title: '上传材料', desc: '「案件工具 → 材料管理」上传 PDF/DOCX，解析为可引用段落' },
  { step: '3', title: '检索与摘要', desc: '「智能检索」查法条/判例，加入研究后生成带来源的摘要' },
  { step: '4', title: '审查与文书', desc: '合同审查按 Playbook 查缺失条款；诉讼文书生成初稿' },
  { step: '5', title: '交付与期限', desc: '导出 DOCX/Markdown；期限中心管理日程并导出 .ics' },
];

const SHORTCUTS = [
  { keys: 'Ctrl / ⌘ + K', desc: '打开命令面板，快速跳转任意模块' },
  { keys: 'Ctrl / ⌘ + .', desc: '展开或收起右侧上下文栏' },
  { keys: 'Ctrl / ⌘ + \\', desc: '折叠左侧二级菜单' },
  { keys: '⌘ / Ctrl + Enter', desc: '在右栏助手中发送提问' },
];

const FAQ = [
  {
    q: '页面提示「服务不可用」怎么办？',
    a: '检查右上角服务指示灯。红点表示对应服务未启动；本地模型需先打开 LM Studio，检索服务需启动 8765/8766。',
  },
  {
    q: '上传材料后解析失败？',
    a: '能力适配器（8790）未启动时无法解析。启动后重试；扫描件需先做 OCR。',
  },
  {
    q: '助手回答不出内容？',
    a: '助手只依据本案研究摘要的来源作答。请先在「智能检索」把结果加入研究并生成摘要。',
  },
  {
    q: '数据存在哪里？如何备份？',
    a: '全部保存在本机 ~/.slp-workbench。备份即复制该目录；案件包可导出结构化数据（不含原件）。',
  },
];

export default function HelpView() {
  return (
    <div className="help-main">
      <header className="help-head">
        <h1>帮助</h1>
        <p>从建案到交付的完整路径，以及常见问题排查</p>
      </header>

      <section className="help-section">
        <h2>推荐流程</h2>
        <ol className="help-flow">
          {FLOW.map(item => (
            <li key={item.step}>
              <span className="help-flow-step">{item.step}</span>
              <div>
                <strong>{item.title}</strong>
                <p>{item.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="help-section">
        <h2>快捷键</h2>
        <ul className="help-shortcuts">
          {SHORTCUTS.map(item => (
            <li key={item.keys}>
              <kbd>{item.keys}</kbd>
              <span>{item.desc}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="help-section">
        <h2>常见问题</h2>
        <dl className="help-faq">
          {FAQ.map(item => (
            <div key={item.q}>
              <dt>{item.q}</dt>
              <dd>{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
