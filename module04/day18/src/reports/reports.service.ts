import { Injectable } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

export interface LowStockItem {
  productId: string;
  sku: string;
  name: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderAt: number;
}

export interface OrderStatusSummary {
  status: OrderStatus;
  count: number;
  totalMinor: number;
}

export interface DailyRevenueRow {
  day: string;
  paymentCount: number;
  revenueMinor: number;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getLowStock(): Promise<LowStockItem[]> {
    const rows = await this.prisma.inventory.findMany({
      include: {
        product: {
          select: { id: true, sku: true, name: true, isActive: true },
        },
      },
      orderBy: { onHand: 'asc' },
    });

    return rows
      .filter((r) => r.product.isActive && r.onHand - r.reserved <= r.reorderAt)
      .map((r) => ({
        productId: r.product.id,
        sku: r.product.sku,
        name: r.product.name,
        onHand: r.onHand,
        reserved: r.reserved,
        available: r.onHand - r.reserved,
        reorderAt: r.reorderAt,
      }));
  }

  async getOrdersByStatus(): Promise<OrderStatusSummary[]> {
    const grouped = await this.prisma.order.groupBy({
      by: ['status'],
      _count: { id: true },
      _sum: { totalMinor: true },
    });

    return grouped.map((g) => ({
      status: g.status,
      count: g._count.id,
      totalMinor: g._sum.totalMinor ?? 0,
    }));
  }

  async getDailyRevenue(days = 30): Promise<DailyRevenueRow[]> {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

    // Revenue is strictly computed from COMPLETED non-refund payments
    const rows = await this.prisma.$queryRaw<
      Array<{ day: Date; payment_count: bigint; revenue_minor: bigint }>
    >`
      SELECT
        DATE_TRUNC('day', created_at) AS day,
        COUNT(*)::bigint AS payment_count,
        COALESCE(SUM(amount_minor), 0)::bigint AS revenue_minor
      FROM payments
      WHERE status = 'COMPLETED'
        AND is_refund = false
        AND created_at >= ${since}
      GROUP BY DATE_TRUNC('day', created_at)
      ORDER BY day DESC
    `;

    return rows.map((r) => ({
      day: r.day.toISOString().slice(0, 10),
      paymentCount: Number(r.payment_count),
      revenueMinor: Number(r.revenue_minor),
    }));
  }
}
