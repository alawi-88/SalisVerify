import { Injectable, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';

export interface CreateUserDto { email: string; passwordHash: string; name: string; role: string; }
export interface User { id: string; email: string; passwordHash: string; name: string; role: string; mfaEnabled: boolean; mfaSecret: string | null; }

@Injectable()
export class UsersService {
  async create(dto: CreateUserDto, tenantId: string): Promise<User> {
    return withTenantContext(tenantId, async () => {
      const result = await prisma.$queryRaw<User[]>`
        INSERT INTO users (email, password_hash, name, role) VALUES (${dto.email}, ${dto.passwordHash}, ${dto.name}, ${dto.role})
        RETURNING id, email, password_hash as "passwordHash", name, role, mfa_enabled as "mfaEnabled", mfa_secret as "mfaSecret"
      `;
      if (!result.length) {
        throw new InternalServerErrorException('Failed to create user');
      }
      return result[0];
    });
  }

  async findById(id: string, tenantId: string): Promise<User | null> {
    return withTenantContext(tenantId, async () => {
      const result = await prisma.$queryRaw<User[]>`SELECT id, email, password_hash as "passwordHash", name, role, mfa_enabled as "mfaEnabled", mfa_secret as "mfaSecret" FROM users WHERE id = ${id}::uuid AND deleted_at IS NULL`;
      return result[0] || null;
    });
  }

  async findByEmail(email: string, tenantId: string): Promise<User | null> {
    return withTenantContext(tenantId, async () => {
      const result = await prisma.$queryRaw<User[]>`SELECT id, email, password_hash as "passwordHash", name, role, mfa_enabled as "mfaEnabled", mfa_secret as "mfaSecret" FROM users WHERE email = ${email} AND deleted_at IS NULL`;
      return result[0] || null;
    });
  }

  async updateLastLogin(id: string, tenantId: string): Promise<void> {
    await withTenantContext(tenantId, async () => {
      await prisma.$executeRaw`UPDATE users SET last_login_at = NOW() WHERE id = ${id}::uuid`;
    });
  }
}
