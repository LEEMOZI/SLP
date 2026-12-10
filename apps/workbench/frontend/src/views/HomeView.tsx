import React from 'react';
import Sidebar from '../Sidebar';

export default function HomeView() {
  return (
    <div className="view-container">
      <div className="overview-grid">
        <div className="overview-card">
          <div className="overview-icon">📋</div>
          <div className="overview-value">0</div>
          <div className="overview-label">进行中任务</div>
        </div>
        <div className="overview-card">
          <div className="overview-icon">📝</div>
          <div className="overview-value">0</div>
          <div className="overview-label">待审核成果</div>
        </div>
        <div className="overview-card">
          <div className="overview-icon">❌</div>
          <div className="overview-value">0</div>
          <div className="overview-label">解析失败材料</div>
        </div>
        <div className="overview-card">
          <div className="overview-icon">💬</div>
          <div className="overview-value">0</div>
          <div className="overview-label">进行中咨询</div>
        </div>
      </div>

      <div className="quick-actions">
        <h2 className="quick-actions-title">快捷入口</h2>
        <div className="quick-grid">
          <button className="quick-card" type="button">
            <div className="quick-card-icon">➕</div>
            <div className="quick-card-title">新建案件</div>
          </button>
          <button className="quick-card" type="button">
            <div className="quick-card-icon">📄</div>
            <div className="quick-card-title">上传材料</div>
          </button>
          <button className="quick-card" type="button">
            <div className="quick-card-icon">🔍</div>
            <div className="quick-card-title">智能检索</div>
          </button>
          <button className="quick-card" type="button">
            <div className="quick-card-icon">📝</div>
            <div className="quick-card-title">合同审查</div>
          </button>
          <button className="quick-card" type="button">
            <div className="quick-card-icon">⚖️</div>
            <div className="quick-card-title">诉讼文书</div>
          </button>
          <button className="quick-card" type="button">
            <div className="quick-card-icon">✅</div>
            <div className="quick-card-title">任务中心</div>
          </button>
        </div>
      </div>
    </div>
  );
}