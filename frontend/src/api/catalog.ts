import { cleanParams, http } from '@/lib/http';
import type { CategoryNode, Paginated, ProductDetail, ProductFilters, ProductListItem } from '@/types/api';

export const catalogApi = {
  search: (filters: ProductFilters) =>
    http.get<Paginated<ProductListItem>>('/products', { params: cleanParams(filters) }).then((r) => r.data),
  detail: (id: string) => http.get<ProductDetail>(`/products/${id}`).then((r) => r.data),
  categories: () => http.get<CategoryNode[]>('/categories').then((r) => r.data),
};
