import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { IdempotencyStatus, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface IdempotentResult<T> {
  replayed: boolean;
  statusCode: number;
  body: T;
}

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  hashPayload(payload: unknown): string {
    const normalized = JSON.stringify(payload ?? {});
    return createHash('sha256').update(normalized).digest('hex');
  }

  async execute<T>(params: {
    key: string | undefined;
    userId: string;
    route: string;
    payload: unknown;
    statusCodeOnSuccess?: number;
    handler: () => Promise<T>;
  }): Promise<IdempotentResult<T>> {
    const {
      key,
      userId,
      route,
      payload,
      statusCodeOnSuccess = 201,
      handler,
    } = params;

    if (!key || key.trim().length === 0) {
      throw new BadRequestException('Idempotency-Key header is required');
    }

    const requestHash = this.hashPayload(payload);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    try {
      await this.prisma.idempotencyKey.create({
        data: {
          key,
          userId,
          route,
          requestHash,
          status: IdempotencyStatus.IN_PROGRESS,
          expiresAt,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existing = await this.prisma.idempotencyKey.findUnique({
          where: { key_userId_route: { key, userId, route } },
        });
        if (!existing) {
          throw new ConflictException('Idempotency conflict; please retry');
        }
        if (existing.requestHash !== requestHash) {
          throw new UnprocessableEntityException(
            'Idempotency-Key reused with a different request payload',
          );
        }
        if (existing.status === IdempotencyStatus.IN_PROGRESS) {
          throw new ConflictException(
            'A request with this Idempotency-Key is currently in progress',
          );
        }
        return {
          replayed: true,
          statusCode: existing.statusCode ?? statusCodeOnSuccess,
          body: existing.responseBody as T,
        };
      }
      throw err;
    }

    try {
      const result = await handler();
      await this.prisma.idempotencyKey.update({
        where: { key_userId_route: { key, userId, route } },
        data: {
          status: IdempotencyStatus.COMPLETED,
          statusCode: statusCodeOnSuccess,
          responseBody: result as unknown as Prisma.InputJsonValue,
        },
      });
      return {
        replayed: false,
        statusCode: statusCodeOnSuccess,
        body: result,
      };
    } catch (err) {
      await this.prisma.idempotencyKey
        .delete({
          where: { key_userId_route: { key, userId, route } },
        })
        .catch(() => undefined);
      throw err;
    }
  }
}
