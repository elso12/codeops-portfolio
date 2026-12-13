import { Controller, Get, ParseIntPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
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
@ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('low-stock')
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({
    summary: 'List active products at or below reorder threshold',
  })
  @ApiOkResponse({ description: 'Low-stock inventory items' })
  @ApiForbiddenResponse({
    description: 'Requires ADMIN or INVENTORY_MANAGER role',
  })
  getLowStock(): Promise<LowStockItem[]> {
    return this.reportsService.getLowStock();
  }

  @Get('orders-by-status')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({ summary: 'Aggregate order counts and totals by status' })
  @ApiOkResponse({ description: 'Order counts and totals by status' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN or ORDER_MANAGER role' })
  getOrdersByStatus(): Promise<OrderStatusSummary[]> {
    return this.reportsService.getOrdersByStatus();
  }

  @Get('daily-revenue')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({ summary: 'Daily revenue from COMPLETED payments only' })
  @ApiOkResponse({
    description: 'Daily revenue series in minor units (santim)',
  })
  @ApiBadRequestResponse({ description: 'Invalid days parameter' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN or ORDER_MANAGER role' })
  getDailyRevenue(
    @Query('days', new ParseIntPipe({ optional: true })) days = 30,
  ): Promise<DailyRevenueRow[]> {
    return this.reportsService.getDailyRevenue(days);
  }
}
