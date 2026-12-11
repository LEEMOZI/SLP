/** 期限日历：按月展示期限分布，点击某天筛选列表 */

import { useMemo, useState } from 'react';
import type { Deadline } from './types';
import './DeadlineCalendar.css';

interface Props {
  deadlines: Deadline[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function ymd(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export default function DeadlineCalendar({ deadlines, selectedDate, onSelectDate }: Props) {
  const today = useMemo(() => ymd(new Date()), []);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const byDate = useMemo(() => {
    const map = new Map<string, Deadline[]>();
    for (const item of deadlines) {
      const key = item.due_date.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [deadlines]);

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    // 周一为一周起点：周日(0) → 6
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const list: Array<{ date: string; day: number } | null> = [];
    for (let i = 0; i < offset; i += 1) list.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      list.push({ date: ymd(new Date(cursor.year, cursor.month, day)), day });
    }
    return list;
  }, [cursor]);

  const shift = (delta: number) => {
    setCursor(prev => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <section className="deadline-calendar" aria-label="期限日历">
      <header className="deadline-calendar-head">
        <div className="deadline-calendar-title">
          {cursor.year} 年 {cursor.month + 1} 月
          <span className="deadline-calendar-count">
            本月 {cells.reduce((sum, cell) => (cell ? sum + (byDate.get(cell.date)?.length ?? 0) : sum), 0)} 项
          </span>
        </div>
        <div className="deadline-calendar-actions">
          {selectedDate && (
            <button className="deadline-calendar-link" type="button" onClick={() => onSelectDate(null)}>
              清除筛选
            </button>
          )}
          <button className="deadline-calendar-nav" type="button" onClick={() => shift(-1)} aria-label="上个月">‹</button>
          <button
            className="deadline-calendar-today"
            type="button"
            onClick={() => {
              const now = new Date();
              setCursor({ year: now.getFullYear(), month: now.getMonth() });
              onSelectDate(today);
            }}
          >
            今天
          </button>
          <button className="deadline-calendar-nav" type="button" onClick={() => shift(1)} aria-label="下个月">›</button>
        </div>
      </header>

      <div className="deadline-calendar-grid">
        {WEEKDAYS.map(day => (
          <div key={day} className="deadline-calendar-weekday">{day}</div>
        ))}
        {cells.map((cell, index) => {
          if (!cell) return <div key={`empty-${index}`} className="deadline-calendar-cell empty" />;
          const items = byDate.get(cell.date) ?? [];
          const overdue = items.some(item => !item.is_completed && cell.date < today);
          const active = selectedDate === cell.date;
          return (
            <button
              key={cell.date}
              data-date={cell.date}
              type="button"
              className={`deadline-calendar-cell ${active ? 'active' : ''} ${cell.date === today ? 'today' : ''}`}
              onClick={() => onSelectDate(active ? null : cell.date)}
              title={items.length > 0 ? items.map(item => item.title).join('、') : undefined}
            >
              <span className="deadline-calendar-day">{cell.day}</span>
              {items.length > 0 && (
                <span className={`deadline-calendar-dots ${overdue ? 'overdue' : ''}`}>
                  {items.slice(0, 3).map(item => (
                    <span key={item.id} className={`deadline-dot ${item.is_completed ? 'done' : ''}`} />
                  ))}
                  {items.length > 3 && <span className="deadline-dot-more">+{items.length - 3}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
