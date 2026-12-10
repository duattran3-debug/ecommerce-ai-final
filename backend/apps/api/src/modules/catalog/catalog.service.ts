import { Injectable, NotFoundException } from '@nestjs/common';
import {
  MAX_LIMIT,
  paginate,
  Paginated,
} from '../../common/dto/pagination.dto';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { buildSearchQuery, ProductSearchFilters } from './product-search.query';

export interface ProductListItem {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  price: number;
  stockQty: number;
  ratingAvg: number;
  categoryId: string;
  sellerId: string;
  shopName: string;
  province: string;
  imageUrl: string | null;
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Public product search. Reused as-is by the AI tool search_products (Day 10): it takes plain filters,
   * clamps paging itself, and only ever returns active products of active shops.
   */
  async search(
    filters: ProductSearchFilters,
    paging: { page?: number; limit?: number } = {},
  ): Promise<Paginated<ProductListItem>> {
    if (
      filters.minPrice !== undefined &&
      filters.maxPrice !== undefined &&
      filters.minPrice > filters.maxPrice
    ) {
      throw new AppException(
        400,
        'INVALID_PRICE_RANGE',
        'minPrice must not be greater than maxPrice',
      );
    }
    const page = Math.max(1, Math.floor(paging.page ?? 1));
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Math.floor(paging.limit ?? 20)),
    );

    const q = buildSearchQuery(filters, { page, limit });
    const [rows, counted] = await Promise.all([
      this.prisma.$queryRawUnsafe(q.dataSql, ...q.dataParams) as Promise<
        ProductListItem[]
      >,
      this.prisma.$queryRawUnsafe(q.countSql, ...q.countParams) as Promise<
        { count: number }[]
      >,
    ]);
    return paginate(rows, Number(counted[0]?.count ?? 0), { page, limit });
  }

  /**
   * Product cards for known ids (AI chat: cards come from the DB, never from LLM text). Keeps the order of `ids`,
   * silently drops anything not publicly visible (not active / deleted / shop not active).
   */
  async findCards(ids: string[]): Promise<ProductListItem[]> {
    if (ids.length === 0) return [];
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, status: 'active', deletedAt: null },
    });
    const shopIds = [
      ...new Set(products.map((p: { sellerId: string }) => p.sellerId)),
    ];
    const [shops, images] = await Promise.all([
      this.prisma.sellerProfile.findMany({
        where: { id: { in: shopIds }, status: 'active' },
      }),
      this.prisma.productImage.findMany({
        where: { productId: { in: ids } },
        orderBy: { sortOrder: 'asc' },
        select: { productId: true, url: true },
      }),
    ]);
    const shopById = new Map<string, { shopName: string; province: string }>(
      shops.map((s: { id: string; shopName: string; province: string }) => [
        s.id,
        s,
      ]),
    );
    const firstImage = new Map<string, string>();
    for (const img of images as { productId: string; url: string }[])
      if (!firstImage.has(img.productId))
        firstImage.set(img.productId, img.url);
    const byId = new Map<string, ProductListItem>();
    for (const p of products) {
      const shop = shopById.get(p.sellerId);
      if (!shop) continue;
      byId.set(p.id, {
        id: p.id,
        name: p.name,
        slug: p.slug,
        brand: p.brand,
        price: p.price,
        stockQty: p.stockQty,
        ratingAvg: p.ratingAvg,
        categoryId: p.categoryId,
        sellerId: p.sellerId,
        shopName: shop.shopName,
        province: shop.province,
        imageUrl: firstImage.get(p.id) ?? null,
      });
    }
    return ids
      .map((id) => byId.get(id))
      .filter((x): x is ProductListItem => !!x);
  }

  /** Public product page: only active, non-deleted products of active shops (anything else is a plain 404). */
  async findOnePublic(id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, status: 'active', deletedAt: null },
    });
    const shop = product
      ? await this.prisma.sellerProfile.findUnique({
          where: { id: product.sellerId },
        })
      : null;
    if (!product || !shop || shop.status !== 'active')
      throw new NotFoundException('Product not found');

    const [images, category] = await Promise.all([
      this.prisma.productImage.findMany({
        where: { productId: id },
        orderBy: { sortOrder: 'asc' },
        select: { url: true, sortOrder: true },
      }),
      this.prisma.category.findUnique({
        where: { id: product.categoryId },
        select: { id: true, name: true, slug: true },
      }),
    ]);
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      brand: product.brand,
      price: product.price,
      stockQty: product.stockQty,
      ratingAvg: product.ratingAvg,
      createdAt: product.createdAt,
      category,
      images,
      shop: { id: shop.id, shopName: shop.shopName, province: shop.province },
    };
  }
}
