import { Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { slugify } from '../../common/utils/slugify';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  children: CategoryNode[];
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Public: the whole (small) category table as a tree, roots and children sorted by name. */
  async tree(): Promise<CategoryNode[]> {
    const rows = await this.prisma.category.findMany({
      select: { id: true, name: true, slug: true, parentId: true },
      orderBy: { name: 'asc' },
    });
    const nodes = new Map<string, CategoryNode>(rows.map((r) => [r.id, { ...r, children: [] }]));
    const roots: CategoryNode[] = [];
    for (const node of nodes.values()) {
      const parent = node.parentId ? nodes.get(node.parentId) : undefined;
      (parent ? parent.children : roots).push(node);
    }
    return roots;
  }

  async create(adminId: string, dto: CreateCategoryDto) {
    if (dto.parentId) await this.assertValidParent(dto.parentId);
    const slug = await this.uniqueSlug(dto.name);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.category.create({ data: { name: dto.name, slug, parentId: dto.parentId ?? null } });
      await this.audit.log(
        { actorId: adminId, actorType: 'user', action: 'category.created', entity: 'category', entityId: created.id, detail: { name: dto.name, slug } },
        tx,
      );
      return created;
    });
  }

  async update(adminId: string, id: string, dto: UpdateCategoryDto) {
    const current = await this.prisma.category.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Category not found');

    if (dto.parentId) {
      if (dto.parentId === id) throw new AppException(400, 'INVALID_PARENT', 'A category cannot be its own parent');
      await this.assertValidParent(dto.parentId);
      // A category that already has children cannot become a child itself (that would be 3 levels).
      if ((await this.prisma.category.count({ where: { parentId: id } })) > 0) {
        throw new AppException(400, 'CATEGORY_DEPTH_EXCEEDED', 'This category has children, so it must stay top-level');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.category.update({ where: { id }, data: { name: dto.name, parentId: dto.parentId } });
      await this.audit.log(
        { actorId: adminId, actorType: 'user', action: 'category.updated', entity: 'category', entityId: id, detail: { fields: Object.keys(dto) } },
        tx,
      );
      return updated;
    });
  }

  async remove(adminId: string, id: string): Promise<void> {
    const current = await this.prisma.category.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Category not found');
    // Counts ALL products (also hidden / soft-deleted): products keep a hard FK to their category.
    if ((await this.prisma.product.count({ where: { categoryId: id } })) > 0) {
      throw new AppException(409, 'CATEGORY_HAS_PRODUCTS', 'Cannot delete a category that has products');
    }
    if ((await this.prisma.category.count({ where: { parentId: id } })) > 0) {
      throw new AppException(409, 'CATEGORY_HAS_CHILDREN', 'Delete or move the child categories first');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.category.delete({ where: { id } });
      await this.audit.log(
        { actorId: adminId, actorType: 'user', action: 'category.deleted', entity: 'category', entityId: id, detail: { name: current.name, slug: current.slug } },
        tx,
      );
    });
  }

  // A parent must exist and be top-level, which caps the tree at 2 levels and makes cycles impossible.
  private async assertValidParent(parentId: string): Promise<void> {
    const parent = await this.prisma.category.findUnique({ where: { id: parentId }, select: { id: true, parentId: true } });
    if (!parent) throw new NotFoundException('Parent category not found');
    if (parent.parentId) throw new AppException(400, 'CATEGORY_DEPTH_EXCEEDED', 'Only 2 category levels are allowed');
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = slugify(name) || 'category';
    let slug = base;
    for (let n = 2; await this.prisma.category.findUnique({ where: { slug }, select: { id: true } }); n++) {
      slug = `${base}-${n}`;
    }
    return slug; // a concurrent duplicate still hits the UNIQUE index -> 409 via the exception filter
  }
}
