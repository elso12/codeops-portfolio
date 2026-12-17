import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

const SENSITIVE_QUERY_RE =
  /([?&](?:token|access_token|refresh_token|password|secret|apikey|api_key)=)[^&]*/gi;

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  private sanitizeUrl(url: string): string {
    return url.replace(SENSITIVE_QUERY_RE, '$1[REDACTED]');
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const start = Date.now();
    const requestId = request.requestId ?? 'unknown';
    const safeUrl = this.sanitizeUrl(request.originalUrl);

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - start;
          this.logger.log(
            `[${requestId}] ${request.method} ${safeUrl} ${response.statusCode} +${durationMs}ms`,
          );
        },
        error: () => {
          const durationMs = Date.now() - start;
          this.logger.warn(
            `[${requestId}] ${request.method} ${safeUrl} ERROR +${durationMs}ms`,
          );
        },
      }),
    );
  }
}
