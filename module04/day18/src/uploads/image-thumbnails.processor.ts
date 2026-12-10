import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import sharp from 'sharp';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from './storage/storage-provider.interface';

export const IMAGE_THUMBNAILS_QUEUE = 'image-thumbnails';

export interface ThumbnailJobPayload {
  productImageId: string;
  productId: string;
  originalKey: string;
}

@Processor(IMAGE_THUMBNAILS_QUEUE)
export class ImageThumbnailsProcessor extends WorkerHost {
  private readonly logger = new Logger(ImageThumbnailsProcessor.name);

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<ThumbnailJobPayload>): Promise<void> {
    const { productImageId, productId, originalKey } = job.data;
    this.logger.log(
      `Generating 400px/800px thumbnails for image ${productImageId}`,
    );

    const originalBuffer = await this.storage.getObject(originalKey);

    // .rotate() applies EXIF orientation and strips EXIF metadata by default
    const [buf400, buf800] = await Promise.all([
      sharp(originalBuffer)
        .rotate()
        .resize({ width: 400, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer(),
      sharp(originalBuffer)
        .rotate()
        .resize({ width: 800, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer(),
    ]);

    const thumb400Key = `products/${productId}/${productImageId}-400.webp`;
    const thumb800Key = `products/${productId}/${productImageId}-800.webp`;

    await Promise.all([
      this.storage.putObject(thumb400Key, buf400, 'image/webp'),
      this.storage.putObject(thumb800Key, buf800, 'image/webp'),
    ]);

    await this.prisma.productImage.update({
      where: { id: productImageId },
      data: { thumb400Key, thumb800Key },
    });

    this.logger.log(`Thumbnails generated for image ${productImageId}`);
  }
}
