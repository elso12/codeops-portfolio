import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ProductImage } from '@prisma/client';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  IMAGE_THUMBNAILS_QUEUE,
  ThumbnailJobPayload,
} from './image-thumbnails.processor';
import { assertValidImageBuffer } from './magic-bytes.util';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from './storage/storage-provider.interface';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly prisma: PrismaService,
    @InjectQueue(IMAGE_THUMBNAILS_QUEUE)
    private readonly thumbnailQueue: Queue<ThumbnailJobPayload>,
  ) {}

  async uploadProductImage(params: {
    productId: string;
    file: Express.Multer.File;
    isPrimary: boolean;
  }): Promise<ProductImage> {
    const { productId, file, isPrimary } = params;
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Image file is required');
    }

    const validatedMime = assertValidImageBuffer(file.buffer, file.mimetype);
    const ext = MIME_TO_EXT[validatedMime] ?? 'bin';
    const imageId = randomUUID();
    const originalKey = `products/${productId}/${imageId}-original.${ext}`;

    await this.storage.putObject(originalKey, file.buffer, validatedMime);

    const record = await this.prisma.$transaction(async (tx) => {
      if (isPrimary) {
        await tx.productImage.updateMany({
          where: { productId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      return tx.productImage.create({
        data: {
          id: imageId,
          productId,
          originalKey,
          mimeType: validatedMime,
          sizeBytes: file.size,
          isPrimary,
        },
      });
    });

    try {
      await this.thumbnailQueue.add(
        'generate-thumbnails',
        {
          productImageId: record.id,
          productId,
          originalKey,
        },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
        },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to enqueue thumbnail job for ${record.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return record;
  }
}
