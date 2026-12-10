import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovement, StockMovementType } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../common/services/audit.service';
import {
  AdjustInventoryDto,
  RestockInventoryDto,
} from './dto/inventory-mutation.dto';

export interface StockLevelView {
  productId: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderAt: number;
  updatedAt: Date;
}

interface LockedInventoryRow {
  id: string;
  on_hand: number;
  reserved: number;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getStock(productId: string): Promise<StockLevelView> {
    const inv = await this.prisma.inventory.findUnique({
      where: { productId },
    });
    if (!inv) {
      throw new NotFoundException('Inventory record not found for product');
    }
    return {
      productId: inv.productId,
      onHand: inv.onHand,
      reserved: inv.reserved,
      available: inv.onHand - inv.reserved,
      reorderAt: inv.reorderAt,
      updatedAt: inv.updatedAt,
    };
  }

  async listMovements(productId: string): Promise<StockMovement[]> {
    const inv = await this.prisma.inventory.findUnique({
      where: { productId },
    });
    if (!inv) {
      throw new NotFoundException('Inventory record not found for product');
    }
    return this.prisma.stockMovement.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private async lockRowTx(
    tx: Prisma.TransactionClient,
    productId: string,
  ): Promise<LockedInventoryRow> {
    const rows = await tx.$queryRaw<LockedInventoryRow[]>`
      SELECT id, on_hand, reserved
      FROM inventory
      WHERE product_id = ${productId}::uuid
      FOR UPDATE
    `;
    if (rows.length === 0) {
      throw new NotFoundException(
        `Inventory record not found for product ${productId}`,
      );
    }
    return rows[0];
  }

  async restock(
    productId: string,
    dto: RestockInventoryDto,
    actorUserId: string,
    requestId?: string,
  ): Promise<StockLevelView> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockRowTx(tx, productId);

      const inv = await tx.inventory.update({
        where: { productId },
        data: { onHand: { increment: dto.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          productId,
          actorUserId,
          type: StockMovementType.RESTOCK,
          deltaOnHand: dto.quantity,
          deltaReserved: 0,
          reason: dto.reason,
        },
      });

      await this.auditService.log(
        {
          actorUserId,
          action: 'INVENTORY_RESTOCKED',
          entityType: 'Inventory',
          entityId: inv.id,
          metadata: { productId, quantity: dto.quantity, reason: dto.reason },
          requestId,
        },
        tx,
      );

      return inv;
    });

    return {
      productId: updated.productId,
      onHand: updated.onHand,
      reserved: updated.reserved,
      available: updated.onHand - updated.reserved,
      reorderAt: updated.reorderAt,
      updatedAt: updated.updatedAt,
    };
  }

  async adjust(
    productId: string,
    dto: AdjustInventoryDto,
    actorUserId: string,
    requestId?: string,
  ): Promise<StockLevelView> {
    if (dto.deltaOnHand === 0) {
      throw new BadRequestException('deltaOnHand must be non-zero');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockRowTx(tx, productId);
      const nextOnHand = locked.on_hand + dto.deltaOnHand;

      if (nextOnHand < 0) {
        throw new BadRequestException(
          'Adjustment would result in negative onHand',
        );
      }
      if (nextOnHand < locked.reserved) {
        throw new ConflictException(
          `Cannot reduce onHand (${nextOnHand}) below reserved stock (${locked.reserved})`,
        );
      }

      const inv = await tx.inventory.update({
        where: { productId },
        data: { onHand: nextOnHand },
      });

      await tx.stockMovement.create({
        data: {
          productId,
          actorUserId,
          type: StockMovementType.ADJUSTMENT,
          deltaOnHand: dto.deltaOnHand,
          deltaReserved: 0,
          reason: dto.reason,
        },
      });

      await this.auditService.log(
        {
          actorUserId,
          action: 'INVENTORY_ADJUSTED',
          entityType: 'Inventory',
          entityId: inv.id,
          metadata: {
            productId,
            deltaOnHand: dto.deltaOnHand,
            reason: dto.reason,
          },
          requestId,
        },
        tx,
      );

      return inv;
    });

    return {
      productId: updated.productId,
      onHand: updated.onHand,
      reserved: updated.reserved,
      available: updated.onHand - updated.reserved,
      reorderAt: updated.reorderAt,
      updatedAt: updated.updatedAt,
    };
  }

  async reserveStockTx(
    tx: Prisma.TransactionClient,
    items: Array<{ productId: string; quantity: number }>,
    orderId: string,
    actorUserId: string,
  ): Promise<void> {
    const sorted = [...items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    for (const item of sorted) {
      const locked = await this.lockRowTx(tx, item.productId);
      const available = locked.on_hand - locked.reserved;
      if (available < item.quantity) {
        throw new ConflictException(
          `Insufficient available stock for product ${item.productId} (requested ${item.quantity}, available ${available})`,
        );
      }

      await tx.inventory.update({
        where: { productId: item.productId },
        data: { reserved: { increment: item.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          actorUserId,
          type: StockMovementType.RESERVE,
          deltaOnHand: 0,
          deltaReserved: item.quantity,
          reason: 'Order checkout stock reservation',
          referenceId: orderId,
        },
      });
    }
  }

  async releaseStockTx(
    tx: Prisma.TransactionClient,
    items: Array<{ productId: string; quantity: number }>,
    orderId: string,
    actorUserId?: string,
    reason = 'Order cancelled or expired',
  ): Promise<void> {
    const sorted = [...items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    for (const item of sorted) {
      const locked = await this.lockRowTx(tx, item.productId);
      if (locked.reserved < item.quantity) {
        throw new ConflictException(
          `Reserved stock underflow for product ${item.productId}`,
        );
      }

      await tx.inventory.update({
        where: { productId: item.productId },
        data: { reserved: { decrement: item.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          actorUserId: actorUserId ?? null,
          type: StockMovementType.RELEASE,
          deltaOnHand: 0,
          deltaReserved: -item.quantity,
          reason,
          referenceId: orderId,
        },
      });
    }
  }

  async fulfillStockTx(
    tx: Prisma.TransactionClient,
    items: Array<{ productId: string; quantity: number }>,
    orderId: string,
    actorUserId?: string,
  ): Promise<void> {
    const sorted = [...items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    for (const item of sorted) {
      const locked = await this.lockRowTx(tx, item.productId);
      if (locked.reserved < item.quantity || locked.on_hand < item.quantity) {
        throw new ConflictException(
          `Insufficient reserved/onHand stock to fulfill product ${item.productId}`,
        );
      }

      await tx.inventory.update({
        where: { productId: item.productId },
        data: {
          onHand: { decrement: item.quantity },
          reserved: { decrement: item.quantity },
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          actorUserId: actorUserId ?? null,
          type: StockMovementType.FULFILL,
          deltaOnHand: -item.quantity,
          deltaReserved: -item.quantity,
          reason: 'Order fulfilled / shipped',
          referenceId: orderId,
        },
      });
    }
  }
}
