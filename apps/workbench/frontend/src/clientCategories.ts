/** 客户分类：与后端 clients.CLIENT_CATEGORIES 保持一致 */

export interface ClientCategoryOption {
  value: string;
  label: string;
}

export const CLIENT_CATEGORIES: ClientCategoryOption[] = [
  { value: 'WORK_CLIENT', label: '工作客户' },
  { value: 'COURT', label: '人民法院' },
  { value: 'ARBITRATION_INSTITUTION', label: '仲裁机构' },
  { value: 'GOVERNMENT', label: '政府机构' },
  { value: 'SOCIAL_ORGANIZATION', label: '社会组织' },
  { value: 'OPPOSING_PARTY', label: '对方当事人' },
  { value: 'OTHER', label: '其他主体' },
];

export function clientCategoryLabel(value?: string | null): string {
  if (!value) return '工作客户';
  return CLIENT_CATEGORIES.find(item => item.value === value)?.label ?? value;
}
