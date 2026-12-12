/** 发布/裁判年份：单个年份或起止年份区间，两种方式互斥 */

import './PublishTimeRange.css';

const YEARS = Array.from({ length: 27 }, (_, index) => String(2026 - index));
const PUBLISH_YEARS = ['不限年份', ...Array.from({ length: 7 }, (_, index) => String(2026 - index)), '2020年以前'];

function isSpecificYear(value: string): boolean {
  return /^20\d{2}$/.test(value);
}

interface Props {
  label?: string;
  time: string;
  start: string;
  end: string;
  onChange: (key: 'publishTime' | 'publishStart' | 'publishEnd', value: string) => void;
}

export default function PublishTimeRange({
  label = '发布时间',
  time,
  start,
  end,
  onChange,
}: Props) {
  const rangeUsed = Boolean(start || end);
  const rangeDisabled = isSpecificYear(time);

  function changeTime(value: string) {
    onChange('publishTime', value);
    if (isSpecificYear(value)) {
      onChange('publishStart', '');
      onChange('publishEnd', '');
    }
  }

  function changeRange(key: 'publishStart' | 'publishEnd', value: string) {
    onChange(key, value);
    if (value) onChange('publishTime', '不限年份');
  }

  return (
    <div className="publish-time-range">
      <span className="publish-time-label">{label}</span>

      <select
        className="publish-time-select"
        value={time}
        onChange={event => changeTime(event.target.value)}
        disabled={rangeUsed}
        aria-label={label}
      >
        {PUBLISH_YEARS.map(option => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>

      <select
        className="publish-time-start"
        value={start}
        onChange={event => changeRange('publishStart', event.target.value)}
        disabled={rangeDisabled}
        aria-label="起始年份"
      >
        <option value="">起始年份</option>
        {YEARS.map(year => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>

      <em className="publish-time-dash">—</em>

      <select
        className="publish-time-end"
        value={end}
        onChange={event => changeRange('publishEnd', event.target.value)}
        disabled={rangeDisabled}
        aria-label="截止年份"
      >
        <option value="">截止年份</option>
        {YEARS.map(year => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </div>
  );
}
