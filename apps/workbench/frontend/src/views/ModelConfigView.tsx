/** 管理 › 模型：从设置页独立出来，保存后对摘要、审查、文书与助手生效 */

import AgentRuntimeSettingsCard from '../AgentRuntimeSettingsCard';
import ModelSettingsCard from '../ModelSettingsCard';
import { IconCpu } from '../icons';
import './AgentConfigView.css';

interface Props {
  onNotify: (message: string, isError?: boolean) => void;
}

export default function ModelConfigView({ onNotify }: Props) {
  return (
    <div className="agent-config-page">
      <header className="agent-config-head">
        <div>
          <h1 className="page-heading">
            <IconCpu size={20} />
            模型
          </h1>
          <p>选择本地或云端模型服务；保存后用于研究摘要、合同审查、诉讼文书与案内助手。</p>
        </div>
        <span className="agent-config-count">配置保存在本机</span>
      </header>

      <div className="agent-note">
        <strong>生效范围：</strong>
        模型配置写入本机共享配置后，工作台生成任务与能力适配器会使用同一份设置。
        修改模型不会自动重跑已完成的任务。
      </div>

      <ModelSettingsCard onNotify={onNotify} />
      <AgentRuntimeSettingsCard onNotify={onNotify} />
    </div>
  );
}
