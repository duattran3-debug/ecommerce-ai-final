import { http } from '@/lib/http';
import type { Address, AddressInput, ShopProfile, User } from '@/types/api';

export const accountApi = {
  updateMe: (input: { fullName?: string; phone?: string | null }) =>
    http.patch<User>('/users/me', input).then((r) => r.data),
  addresses: () => http.get<Address[]>('/addresses').then((r) => r.data),
  createAddress: (input: AddressInput) => http.post<Address>('/addresses', input).then((r) => r.data),
  updateAddress: (id: string, input: Partial<AddressInput>) =>
    http.patch<Address>(`/addresses/${id}`, input).then((r) => r.data),
  deleteAddress: (id: string) => http.delete(`/addresses/${id}`).then(() => undefined),
  registerShop: (input: { shopName: string; province: string; description?: string }) =>
    http.post<ShopProfile>('/seller/register', input).then((r) => r.data),
};
