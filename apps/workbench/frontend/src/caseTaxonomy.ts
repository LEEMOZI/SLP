/** 案件分类：与后端 case_categories.py 保持一致 */

export interface CategoryNode {
  value: string;
  label: string;
  children: Array<{ value: string; label: string }>;
}

export const CASE_CATEGORIES: CategoryNode[] = [
  { value: 'ANNUAL_COUNSEL', label: '常年法律顾问', children: [] },
  {
    value: 'SPECIAL_COUNSEL',
    label: '专项法律顾问',
    children: [
      { value: 'LITIGATION', label: '诉讼类' },
      { value: 'NON_LITIGATION', label: '非诉讼类' },
    ],
  },
  {
    value: 'LITIGATION_CASE',
    label: '诉讼案件',
    children: [
      { value: 'CIVIL_COMMERCIAL', label: '民商诉讼' },
      { value: 'ADMINISTRATIVE', label: '行政诉讼' },
      { value: 'CRIMINAL', label: '刑事诉讼' },
    ],
  },
  {
    value: 'ARBITRATION',
    label: '仲裁案件',
    children: [
      { value: 'LABOR', label: '劳动仲裁' },
      { value: 'COMMERCIAL_ARB', label: '商事仲裁' },
    ],
  },
];

export function categoryLabel(value?: string | null): string {
  if (!value) return '';
  return CASE_CATEGORIES.find(item => item.value === value)?.label ?? value;
}

export function subcategoryLabel(value?: string | null): string {
  if (!value) return '';
  if (value === 'CIVIL' || value === 'COMMERCIAL') return '民商诉讼';
  for (const node of CASE_CATEGORIES) {
    const hit = node.children.find(child => child.value === value);
    if (hit) return hit.label;
  }
  return value;
}

export function categoryPath(category?: string | null, subcategory?: string | null): string {
  const primary = categoryLabel(category);
  const secondary = subcategoryLabel(subcategory);
  if (!primary) return '';
  return secondary ? `${primary} · ${secondary}` : primary;
}
