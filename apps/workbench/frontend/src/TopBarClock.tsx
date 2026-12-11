/** 顶栏时钟：按 macOS 菜单栏样式统一显示日期、星期与时间 */

import { useEffect, useState } from 'react';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export default function TopBarClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const date = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  const weekday = WEEKDAYS[now.getDay()];
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

  return (
    <div className="topbar-clock" aria-label={`${date} ${weekday} ${time}`}>
      <span className="topbar-clock-date">{date}</span>
      <span className="topbar-clock-week">{weekday}</span>
      <span className="topbar-clock-time">{time}</span>
    </div>
  );
}
