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
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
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
  getProduct(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductWithStock> {
    return this.productsService.getProductById(id);
  }

  @Post()
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.INVENTORY_MANAGER)
  @ApiOperation({ summary: 'Create a new product (Admin/Inventory Manager)' })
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
  getAiSummary(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AiGenerationResult & { productId: string }> {
    return this.productsService.getAiSummary(id);
  }
}
