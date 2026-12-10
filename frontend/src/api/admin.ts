import { cleanParams, http } from '@/lib/http';
import type {
  AdminDashboard, AdminSeller, AuditLog, CategoryNode, DashboardRange, Paginated, Role, SellerStatus, User,
} from '@/types/api';

export interface AuditQuery { page: number; limit?: number; actorType?: 'user' | 'ai'; entity?: string; from?: string; to?: string }

export const adminApi = {
  dashboard: (range: DashboardRange) =>
    http.get<AdminDashboard>('/admin/dashboard', { params: { range } }).then((r) => r.data),
  sellers: (q: { page: number; limit?: number; status?: SellerStatus }) =>
    http.get<Paginated<AdminSeller>>('/admin/sellers', { params: cleanParams(q) }).then((r) => r.data),
  setSellerStatus: (id: string, status: SellerStatus) =>
    http.patch(`/admin/sellers/${id}/status`, { status }).then((r) => r.data),
  users: (q: { page: number; limit?: number; role?: Role; status?: 'active' | 'locked'; q?: string }) =>
    http.get<Paginated<User>>('/admin/users', { params: cleanParams(q) }).then((r) => r.data),
  setUserStatus: (id: string, status: 'active' | 'locked') =>
    http.patch(`/admin/users/${id}/status`, { status }).then((r) => r.data),
  createCategory: (name: string, parentId?: string) =>
    http.post<CategoryNode>('/admin/categories', { name, parentId }).then((r) => r.data),
  updateCategory: (id: string, input: { name?: string; parentId?: string | null }) =>
    http.patch<CategoryNode>(`/admin/categories/${id}`, input).then((r) => r.data),
  deleteCategory: (id: string) => http.delete(`/admin/categories/${id}`).then(() => undefined),
  auditLogs: (q: AuditQuery) =>
    http.get<Paginated<AuditLog>>('/admin/audit-logs', { params: cleanParams(q) }).then((r) => r.data),
};
