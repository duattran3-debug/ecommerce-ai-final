import type { Role } from '@/types/api';

export const roleHome = (role: Role): string =>
  role === 'admin' ? '/admin' : role === 'seller' ? '/seller' : '/';
