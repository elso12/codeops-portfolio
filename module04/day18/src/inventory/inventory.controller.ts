import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StockMovement, UserRole } from '@prisma/client';
import type { Request } from 'express';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AdjustInventoryDto,
  RestockInventoryDto,
} from './dto/inventory-mutation.dto';
import { InventoryService, type StockLevelView } from './inventory.service';

@ApiTags('Inventory')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
@ApiForbiddenResponse({
  description: 'Requires ADMIN or INVENTORY_MANAGER role',
})
@Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get(':productId')
  @ApiOperation({ summary: 'Get stock levels (onHand, reserved, available)' })
  @ApiOkResponse({ description: 'Current stock levels' })
  @ApiNotFoundResponse({ description: 'Inventory record not found' })
  getStock(
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<StockLevelView> {
    return this.inventoryService.getStock(productId);
  }

  @Post(':productId/restock')
  @ApiOperation({ summary: 'Restock product and append RESTOCK ledger entry' })
  @ApiCreatedResponse({ description: 'Stock incremented and movement logged' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiNotFoundResponse({ description: 'Inventory record not found' })
  restock(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: RestockInventoryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<StockLevelView> {
    return this.inventoryService.restock(
      productId,
      dto,
      actor.userId,
      req.requestId,
    );
  }

  @Post(':productId/adjust')
  @ApiOperation({
    summary: 'Adjust product stock and append ADJUSTMENT ledger entry',
  })
  @ApiCreatedResponse({ description: 'Stock adjusted and movement logged' })
  @ApiBadRequestResponse({ description: 'Invalid or negative deltaOnHand' })
  @ApiNotFoundResponse({ description: 'Inventory record not found' })
  @ApiConflictResponse({
    description: 'Adjustment would reduce onHand below reserved',
  })
  adjust(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: AdjustInventoryDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<StockLevelView> {
    return this.inventoryService.adjust(
      productId,
      dto,
      actor.userId,
      req.requestId,
    );
  }

  @Get(':productId/movements')
  @ApiOperation({
    summary: 'List append-only stock movement ledger for product',
  })
  @ApiOkResponse({ description: 'Stock movement ledger entries' })
  @ApiNotFoundResponse({ description: 'Inventory record not found' })
  listMovements(
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<StockMovement[]> {
    return this.inventoryService.listMovements(productId);
  }
}
