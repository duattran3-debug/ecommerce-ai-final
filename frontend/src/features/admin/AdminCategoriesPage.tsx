import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/api/admin';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { QueryState } from '@/components/QueryState';
import { useCategories } from '@/features/catalog/useCategories';
import { errorMessage } from '@/lib/errors';
import { qk } from '@/lib/queryKeys';
import { toast } from '@/store/toast';
import type { CategoryNode } from '@/types/api';

export function AdminCategoriesPage() {
  const qc = useQueryClient();
  const q = useCategories();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<CategoryNode | null>(null);
  const done = () => { void qc.invalidateQueries({ queryKey: qk.categories }); };
  const fail = (e: unknown) => toast.error(errorMessage(e));

  const create = useMutation({ mutationFn: () => adminApi.createCategory(name.trim(), parentId || undefined), onSuccess: () => { setName(''); toast.success('Đã thêm danh mục'); done(); }, onError: fail });
  const rename = useMutation({ mutationFn: () => adminApi.updateCategory(editing!.id, { name: editing!.name.trim() }), onSuccess: () => { setEditing(null); done(); }, onError: fail });
  const remove = useMutation({ mutationFn: (id: string) => adminApi.deleteCategory(id), onSuccess: () => { toast.success('Đã xóa danh mục'); done(); }, onError: fail, onSettled: () => setDeleting(null) });

  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) create.mutate(); };

  const row = (c: CategoryNode, indent: boolean) => (
    <li key={c.id} className={`list-group-item d-flex justify-content-between align-items-center ${indent ? 'ps-5' : ''}`}>
      {editing?.id === c.id ? (
        <form className="d-flex gap-2 flex-grow-1 me-2" onSubmit={(e) => { e.preventDefault(); if (editing.name.trim()) rename.mutate(); }}>
          <input className="form-control form-control-sm" aria-label="Tên danh mục" value={editing.name} maxLength={100} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
          <button className="btn btn-sm btn-primary" disabled={rename.isPending}>Lưu</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setEditing(null)}>Hủy</button>
        </form>
      ) : <span>{c.name} <span className="small text-muted">/{c.slug}</span></span>}
      {editing?.id !== c.id && (
        <span className="d-flex gap-2">
          <button className="btn btn-sm btn-outline-secondary" onClick={() => setEditing({ id: c.id, name: c.name })}>Đổi tên</button>
          <button className="btn btn-sm btn-outline-danger" onClick={() => setDeleting(c)}>Xóa</button>
        </span>
      )}
    </li>
  );

  return (
    <>
      <h1 className="h4 mb-3">Danh mục</h1>
      <form className="d-flex gap-2 mb-3 flex-wrap" onSubmit={submit}>
        <input className="form-control w-auto" placeholder="Tên danh mục mới" aria-label="Tên danh mục mới" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        <select className="form-select w-auto" aria-label="Danh mục cha" value={parentId} onChange={(e) => setParentId(e.target.value)}>
          <option value="">— Cấp cao nhất —</option>
          {q.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn btn-primary" disabled={create.isPending || !name.trim()}>Thêm</button>
      </form>
      <QueryState data={q.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} isEmpty={(d) => d.length === 0} emptyText="Chưa có danh mục.">
        {(tree) => <ul className="list-group shadow-sm">{tree.flatMap((c) => [row(c, false), ...c.children.map((ch) => row(ch, true))])}</ul>}
      </QueryState>
      {deleting && <ConfirmDialog title="Xóa danh mục" danger confirmText="Xóa" busy={remove.isPending} message={`Xóa danh mục "${deleting.name}"? Danh mục còn sản phẩm hoặc danh mục con sẽ không xóa được.`}
        onClose={() => setDeleting(null)} onConfirm={() => remove.mutate(deleting.id)} />}
    </>
  );
}
