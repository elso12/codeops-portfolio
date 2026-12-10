import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  function mockContext(role?: UserRole): ExecutionContext {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: role ? { userId: 'u1', email: 'a@sheger.et', role } : undefined,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('allows access when no @Roles metadata is set', () => {
    const reflector = {
      getAllAndOverride: () => undefined,
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(mockContext(UserRole.CUSTOMER))).toBe(true);
  });

  it('allows access when user has one of the required roles', () => {
    const reflector = {
      getAllAndOverride: () => [UserRole.ADMIN, UserRole.ORDER_MANAGER],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(mockContext(UserRole.ORDER_MANAGER))).toBe(true);
  });

  it('throws ForbiddenException when user lacks required role', () => {
    const reflector = {
      getAllAndOverride: () => [UserRole.ADMIN],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(mockContext(UserRole.CUSTOMER))).toThrow(
      ForbiddenException,
    );
  });
});
