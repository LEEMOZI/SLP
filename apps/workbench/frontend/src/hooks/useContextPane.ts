import { useCallback, useEffect, useState } from 'react';

const CONTEXT_PANE_KEY = 'slp-context-pane-collapsed';

export function useContextPane() {
  const [contextPaneCollapsed, setContextPaneCollapsed] = useState<boolean>(() => {
    return localStorage.getItem(CONTEXT_PANE_KEY) === 'true';
  });

  useEffect(() => {
    localStorage.setItem(CONTEXT_PANE_KEY, String(contextPaneCollapsed));
  }, [contextPaneCollapsed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '.') {
        event.preventDefault();
        setContextPaneCollapsed(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleContextPane = useCallback(() => {
    setContextPaneCollapsed(prev => !prev);
  }, []);

  return { contextPaneCollapsed, setContextPaneCollapsed, toggleContextPane };
}
