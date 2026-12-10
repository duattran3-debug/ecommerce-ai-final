import { Icon } from './Icon';

export function Rating({ value }: { value: number }) {
  if (value <= 0) return <span className="small text-muted">Chưa có đánh giá</span>;
  return (
    <span className="small text-warning d-inline-flex align-items-center gap-1" title={`${value.toFixed(1)} / 5`}>
      <Icon name="star" size={13} />
      <span className="text-body">{value.toFixed(1)}</span>
    </span>
  );
}
