import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sellerApi } from '@/api/seller';
import { QueryState } from '@/components/QueryState';
import { Field } from '@/features/auth/AuthForm';
import { flattenCategories, useCategories } from '@/features/catalog/useCategories';
import { errorMessage } from '@/lib/errors';
import { qk } from '@/lib/queryKeys';
import { hasErrors, validateProduct } from '@/lib/validation';
import { toast } from '@/store/toast';
import type { ProductInput, ProductStatus, SellerProduct } from '@/types/api';

interface FormState { name: string; description: string; brand: string; price: string; stockQty: string; categoryId: string; status: ProductStatus; images: string }
const EMPTY: FormState = { name: '', description: '', brand: '', price: '', stockQty: '', categoryId: '', status: 'active', images: '' };

const toForm = (p: SellerProduct): FormState => ({
  name: p.name, description: p.description ?? '', brand: p.brand ?? '', price: String(p.price), stockQty: String(p.stockQty),
  categoryId: p.categoryId, status: p.status, images: (p.images ?? []).slice().sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.url).join('\n'),
});
const splitUrls = (s: string): string[] => s.split('\n').map((u) => u.trim()).filter(Boolean);

function ProductForm({ initial, productId }: { initial: FormState; productId?: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const categories = useCategories();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<ReturnType<typeof validateProduct>>({});
  const set = <K extends keyof FormState>(k: K) => (v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: (input: ProductInput) => (productId ? sellerApi.updateProduct(productId, input) : sellerApi.createProduct(input)),
    onSuccess: () => { toast.success('Đã lưu sản phẩm'); void qc.invalidateQueries({ queryKey: qk.sellerProducts }); navigate('/seller/products'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const urls = splitUrls(form.images);
    const found = validateProduct({ ...form, images: urls });
    setErrors(found);
    if (hasErrors(found)) return;
    save.mutate({
      name: form.name.trim(), description: form.description.trim() || null, brand: form.brand.trim() || null,
      price: Number(form.price), stockQty: Number(form.stockQty), categoryId: form.categoryId, status: form.status,
      images: urls.map((url, sortOrder) => ({ url, sortOrder })),
    });
  };

  return (
    <form className="card card-body shadow-sm" style={{ maxWidth: 760 }} onSubmit={submit} noValidate>
      <Field id="p-name" label="Tên sản phẩm" value={form.name} error={errors.name} onChange={set('name')} maxLength={200} />
      <div className="row">
        <div className="col-md-6"><Field id="p-price" label="Giá (VND, số nguyên)" type="number" value={form.price} error={errors.price} onChange={set('price')} /></div>
        <div className="col-md-6"><Field id="p-stock" label="Tồn kho" type="number" value={form.stockQty} error={errors.stockQty} onChange={set('stockQty')} /></div>
      </div>
      <div className="row">
        <div className="col-md-6"><Field id="p-brand" label="Thương hiệu" value={form.brand} onChange={set('brand')} maxLength={100} /></div>
        <div className="col-md-6 mb-3">
          <label htmlFor="p-cat" className="form-label">Danh mục</label>
          <select id="p-cat" className={`form-select ${errors.categoryId ? 'is-invalid' : ''}`} value={form.categoryId} onChange={(e) => set('categoryId')(e.target.value)}>
            <option value="">— Chọn danh mục —</option>
            {flattenCategories(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {errors.categoryId && <div className="invalid-feedback">{errors.categoryId}</div>}
        </div>
      </div>
      <div className="mb-3"><label htmlFor="p-desc" className="form-label">Mô tả (văn bản thuần, thẻ HTML sẽ bị loại bỏ)</label>
        <textarea id="p-desc" className="form-control" rows={4} maxLength={5000} value={form.description} onChange={(e) => set('description')(e.target.value)} /></div>
      <div className="mb-3"><label htmlFor="p-img" className="form-label">Ảnh (mỗi dòng một URL, tối đa 10; ảnh đầu tiên là ảnh đại diện)</label>
        <textarea id="p-img" className={`form-control ${errors.images ? 'is-invalid' : ''}`} rows={3} value={form.images} onChange={(e) => set('images')(e.target.value)} />
        {errors.images && <div className="invalid-feedback">{errors.images}</div>}</div>
      <div className="mb-3"><label htmlFor="p-status" className="form-label">Trạng thái</label>
        <select id="p-status" className="form-select w-auto" value={form.status} onChange={(e) => set('status')(e.target.value as ProductStatus)}>
          <option value="active">Đang bán</option><option value="draft">Nháp</option><option value="hidden">Ẩn</option>
        </select></div>
      <div className="d-flex gap-2">
        <button className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Đang lưu…' : 'Lưu'}</button>
        <Link className="btn btn-outline-secondary" to="/seller/products">Hủy</Link>
      </div>
    </form>
  );
}

export function ProductFormPage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['seller', 'product', id], queryFn: () => sellerApi.product(id!), enabled: !!id });

  return (
    <>
      <h1 className="h4 mb-3">{id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}</h1>
      {id ? (
        <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
          {(p) => <ProductForm initial={toForm(p)} productId={id} />}
        </QueryState>
      ) : <ProductForm initial={EMPTY} />}
    </>
  );
}
