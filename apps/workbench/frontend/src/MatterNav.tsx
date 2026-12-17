import { IconBook, IconFile, IconPen, IconScale, IconSearch, IconTable } from './icons';
import type { View } from './navigation';

const tools = [
  ['matter-law-search', '查法规', IconSearch],
  ['matter-case-search', '查类案', IconBook],
  ['matter-research', '研究摘要', IconBook],
  ['matter-contract', '合同审查', IconScale],
  ['matter-litigation', '起草文书', IconPen],
  ['extraction-tables', '打开审查表', IconTable],
] as const;

export default function MatterNav({ archived, open }: { archived: boolean; open: (view: View) => void }) {
  return (
    <nav className="matter-nav" aria-label="本案工具">
      <button type="button" onClick={event => {
        const panel = event.currentTarget.closest('.case-workspace')?.querySelector('.materials-panel');
        panel?.scrollIntoView({ block: 'start' });
      }}><IconFile size={15} />本案材料</button>
      {tools.map(([id, title, Icon]) =>
        archived && id !== 'extraction-tables' ? null :
          <button key={id} type="button" onClick={() => open(id)}>
            <Icon size={15} />{title}
          </button>
      )}
    </nav>
  );
}
