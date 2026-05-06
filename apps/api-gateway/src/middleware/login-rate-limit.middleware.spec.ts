import { LoginRateLimitMiddleware } from './login-rate-limit.middleware';
import { HttpStatus } from '@nestjs/common';

describe('LoginRateLimitMiddleware', () => {
  let middleware: LoginRateLimitMiddleware;
  let mockReq: any;
  let mockRes: any;
  let mockNext: jest.Mock;

  beforeEach(() => {
    middleware = new LoginRateLimitMiddleware();
    mockReq = {
      method: 'POST',
      ip: '127.0.0.1',
      socket: { remoteAddress: '127.0.0.1' },
      headers: { 'x-tenant-id': 'tenant-1' },
    };
    mockRes = {
      set: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    mockNext = jest.fn();
  });

  it('should pass through GET requests', () => {
    mockReq.method = 'GET';
    middleware.use(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalled();
  });

  it('should allow first login attempt', () => {
    middleware.use(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalled();
    expect(mockRes.status).not.toHaveBeenCalled();
  });

  it('should allow up to 5 attempts', () => {
    for (let i = 0; i < 5; i++) {
      mockNext.mockClear();
      middleware.use(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    }
  });

  it('should block the 6th attempt', () => {
    for (let i = 0; i < 5; i++) {
      middleware.use(mockReq, mockRes, jest.fn());
    }
    middleware.use(mockReq, mockRes, mockNext);
    expect(mockNext).not.toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.TOO_MANY_REQUESTS);
    expect(mockRes.set).toHaveBeenCalledWith('Retry-After', expect.any(String));
  });

  it('should track different IPs separately', () => {
    // Exhaust limit for IP 1
    for (let i = 0; i < 5; i++) {
      middleware.use(mockReq, mockRes, jest.fn());
    }

    // Different IP should still be allowed
    mockReq.ip = '192.168.1.1';
    middleware.use(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalled();
  });

  it('should track different tenants separately', () => {
    for (let i = 0; i < 5; i++) {
      middleware.use(mockReq, mockRes, jest.fn());
    }

    mockReq.headers['x-tenant-id'] = 'tenant-2';
    middleware.use(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalled();
  });

  it('should return proper error message when rate limited', () => {
    for (let i = 0; i < 5; i++) {
      middleware.use(mockReq, mockRes, jest.fn());
    }
    middleware.use(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: expect.stringContaining('Too many login attempts'),
        error: 'Too Many Requests',
      }),
    );
  });
});
