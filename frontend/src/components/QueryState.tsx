import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/errors';

interface Props<T> {
  data: T | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  isEmpty?: (data: T) => boolean;
  emptyText?: string;
  emptyAction?: ReactNode;
  children: (data: T) => ReactNode;
}

/** Every screen has 3 states (design 11.1): loading, error with retry, empty. */
export function QueryState<T>({ data, isLoading, error, onRetry, isEmpty, emptyText = 'Chưa có dữ liệu.', emptyAction, children }: Props<T>) {
  if (isLoading) return <Spinner />;
  if (error || data === undefined) {
    return (
      <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
        <span>{errorMessage(error)}</span>
        <button className="btn btn-sm btn-outline-danger" onClick={onRetry}>Thử lại</button>
      </div>
    );
  }
  if (isEmpty?.(data)) {
    return (
      <div className="text-center text-muted py-5">
        <p className="mb-3">{emptyText}</p>
        {emptyAction}
      </div>
    );
  }
  return <>{children(data)}</>;
}

export function Spinner({ small = false }: { small?: boolean }) {
  return (
    <div className={`text-center ${small ? 'py-2' : 'py-5'}`} role="status">
      <div className={`spinner-border text-primary ${small ? 'spinner-border-sm' : ''}`} />
      <span className="visually-hidden">Đang tải…</span>
    </div>
  );
}
