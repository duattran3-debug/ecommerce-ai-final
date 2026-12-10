import { Link } from 'react-router-dom';
import { formatVnd } from '@/lib/format';
import type { ProductListItem } from '@/types/api';
import { Rating } from './Rating';

const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#e9ecef"/><text x="50%" y="50%" fill="#adb5bd" font-size="20" text-anchor="middle" dy=".3em">Không có ảnh</text></svg>',
);
export const productImage = (url: string | null): string => url ?? PLACEHOLDER;

interface Props { product: ProductListItem; compact?: boolean; action?: React.ReactNode }

export function ProductCard({ product: p, compact = false, action }: Props) {
  return (
    <div className="card h-100 shadow-sm product-card">
      <Link to={`/products/${p.id}`} className="ratio ratio-1x1">
        <img src={productImage(p.imageUrl)} alt={p.name} loading="lazy" className="card-img-top object-fit-cover" />
      </Link>
      <div className="card-body d-flex flex-column gap-1 p-2">
        <Link to={`/products/${p.id}`} className={`text-decoration-none text-body fw-medium ${compact ? 'small' : ''} line-clamp-2`}>{p.name}</Link>
        <div className="text-danger fw-bold">{formatVnd(p.price)}</div>
        <Rating value={p.ratingAvg} />
        <div className="small text-muted">{p.shopName} · {p.province}</div>
        {p.stockQty === 0 && <span className="badge text-bg-secondary align-self-start">Hết hàng</span>}
        {action && <div className="mt-auto pt-1">{action}</div>}
      </div>
    </div>
  );
}
