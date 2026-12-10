import type { AiAction, ProductListItem } from '@/types/api';

export interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  productCards?: ProductListItem[];
  actions?: AiAction[];
  failed?: boolean;
}

const ACTION_TEXT: Record<AiAction['type'], string> = {
  added: 'AI đã thêm vào giỏ',
  updated: 'AI đã cập nhật số lượng',
  removed: 'AI đã xóa khỏi giỏ',
};
export const describeAction = (a: AiAction): string =>
  `${ACTION_TEXT[a.type]}: ${a.name}${a.quantity !== undefined ? ` (× ${a.quantity})` : ''}`;
