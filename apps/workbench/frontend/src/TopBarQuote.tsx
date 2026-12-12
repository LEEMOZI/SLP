/** 顶栏法律格言：未选中案件时居中显示，每 30 秒轮换一条 */

import { useEffect, useState } from 'react';
import { LEGAL_QUOTES } from './legalQuotes';

export default function TopBarQuote() {
  const [index, setIndex] = useState(() =>
    Math.floor(Math.random() * LEGAL_QUOTES.length),
  );

  useEffect(() => {
    const timer = window.setInterval(
      () => setIndex(current => (current + 1) % LEGAL_QUOTES.length),
      30_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const quote = LEGAL_QUOTES[index];

  return (
    <span
      key={index}
      className="topbar-quote"
      title={`${quote.text} —— ${quote.source}`}
    >
      “{quote.text}”
      <em>—— {quote.source}</em>
    </span>
  );
}
