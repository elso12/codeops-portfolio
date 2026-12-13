import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Category, Prisma, Product, ProductImage } from '@prisma/client';
import { AiGenerationResult, AiService } from '../ai/ai.service';
import {
  PRODUCT_UPDATED_EVENT,
  type ProductUpdatedEvent,
} from '../common/events/domain-events';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../common/services/audit.service';
import { UploadsService } from '../uploads/uploads.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { ListProductsQueryDto } from './dto/list-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';

export interface ProductWithStock {
  id: string;
  categoryId: string;
  sku: string;
  name: string;
  slug: string;
  description: string;
  aiSummary: string | null;
  priceMinor: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  category: { id: string; name: string; slug: string };
  images: ProductImage[];
  stock: {
    onHand: number;
    reserved: number;
    available: number;
  };
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploadsService: UploadsService,
    private readonly aiService: AiService,
    private readonly auditService: AuditService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private mapProduct(
    product: Product & {
      category: { id: string; name: string; slug: string };
      images: ProductImage[];
      inventory: { onHand: number; reserved: number } | null;
    },
  ): ProductWithStock {
    const onHand = product.inventory?.onHand ?? 0;
    const reserved = product.inventory?.reserved ?? 0;
    return {
      id: product.id,
      categoryId: product.categoryId,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      description: product.description,
      aiSummary: product.aiSummary,
      priceMinor: product.priceMinor,
      isActive: product.isActive,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      category: product.category,
      images: product.images,
      stock: {
        onHand,
        reserved,
        available: Math.max(0, onHand - reserved),
      },
    };
  }

  async listCategories(): Promise<(Category & { children: Category[] })[]> {
    return this.prisma.category.findMany({
      where: { parentId: null },
      include: { children: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(dto: CreateCategoryDto): Promise<Category> {
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) {
        throw new NotFoundException('Parent category not found');
      }
    }

    try {
      return await this.prisma.category.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          parentId: dto.parentId ?? null,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException('Category slug already exists');
      }
      throw err;
    }
  }

  async listProducts(query: ListProductsQueryDto): Promise<{
    data: ProductWithStock[];
    meta: { page: number; limit: number; total: number };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { sku: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          images: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
          inventory: { select: { onHand: true, reserved: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: items.map((p) => this.mapProduct(p)),
      meta: { page, limit, total },
    };
  }

  async getProductById(id: string): Promise<ProductWithStock> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        inventory: { select: { onHand: true, reserved: true } },
      },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return this.mapProduct(product);
  }

  async createProduct(
    dto: CreateProductDto,
    actorUserId: string,
    requestId?: string,
  ): Promise<ProductWithStock> {
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            categoryId: dto.categoryId,
            sku: dto.sku,
            name: dto.name,
            slug: dto.slug,
            description: dto.description,
            priceMinor: dto.priceMinor,
            isActive: dto.isActive ?? true,
            inventory: {
              create: { onHand: 0, reserved: 0, reorderAt: 5 },
            },
          },
          include: {
            category: { select: { id: true, name: true, slug: true } },
            images: true,
            inventory: { select: { onHand: true, reserved: true } },
          },
        });

        await this.auditService.log(
          {
            actorUserId,
            action: 'PRODUCT_CREATED',
            entityType: 'Product',
            entityId: product.id,
            metadata: { sku: product.sku, priceMinor: product.priceMinor },
            requestId,
          },
          tx,
        );

        return product;
      });

      return this.mapProduct(created);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException('Product SKU or slug already exists');
      }
      throw err;
    }
  }

  async updateProduct(
    id: string,
    dto: UpdateProductDto,
    actorUserId: string,
    requestId?: string,
  ): Promise<ProductWithStock> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.sku !== undefined ? { sku: dto.sku } : {}),
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.priceMinor !== undefined ? { priceMinor: dto.priceMinor } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: true,
        inventory: { select: { onHand: true, reserved: true } },
      },
    });

    await this.auditService.log({
      actorUserId,
      action: 'PRODUCT_UPDATED',
      entityType: 'Product',
      entityId: id,
      requestId,
    });

    const event: ProductUpdatedEvent = {
      productId: updated.id,
      sku: updated.sku,
      priceMinor: updated.priceMinor,
      isActive: updated.isActive,
    };
    this.eventEmitter.emit(PRODUCT_UPDATED_EVENT, event);

    return this.mapProduct(updated);
  }

  async deactivateProduct(
    id: string,
    actorUserId: string,
    requestId?: string,
  ): Promise<{ deactivated: boolean }> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    await this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });

    await this.auditService.log({
      actorUserId,
      action: 'PRODUCT_DEACTIVATED',
      entityType: 'Product',
      entityId: id,
      requestId,
    });

    return { deactivated: true };
  }

  async uploadImage(
    productId: string,
    file: Express.Multer.File,
    isPrimary: boolean,
  ): Promise<ProductImage> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.uploadsService.uploadProductImage({
      productId,
      file,
      isPrimary,
    });
  }

  async generateAiDescription(
    productId: string,
    actorUserId: string,
    requestId?: string,
  ): Promise<AiGenerationResult & { productId: string }> {
    const product = await this.getProductById(productId);
    const result = await this.aiService.generateDescription({
      name: product.name,
      sku: product.sku,
      categoryName: product.category.name,
      priceMinor: product.priceMinor,
      existingDescription: product.description,
    });

    await this.prisma.product.update({
      where: { id: productId },
      data: { description: result.text },
    });

    await this.auditService.log({
      actorUserId,
      action: 'PRODUCT_AI_DESCRIPTION_GENERATED',
      entityType: 'Product',
      entityId: productId,
      metadata: { source: result.source },
      requestId,
    });

    return { productId, ...result };
  }

  async getAiSummary(
    productId: string,
  ): Promise<AiGenerationResult & { productId: string }> {
    const product = await this.getProductById(productId);
    if (product.aiSummary) {
      return {
        productId,
        text: product.aiSummary,
        source: 'llm',
      };
    }

    const result = await this.aiService.generateSummary({
      name: product.name,
      sku: product.sku,
      categoryName: product.category.name,
      priceMinor: product.priceMinor,
      existingDescription: product.description,
    });

    if (result.source === 'llm') {
      await this.prisma.product.update({
        where: { id: productId },
        data: { aiSummary: result.text },
      });
    }

    return { productId, ...result };
  }
}
