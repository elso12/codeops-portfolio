import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IMAGE_THUMBNAILS_QUEUE,
  ImageThumbnailsProcessor,
} from './image-thumbnails.processor';
import { LocalStorageProvider } from './storage/local-storage.provider';
import { MinioStorageProvider } from './storage/minio-storage.provider';
import { STORAGE_PROVIDER } from './storage/storage-provider.interface';
import { UploadsService } from './uploads.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: IMAGE_THUMBNAILS_QUEUE,
    }),
  ],
  providers: [
    LocalStorageProvider,
    MinioStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      inject: [ConfigService, LocalStorageProvider, MinioStorageProvider],
      useFactory: (
        config: ConfigService,
        local: LocalStorageProvider,
        minio: MinioStorageProvider,
      ) => (config.get<string>('STORAGE_PROVIDER') === 'minio' ? minio : local),
    },
    ImageThumbnailsProcessor,
    UploadsService,
  ],
  exports: [UploadsService, STORAGE_PROVIDER],
})
export class UploadsModule {}
