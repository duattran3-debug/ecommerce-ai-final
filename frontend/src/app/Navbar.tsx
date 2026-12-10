import { useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { notificationsApi } from '@/api/notifications';
import { Icon } from '@/components/Icon';
import { useCart } from '@/hooks/useCart';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import { roleHome } from './roleHome';

export function UnreadBell() {
  const { data } = useQuery({ queryKey: qk.unreadCount, queryFn: notificationsApi.unreadCount });
  return (
    <Link to="/notifications" className="nav-link position-relative" aria-label="Thông báo">
      <Icon name="bell" />
      {!!data && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">{data > 99 ? '99+' : data}</span>}
    </Link>
  );
}

function CartLink() {
  const { data } = useCart();
  return (
    <NavLink to="/cart" className="nav-link position-relative" aria-label="Giỏ hàng">
      <Icon name="cart" />
      {!!data?.totalQuantity && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">{data.totalQuantity}</span>}
    </NavLink>
  );
}

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const search = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/products${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };

  return (
    <nav className="navbar navbar-expand-md bg-body-tertiary border-bottom sticky-top">
      <div className="container">
        <Link className="navbar-brand fw-bold text-primary" to="/">ShopAI</Link>
        <form className="d-flex flex-grow-1 mx-md-4 my-2 my-md-0" role="search" onSubmit={search}>
          <input className="form-control" type="search" placeholder="Tìm sản phẩm, thương hiệu…" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} aria-label="Tìm kiếm" />
          <button className="btn btn-primary ms-2" type="submit">Tìm</button>
        </form>
        <ul className="navbar-nav flex-row align-items-center gap-3 ms-auto">
          {user?.role === 'customer' && <li className="nav-item"><CartLink /></li>}
          {user && <li className="nav-item"><UnreadBell /></li>}
          {user ? (
            <li className="nav-item dropdown position-relative">
              <button className="btn btn-outline-secondary btn-sm" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
                {user.fullName}
              </button>
              {menuOpen && (
                <ul className="dropdown-menu dropdown-menu-end show" onClick={() => setMenuOpen(false)}>
                  {user.role === 'customer' && (
                    <>
                      <li><Link className="dropdown-item" to="/orders">Đơn hàng của tôi</Link></li>
                      <li><Link className="dropdown-item" to="/chats">Tin nhắn cửa hàng</Link></li>
                      <li><Link className="dropdown-item" to="/account">Hồ sơ & địa chỉ</Link></li>
                      <li><Link className="dropdown-item" to="/seller/apply">Mở cửa hàng</Link></li>
                    </>
                  )}
                  {user.role !== 'customer' && <li><Link className="dropdown-item" to={roleHome(user.role)}>Khu vực quản lý</Link></li>}
                  <li><hr className="dropdown-divider" /></li>
                  <li><button className="dropdown-item" onClick={() => void logout().then(() => navigate('/'))}>Đăng xuất</button></li>
                </ul>
              )}
            </li>
          ) : (
            <>
              <li className="nav-item"><Link className="btn btn-outline-primary btn-sm" to="/login">Đăng nhập</Link></li>
              <li className="nav-item"><Link className="btn btn-primary btn-sm" to="/register">Đăng ký</Link></li>
            </>
          )}
        </ul>
      </div>
    </nav>
  );
}
