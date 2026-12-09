import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { LegacyExceptionFilter } from './legacy-exception.filter';

describe('LegacyExceptionFilter', () => {
  let filter: LegacyExceptionFilter;
  let reply: { status: jest.Mock; send: jest.Mock };
  let host: ArgumentsHost;

  beforeEach(() => {
    filter = new LegacyExceptionFilter();
    reply = { status: jest.fn(), send: jest.fn() };
    reply.status.mockReturnValue(reply);
    host = {
      switchToHttp: () => ({ getResponse: () => reply }),
    } as unknown as ArgumentsHost;
  });

  it('keeps the status and adds the message as a legacy Errors entry', () => {
    filter.catch(new ConflictException('already checked out'), host);

    expect(reply.status).toHaveBeenCalledWith(409);
    expect(reply.send).toHaveBeenCalledWith({
      statusCode: 409,
      message: 'already checked out',
      error: 'Conflict',
      Errors: ['already checked out'],
      Result: null,
    });
  });

  it('reports each validation message as its own Errors entry', () => {
    filter.catch(
      new BadRequestException(['name must be a string', 'id must be an int']),
      host,
    );

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.send.mock.calls[0][0].Errors).toEqual([
      'name must be a string',
      'id must be an int',
    ]);
  });

  it('handles guard rejections (Forbidden resource)', () => {
    // What Nest throws when a guard's canActivate returns false.
    filter.catch(new ForbiddenException('Forbidden resource'), host);

    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send.mock.calls[0][0].Errors).toEqual(['Forbidden resource']);
  });

  it('reports non-HTTP errors as a generic 500 without leaking details', () => {
    filter.catch(
      new Error('Invalid `prisma.copy.findUnique()` invocation: secret detail'),
      host,
    );

    expect(reply.status).toHaveBeenCalledWith(500);
    const body = reply.send.mock.calls[0][0];
    expect(body.Errors).toEqual(['Internal server error']);
    expect(JSON.stringify(body)).not.toContain('secret detail');
  });

  it('reports a bare string rejection as a generic 500', () => {
    filter.catch('some internal message', host);

    expect(reply.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(reply.send.mock.calls[0][0])).not.toContain(
      'some internal message',
    );
  });
});
