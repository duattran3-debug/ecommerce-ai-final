import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/store/auth';
import { UnreadBell } from './Navbar';
import type { Role } from '@/types/api';

const MENU: Record<'seller' | 'admin', { to: string; label: string; end?: boolean }[]> = {
  seller: [
    { to: '/seller', label: 'Tổng quan', end: true },
    { to: '/seller/products', label: 'Sản phẩm & tồn kho' },
    { to: '/seller/orders', label: 'Đơn hàng' },
    { to: '/seller/chats', label: 'Tin nhắn khách hàng' },
    { to: '/seller/profile', label: 'Hồ sơ cửa hàng' },
  ],
  admin: [
    { to: '/admin', label: 'Tổng quan', end: true },
    { to: '/admin/sellers', label: 'Duyệt cửa hàng' },
    { to: '/admin/users', label: 'Người dùng' },
    { to: '/admin/categories', label: 'Danh mục' },
    { to: '/admin/audit', label: 'Nhật ký hoạt động' },
  ],
};

export function DashboardLayout({ role }: { role: Extract<Role, 'seller' | 'admin'> }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="d-flex min-vh-100">
      <aside className="dash-sidebar bg-dark text-white p-3 d-flex flex-column">
        <Link to="/" className="text-white text-decoration-none fw-bold fs-5 mb-1">ShopAI</Link>
        <div className="small text-secondary mb-3">{role === 'admin' ? 'Quản trị sàn' : 'Kênh người bán'}</div>
        <nav className="nav nav-pills flex-column gap-1">
          {MENU[role].map((m) => (
            <NavLink key={m.to} to={m.to} end={m.end} className="nav-link text-white-50">{m.label}</NavLink>
          ))}
        </nav>
        <div className="mt-auto small">
          <div className="text-truncate text-secondary">{user?.email}</div>
          <button className="btn btn-sm btn-outline-light mt-2 w-100" onClick={() => void logout().then(() => navigate('/login'))}>Đăng xuất</button>
        </div>
      </aside>
      <div className="flex-grow-1 bg-body-tertiary">
        <header className="bg-body border-bottom px-4 py-2 d-flex justify-content-end"><ul className="navbar-nav"><li><UnreadBell /></li></ul></header>
        <main className="p-4"><Outlet /></main>
      </div>
    </div>
  );
}
