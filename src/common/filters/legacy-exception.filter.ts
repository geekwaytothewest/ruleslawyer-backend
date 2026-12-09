import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';

/**
 * Error responses for the legacy SPAs (librarian, board-game-admin,
 * play-prize-entry).
 *
 * Those apps use redux-api-middleware and read failure details from an
 * `Errors: string[]` array in the response body (the old API's envelope),
 * toasting each entry. Nest's default error body has no `Errors`, so they
 * showed nothing — and the librarian's error saga dereferences
 * `Errors.length` unguarded, so it threw instead.
 *
 * This keeps Nest's default fields (`statusCode`, `message`, `error`) and the
 * real HTTP status, and adds `Errors` and `Result: null`. Messages of
 * HttpExceptions are client-facing by design; anything else is reported as a
 * generic 500 so internal details (Prisma errors, stack traces) don't leak.
 */
@Catch()
export class LegacyExceptionFilter implements ExceptionFilter {
  private readonly logger = new RuleslawyerLogger(LegacyExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const body: Record<string, unknown> =
        typeof response === 'string'
          ? { statusCode: status, message: response }
          : { ...(response as Record<string, unknown>) };
      const message = body.message ?? exception.message;
      // ValidationPipe reports one message per failed constraint.
      const errors = Array.isArray(message)
        ? message.map(String)
        : [String(message)];

      reply.status(status).send({ ...body, Errors: errors, Result: null });
      return;
    }

    this.logger.error(
      `Unhandled exception in legacy route: ${
        exception instanceof Error
          ? (exception.stack ?? exception.message)
          : String(exception)
      }`,
    );
    reply.status(HttpStatus.INTERNAL_SERVER_ERROR).send({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      Errors: ['Internal server error'],
      Result: null,
    });
  }
}
