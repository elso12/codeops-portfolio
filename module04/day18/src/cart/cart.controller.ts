import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { CartService, type CartView } from './cart.service';
import { AddCartItemDto, UpdateCartItemDto } from './dto/cart-item.dto';

@ApiTags('Cart')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @ApiOperation({ summary: 'Get customer cart with price-change detection' })
  @ApiOkResponse({
    description: 'Customer cart with subtotal and price-change flags',
  })
  @ApiNotFoundResponse({ description: 'Customer profile not found' })
  getCart(@CurrentUser() user: AuthenticatedUser): Promise<CartView> {
    return this.cartService.getCart(user.userId);
  }

  @Post('items')
  @ApiOperation({ summary: 'Add item to cart with add-time price snapshot' })
  @ApiCreatedResponse({ description: 'Item added to cart' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  @ApiConflictResponse({ description: 'Insufficient available stock' })
  addItem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddCartItemDto,
  ): Promise<CartView> {
    return this.cartService.addItem(user.userId, dto);
  }

  @Patch('items/:productId')
  @ApiOperation({ summary: 'Update cart item quantity (0 removes item)' })
  @ApiOkResponse({ description: 'Cart item updated' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiNotFoundResponse({ description: 'Cart item not found' })
  @ApiConflictResponse({ description: 'Insufficient available stock' })
  updateItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateCartItemDto,
  ): Promise<CartView> {
    return this.cartService.updateItemQuantity(user.userId, productId, dto);
  }

  @Delete('items/:productId')
  @ApiOperation({ summary: 'Remove item from cart' })
  @ApiOkResponse({ description: 'Cart item removed' })
  @ApiNotFoundResponse({ description: 'Cart item not found' })
  removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<CartView> {
    return this.cartService.removeItem(user.userId, productId);
  }

  @Delete()
  @ApiOperation({ summary: 'Clear all items from cart' })
  @ApiOkResponse({ description: 'Cart cleared' })
  @ApiNotFoundResponse({ description: 'Customer profile not found' })
  clearCart(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ cleared: boolean }> {
    return this.cartService.clearCart(user.userId);
  }
}
