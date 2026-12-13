import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ProductImage, UserRole } from '@prisma/client';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
import { AiGenerationResult } from '../ai/ai.service';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateProductDto } from './dto/create-product.dto';
import { ListProductsQueryDto } from './dto/list-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { type ProductWithStock, ProductsService } from './products.service';

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List active products with search & pagination' })
  @ApiOkResponse({ description: 'Paginated product list with computed stock' })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  listProducts(@Query() query: ListProductsQueryDto): Promise<{
    data: ProductWithStock[];
    meta: { page: number; limit: number; total: number };
  }> {
    return this.productsService.listProducts(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({
    summary: 'Get product details with computed available stock',
  })
  @ApiOkResponse({ description: 'Product details' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  getProduct(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductWithStock> {
    return this.productsService.getProductById(id);
  }

  @Post()
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({ summary: 'Create a new product (Admin/Inventory Manager)' })
  @ApiCreatedResponse({ description: 'Product created' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
  @ApiForbiddenResponse({
    description: 'Requires ADMIN or INVENTORY_MANAGER role',
  })
  @ApiNotFoundResponse({ description: 'Category not found' })
  @ApiConflictResponse({ description: 'Product SKU or slug already exists' })
  createProduct(
    @Body() dto: CreateProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<ProductWithStock> {
    return this.productsService.createProduct(dto, actor.userId, req.requestId);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({ summary: 'Update a product (Admin/Inventory Manager)' })
  @ApiOkResponse({ description: 'Product updated' })
  @ApiBadRequestResponse({
    description: 'Validation failed or non-whitelisted property',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
  @ApiForbiddenResponse({
    description: 'Requires ADMIN or INVENTORY_MANAGER role',
  })
  @ApiNotFoundResponse({ description: 'Product not found' })
  updateProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<ProductWithStock> {
    return this.productsService.updateProduct(
      id,
      dto,
      actor.userId,
      req.requestId,
    );
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({ summary: 'Deactivate a product (Admin/Inventory Manager)' })
  @ApiOkResponse({ description: 'Product deactivated' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
  @ApiForbiddenResponse({
    description: 'Requires ADMIN or INVENTORY_MANAGER role',
  })
  @ApiNotFoundResponse({ description: 'Product not found' })
  deactivateProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<{ deactivated: boolean }> {
    return this.productsService.deactivateProduct(
      id,
      actor.userId,
      req.requestId,
    );
  }

  @Post(':id/images')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @ApiOperation({
    summary:
      'Upload product image (5MB max, magic-byte validated, async Sharp thumbnails)',
  })
  @ApiCreatedResponse({
    description: 'Image uploaded and thumbnail job queued',
  })
  @ApiBadRequestResponse({
    description: 'Missing file or invalid magic-byte signature',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
  @ApiForbiddenResponse({
    description: 'Requires ADMIN or INVENTORY_MANAGER role',
  })
  @ApiNotFoundResponse({ description: 'Product not found' })
  uploadImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('isPrimary', new ParseBoolPipe({ optional: true }))
    isPrimary = false,
  ): Promise<ProductImage> {
    return this.productsService.uploadImage(id, file, isPrimary);
  }

  @Post(':id/generate-description')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({
    summary: 'Generate AI product description with strict timeout and fallback',
  })
  @ApiCreatedResponse({
    description: 'Description generated (LLM or fallback)',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
  @ApiForbiddenResponse({
    description: 'Requires ADMIN or INVENTORY_MANAGER role',
  })
  @ApiNotFoundResponse({ description: 'Product not found' })
  generateDescription(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<AiGenerationResult & { productId: string }> {
    return this.productsService.generateAiDescription(
      id,
      actor.userId,
      req.requestId,
    );
  }

  @Public()
  @Get(':id/ai-summary')
  @ApiOperation({
    summary: 'Get public AI product summary with strict timeout and fallback',
  })
  @ApiOkResponse({ description: 'Summary returned (LLM or fallback)' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  getAiSummary(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AiGenerationResult & { productId: string }> {
    return this.productsService.getAiSummary(id);
  }
}
