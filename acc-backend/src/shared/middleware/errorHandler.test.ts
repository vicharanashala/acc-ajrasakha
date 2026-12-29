import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestError, UnauthorizedError } from 'routing-controllers';
import { ValidationError } from 'class-validator';

vi.mock('#root/utils/logger.js', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

import { HttpErrorHandler, ErrorResponse } from './errorHandler.js';

function makeMocks(headersSent = false) {
  const req = {
    originalUrl: '/api/test',
    url: '/api/test',
    method: 'GET',
    socket: { remoteAddress: '127.0.0.1' },
    headers: {},
  } as any;
  const res = {
    headersSent,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as any;
  return { req, res };
}

describe('HttpErrorHandler', () => {
  let handler: HttpErrorHandler;

  beforeEach(() => {
    handler = new HttpErrorHandler();
  });

  it('builds ErrorResponse with optional errors and errorId', () => {
    const resp = new ErrorResponse('Boom', { field: 'email' }, 'err_123');
    expect(resp).toEqual({
      message: 'Boom',
      errors: { field: 'email' },
      errorId: 'err_123',
    });
  });

  it('returns 401 for UnauthorizedError without errorId', () => {
    const { req, res } = makeMocks();
    handler.error(new UnauthorizedError('no auth'), req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'You are not authorized to access this resource.',
      }),
    );
    expect(res.json.mock.calls[0][0].errorId).toBeUndefined();
  });

  it('returns 400 with validation errors for ValidationError payloads', () => {
    const { req, res } = makeMocks();
    const validationErr = new ValidationError();
    validationErr.property = 'email';
    validationErr.constraints = { isEmail: 'email must be an email' };

    const badReq = new BadRequestError('Invalid payload') as any;
    badReq.errors = [validationErr];

    handler.error(badReq, req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Invalid payload',
        errors: [validationErr],
      }),
    );
  });

  it('returns 500 with generated errorId for generic Error', () => {
    const { req, res } = makeMocks();
    handler.error(new Error('DB connection lost'), req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    const payload = res.json.mock.calls[0][0];
    expect(payload.message).toBe('DB connection lost');
    expect(payload.errorId).toMatch(/^err_/);
  });

  it('returns early when headers are already sent', () => {
    const { req, res } = makeMocks(true);
    handler.error(new Error('late failure'), req, res);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
