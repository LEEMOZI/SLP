import { useCallback, useEffect, useState } from 'react';

const PINNED_CASES_KEY = 'slp-pinned-case-ids';

function loadPinnedCaseIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(PINNED_CASES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function usePinnedCases() {
  const [pinnedCaseIds, setPinnedCaseIds] = useState<string[]>(loadPinnedCaseIds);

  useEffect(() => {
    localStorage.setItem(PINNED_CASES_KEY, JSON.stringify(pinnedCaseIds));
  }, [pinnedCaseIds]);

  const togglePinnedCase = useCallback((caseId: string) => {
    setPinnedCaseIds(current =>
      current.includes(caseId)
        ? current.filter(id => id !== caseId)
        : [...current, caseId],
    );
  }, []);

  return { pinnedCaseIds, togglePinnedCase };
}
