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
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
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
@ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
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
  @ApiCreatedResponse({
    description: 'Order created (or replayed from idempotency cache)',
  })
  @ApiBadRequestResponse({
    description: 'Missing Idempotency-Key, empty cart, or invalid DTO',
  })
  @ApiNotFoundResponse({ description: 'Delivery address not found' })
  @ApiConflictResponse({
    description: 'Insufficient stock, price changed, or request in progress',
  })
  @ApiUnprocessableEntityResponse({
    description: 'Idempotency-Key reused with different payload',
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
  @ApiOkResponse({ description: 'List of customer orders' })
  @ApiNotFoundResponse({ description: 'Customer profile not found' })
  listMyOrders(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrderWithItems[]> {
    return this.ordersService.listMyOrders(user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order details (404 if not owned by customer)' })
  @ApiOkResponse({ description: 'Order details' })
  @ApiNotFoundResponse({ description: 'Order not found' })
  getMyOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrderWithItems> {
    return this.ordersService.getMyOrderById(user.userId, id);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel own PENDING order (404 if not owned)' })
  @ApiCreatedResponse({
    description: 'Order cancelled and reserved stock released',
  })
  @ApiNotFoundResponse({ description: 'Order not found' })
  @ApiConflictResponse({ description: 'Order is not in PENDING status' })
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
  @ApiOkResponse({ description: 'Order status transitioned' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN or ORDER_MANAGER role' })
  @ApiNotFoundResponse({ description: 'Order not found' })
  @ApiConflictResponse({
    description: 'Illegal order/payment state transition',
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
