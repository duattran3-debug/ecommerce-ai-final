import { Outlet } from 'react-router-dom';
import { AiChatWidget } from '@/features/ai/AiChatWidget';
import { useAuth } from '@/store/auth';
import { Navbar } from './Navbar';

export function StoreLayout() {
  const role = useAuth((s) => s.user?.role);
  return (
    <div className="d-flex flex-column min-vh-100">
      <Navbar />
      <main className="container flex-grow-1 py-4"><Outlet /></main>
      <footer className="border-top py-3 text-center small text-muted">ShopAI · Đề tài 25 · Sàn TMĐT đa nhà bán hàng tích hợp AI</footer>
      {role === 'customer' && <AiChatWidget />}
    </div>
  );
}
