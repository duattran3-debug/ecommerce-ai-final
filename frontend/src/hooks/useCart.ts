import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cartApi } from '@/api/cart';
import { errorMessage } from '@/lib/errors';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import type { CartView } from '@/types/api';

/** Cart is customer-only on the backend; other roles never fire the request. */
export function useCart() {
  const isCustomer = useAuth((s) => s.user?.role === 'customer');
  return useQuery({ queryKey: qk.cart, queryFn: cartApi.get, enabled: isCustomer });
}

export function useCartMutations() {
  const qc = useQueryClient();
  const onSuccess = (cart: CartView) => qc.setQueryData(qk.cart, cart); // server returns the fresh CartView
  const onError = (e: unknown) => toast.error(errorMessage(e));

  return {
    add: useMutation({
      mutationFn: (v: { productId: string; quantity: number }) => cartApi.add(v.productId, v.quantity),
      onSuccess: (cart) => { onSuccess(cart); toast.success('Đã thêm vào giỏ hàng'); },
      onError,
    }),
    update: useMutation({
      mutationFn: (v: { itemId: string; quantity: number }) => cartApi.update(v.itemId, v.quantity),
      onSuccess, onError,
    }),
    remove: useMutation({ mutationFn: cartApi.remove, onSuccess, onError }),
    clear: useMutation({ mutationFn: cartApi.clear, onSuccess, onError }),
  };
}
