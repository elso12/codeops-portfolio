import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { UploadsModule } from '../uploads/uploads.module';
import { CategoriesController } from './categories.controller';
import { ProductsController } from './products.controller';
import { ProductsGateway } from './products.gateway';
import { ProductsService } from './products.service';

@Module({
  imports: [UploadsModule, AiModule],
  controllers: [CategoriesController, ProductsController],
  providers: [ProductsService, ProductsGateway],
  exports: [ProductsService],
})
export class ProductsModule {}
