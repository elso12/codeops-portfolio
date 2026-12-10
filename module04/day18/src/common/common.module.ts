import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { AuditService } from './services/audit.service';
import { IdempotencyService } from './services/idempotency.service';

@Global()
@Module({
  providers: [PrismaService, AuditService, IdempotencyService],
  exports: [PrismaService, AuditService, IdempotencyService],
})
export class CommonModule {}
