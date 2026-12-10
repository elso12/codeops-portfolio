import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CustomersService } from '../customers/customers.service';
import { AddCartItemDto, UpdateCartItemDto } from './dto/cart-item.dto';

export interface CartItemView {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPriceMinor: number;
  currentPriceMinor: number;
  priceChanged: boolean;
  lineTotalMinor: number;
  availableStock: number;
}

export interface CartView {
  cartId: string;
  items: CartItemView[];
  subtotalMinor: number;
  hasPriceChanges: boolean;
}

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customersService: CustomersService,
  ) {}

  private async getOrCreateCartId(userId: string): Promise<string> {
    const customer = await this.customersService.getCustomerByUserId(userId);
    const existing = await this.prisma.cart.findUnique({
      where: { customerId: customer.id },
    });
    if (existing) {
      return existing.id;
    }
    const created = await this.prisma.cart.create({
      data: { customerId: customer.id },
    });
    return created.id;
  }

  async getCart(userId: string): Promise<CartView> {
    const cartId = await this.getOrCreateCartId(userId);
    const items = await this.prisma.cartItem.findMany({
      where: { cartId },
      include: {
        product: {
          include: {
            inventory: { select: { onHand: true, reserved: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    let subtotalMinor = 0;
    let hasPriceChanges = false;

    const mapped: CartItemView[] = items.map((item) => {
      const priceChanged = item.unitPriceMinor !== item.product.priceMinor;
      if (priceChanged) {
        hasPriceChanges = true;
      }
      const lineTotalMinor = item.unitPriceMinor * item.quantity;
      subtotalMinor += lineTotalMinor;
      const onHand = item.product.inventory?.onHand ?? 0;
      const reserved = item.product.inventory?.reserved ?? 0;

      return {
        id: item.id,
        productId: item.productId,
        productName: item.product.name,
        sku: item.product.sku,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        currentPriceMinor: item.product.priceMinor,
        priceChanged,
        lineTotalMinor,
        availableStock: Math.max(0, onHand - reserved),
      };
    });

    return {
      cartId,
      items: mapped,
      subtotalMinor,
      hasPriceChanges,
    };
  }

  async addItem(userId: string, dto: AddCartItemDto): Promise<CartView> {
    const cartId = await this.getOrCreateCartId(userId);
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      include: { inventory: true },
    });

    if (!product || !product.isActive) {
      throw new NotFoundException('Product not found');
    }

    const available =
      (product.inventory?.onHand ?? 0) - (product.inventory?.reserved ?? 0);

    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_productId: { cartId, productId: dto.productId } },
    });

    const nextQty = (existing?.quantity ?? 0) + dto.quantity;
    if (available < nextQty) {
      throw new ConflictException(
        `Insufficient stock for ${product.name} (available ${available})`,
      );
    }

    if (existing) {
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: {
          quantity: nextQty,
          unitPriceMinor: product.priceMinor,
        },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId,
          productId: dto.productId,
          quantity: dto.quantity,
          unitPriceMinor: product.priceMinor,
        },
      });
    }

    return this.getCart(userId);
  }

  async updateItemQuantity(
    userId: string,
    productId: string,
    dto: UpdateCartItemDto,
  ): Promise<CartView> {
    const cartId = await this.getOrCreateCartId(userId);
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_productId: { cartId, productId } },
      include: { product: { include: { inventory: true } } },
    });

    if (!existing) {
      throw new NotFoundException('Cart item not found');
    }

    if (dto.quantity === 0) {
      await this.prisma.cartItem.delete({ where: { id: existing.id } });
      return this.getCart(userId);
    }

    const available =
      (existing.product.inventory?.onHand ?? 0) -
      (existing.product.inventory?.reserved ?? 0);
    if (available < dto.quantity) {
      throw new ConflictException(
        `Insufficient stock (available ${available})`,
      );
    }

    await this.prisma.cartItem.update({
      where: { id: existing.id },
      data: {
        quantity: dto.quantity,
        unitPriceMinor: existing.product.priceMinor,
      },
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, productId: string): Promise<CartView> {
    const cartId = await this.getOrCreateCartId(userId);
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_productId: { cartId, productId } },
    });
    if (!existing) {
      throw new NotFoundException('Cart item not found');
    }
    await this.prisma.cartItem.delete({ where: { id: existing.id } });
    return this.getCart(userId);
  }

  async clearCart(userId: string): Promise<{ cleared: boolean }> {
    const cartId = await this.getOrCreateCartId(userId);
    const result = await this.prisma.cartItem.deleteMany({ where: { cartId } });
    if (result.count < 0) {
      throw new BadRequestException('Failed to clear cart');
    }
    return { cleared: true };
  }
}
