import { createBrowserRouter } from 'react-router-dom';
import { AccountPage } from '@/features/account/AccountPage';
import { SellerApplyPage } from '@/features/account/SellerApplyPage';
import { AdminAuditPage } from '@/features/admin/AdminAuditPage';
import { AdminCategoriesPage } from '@/features/admin/AdminCategoriesPage';
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage';
import { AdminSellersPage } from '@/features/admin/AdminSellersPage';
import { AdminUsersPage } from '@/features/admin/AdminUsersPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { CartPage } from '@/features/cart/CartPage';
import { HomePage } from '@/features/catalog/HomePage';
import { ProductDetailPage } from '@/features/catalog/ProductDetailPage';
import { ShopChatsPage } from '@/features/chats/ShopChatsPage';
import { ProductsPage } from '@/features/catalog/ProductsPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { CheckoutPage } from '@/features/orders/CheckoutPage';
import { OrderDetailPage } from '@/features/orders/OrderDetailPage';
import { OrdersPage } from '@/features/orders/OrdersPage';
import { ProductFormPage } from '@/features/seller/ProductFormPage';
import { SellerDashboardPage } from '@/features/seller/SellerDashboardPage';
import { SellerOrdersPage } from '@/features/seller/SellerOrdersPage';
import { SellerProductsPage } from '@/features/seller/SellerProductsPage';
import { ShopProfilePage } from '@/features/seller/ShopProfilePage';
import { DashboardLayout } from './DashboardLayout';
import { GuestOnly, RequireRole } from './guards';
import { Root } from './Root';
import { StoreLayout } from './StoreLayout';

const NotFound = () => <div className="text-center py-5"><h1 className="h3">404</h1><p>Không tìm thấy trang.</p><a href="/">Về trang chủ</a></div>;

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <StoreLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/:id', element: <ProductDetailPage /> },
          { element: <GuestOnly />, children: [{ path: 'login', element: <LoginPage /> }, { path: 'register', element: <RegisterPage /> }] },
          { element: <RequireRole />, children: [{ path: 'notifications', element: <NotificationsPage /> }] },
          { element: <RequireRole roles={['customer']} />, children: [{ path: 'chats', element: <ShopChatsPage /> }] },
          {
            element: <RequireRole roles={['customer']} />,
            children: [
              { path: 'cart', element: <CartPage /> },
              { path: 'checkout', element: <CheckoutPage /> },
              { path: 'orders', element: <OrdersPage /> },
              { path: 'orders/:id', element: <OrderDetailPage /> },
              { path: 'account', element: <AccountPage /> },
              { path: 'seller/apply', element: <SellerApplyPage /> },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
      {
        element: <RequireRole roles={['seller']} />,
        children: [{
          path: 'seller',
          element: <DashboardLayout role="seller" />,
          children: [
            { index: true, element: <SellerDashboardPage /> },
            { path: 'products', element: <SellerProductsPage /> },
            { path: 'products/new', element: <ProductFormPage /> },
            { path: 'products/:id', element: <ProductFormPage /> },
            { path: 'orders', element: <SellerOrdersPage /> },
            { path: 'chats', element: <ShopChatsPage /> },
            { path: 'profile', element: <ShopProfilePage /> },
          ],
        }],
      },
      {
        element: <RequireRole roles={['admin']} />,
        children: [{
          path: 'admin',
          element: <DashboardLayout role="admin" />,
          children: [
            { index: true, element: <AdminDashboardPage /> },
            { path: 'sellers', element: <AdminSellersPage /> },
            { path: 'users', element: <AdminUsersPage /> },
            { path: 'categories', element: <AdminCategoriesPage /> },
            { path: 'audit', element: <AdminAuditPage /> },
          ],
        }],
      },
    ],
  },
]);
