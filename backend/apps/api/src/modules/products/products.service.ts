import { Injectable, NotFoundException } from '@nestjs/common';
import { paginate } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/errors/app.exception';
import type { SellerContext } from '../../common/types/seller.types';
import { slugify } from '../../common/utils/slugify';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductDto, ListMyProductsQuery, ProductImageDto, UpdateProductDto } from './dto/product.dto';

// BR-01: EVERY query here is scoped by sellerId (the shop from the token, never from the request).
// A product of another shop is indistinguishable from a missing one (404).
@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(shop: SellerContext, q: ListMyProductsQuery) {
    const where = {
      sellerId: shop.id,
      deletedAt: null,
      status: q.status,
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit }),
      this.prisma.product.count({ where }),
    ]);
    const images = rows.length
      ? await this.prisma.productImage.findMany({
          where: { productId: { in: rows.map((r) => r.id) } },
          orderBy: { sortOrder: 'asc' },
          select: { productId: true, url: true, sortOrder: true },
        })
      : [];
    const data = rows.map((r) => ({ ...r, images: images.filter((i) => i.productId === r.id).map(({ url, sortOrder }) => ({ url, sortOrder })) }));
    return paginate(data, total, q);
  }

  async findOne(shop: SellerContext, id: string) {
    const product = await this.prisma.product.findFirst({ where: { id, sellerId: shop.id, deletedAt: null } });
    if (!product) throw new NotFoundException('Product not found');
    const images = await this.prisma.productImage.findMany({
      where: { productId: id },
      orderBy: { sortOrder: 'asc' },
      select: { url: true, sortOrder: true },
    });
    return { ...product, images };
  }

  async create(shop: SellerContext, dto: CreateProductDto) {
    await this.assertCategory(dto.categoryId);
    const slug = await this.uniqueSlug(shop.id, dto.name);
    const id = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sellerId: shop.id,
          categoryId: dto.categoryId,
          name: dto.name,
          slug,
          description: dto.description ?? null,
          brand: dto.brand ?? null,
          price: dto.price,
          stockQty: dto.stockQty,
          status: dto.status ?? 'active',
        },
      });
      if (dto.images?.length) await tx.productImage.createMany({ data: this.imageRows(product.id, dto.images) });
      return product.id;
    });
    return this.findOne(shop, id);
  }

  async update(shop: SellerContext, id: string, dto: UpdateProductDto) {
    if (dto.categoryId) await this.assertCategory(dto.categoryId);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findFirst({ where: { id, sellerId: shop.id, deletedAt: null }, select: { id: true } });
      if (!current) throw new NotFoundException('Product not found');
      // slug is kept on rename (stable URLs). Price changes never touch old orders: they hold snapshots (BR-04).
      await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          brand: dto.brand,
          price: dto.price,
          stockQty: dto.stockQty,
          categoryId: dto.categoryId,
          status: dto.status,
        },
      });
      if (dto.images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        if (dto.images.length) await tx.productImage.createMany({ data: this.imageRows(id, dto.images) });
      }
    });
    return this.findOne(shop, id);
  }

  /** DELETE = hide. A product that was ever ordered is also soft-deleted (deletedAt) so order history stays intact. */
  async remove(shop: SellerContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findFirst({ where: { id, sellerId: shop.id, deletedAt: null }, select: { id: true } });
      if (!current) throw new NotFoundException('Product not found');
      const everOrdered = (await tx.orderItem.count({ where: { productId: id } })) > 0;
      await tx.product.update({ where: { id }, data: { status: 'hidden', ...(everOrdered ? { deletedAt: new Date() } : {}) } });
    });
  }

  private imageRows(productId: string, images: ProductImageDto[]) {
    return images.map((img, i) => ({ productId, url: img.url, sortOrder: img.sortOrder ?? i }));
  }

  private async assertCategory(categoryId: string): Promise<void> {
    const found = await this.prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!found) throw new AppException(400, 'CATEGORY_NOT_FOUND', 'Category does not exist');
  }

  private async uniqueSlug(sellerId: string, name: string): Promise<string> {
    const base = slugify(name) || 'product';
    let slug = base;
    for (let n = 2; await this.prisma.product.findFirst({ where: { sellerId, slug }, select: { id: true } }); n++) {
      slug = `${base}-${n}`;
    }
    return slug; // a concurrent duplicate still hits UNIQUE(seller_id, slug) -> 409 via the exception filter
  }
}
