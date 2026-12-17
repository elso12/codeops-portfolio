import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

export interface ErrorResponseEnvelope {
  statusCode: number;
  message: string | string[];
  error: string;
  requestId: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = request.requestId ?? 'unknown';

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
        error = exception.name;
      } else if (typeof res === 'object' && res !== null) {
        const body = res as Record<string, unknown>;
        if (typeof body.message === 'string' || Array.isArray(body.message)) {
          message = body.message as string | string[];
        } else {
          message = exception.message;
        }
        error = typeof body.error === 'string' ? body.error : exception.name;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        message = 'Resource already exists (unique constraint violation)';
        error = 'Conflict';
      } else if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        message = 'Requested record not found';
        error = 'Not Found';
      } else if (exception.code === 'P2003') {
        statusCode = HttpStatus.BAD_REQUEST;
        message = 'Invalid foreign key reference';
        error = 'Bad Request';
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `[${requestId}] Unhandled error on ${request.method} ${request.url}: ${exception.message}`,
        exception.stack,
      );
    } else {
      this.logger.error(
        `[${requestId}] Non-Error exception on ${request.method} ${request.url}`,
      );
    }

    if (statusCode >= 500 && exception instanceof HttpException) {
      this.logger.error(
        `[${requestId}] ${statusCode} on ${request.method} ${request.url}: ${JSON.stringify(message)}`,
      );
    }

    const payload: ErrorResponseEnvelope = {
      statusCode,
      message,
      error,
      requestId,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(payload);
  }
}
