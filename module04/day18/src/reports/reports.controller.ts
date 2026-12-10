import { Controller, Get, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import {
  type DailyRevenueRow,
  type LowStockItem,
  type OrderStatusSummary,
  ReportsService,
} from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('low-stock')
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({
    summary: 'List active products at or below reorder threshold',
  })
  getLowStock(): Promise<LowStockItem[]> {
    return this.reportsService.getLowStock();
  }

  @Get('orders-by-status')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({ summary: 'Aggregate order counts and totals by status' })
  getOrdersByStatus(): Promise<OrderStatusSummary[]> {
    return this.reportsService.getOrdersByStatus();
  }

  @Get('daily-revenue')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({ summary: 'Daily revenue from COMPLETED payments only' })
  getDailyRevenue(
    @Query('days', new ParseIntPipe({ optional: true })) days = 30,
  ): Promise<DailyRevenueRow[]> {
    return this.reportsService.getDailyRevenue(days);
  }
}
