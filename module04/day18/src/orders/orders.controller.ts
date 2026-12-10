import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateOrderDto, TransitionOrderDto } from './dto/order.dto';
import { OrdersService, type OrderWithItems } from './orders.service';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique key to guarantee idempotent order checkout',
  })
  @ApiOperation({
    summary: 'Atomic checkout from cart (row-locked stock + idempotency)',
  })
  checkout(
    @Body() dto: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OrderWithItems> {
    return this.ordersService.checkout({
      userId: user.userId,
      userEmail: user.email,
      dto,
      idempotencyKey,
      requestId: req.requestId,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List authenticated customer orders' })
  listMyOrders(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrderWithItems[]> {
    return this.ordersService.listMyOrders(user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order details (404 if not owned by customer)' })
  getMyOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrderWithItems> {
    return this.ordersService.getMyOrderById(user.userId, id);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel own PENDING order (404 if not owned)' })
  cancelMyOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OrderWithItems> {
    return this.ordersService.cancelMyOrder(user.userId, id, req.requestId);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({
    summary: 'Transition order status via joint order-payment state machine',
  })
  transitionOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<OrderWithItems> {
    return this.ordersService.transitionOrder({
      orderId: id,
      dto,
      actorUserId: actor.userId,
      requestId: req.requestId,
    });
  }
}
