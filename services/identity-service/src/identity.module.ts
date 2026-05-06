import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { UsersService } from './services/users.service';
import { TenantCreationService } from './services/tenant-creation.service';
import { DomainProvisioningService } from './services/domain-provisioning.service';
import { TokenBlacklistService } from './services/token-blacklist.service';
import { RateLimitService } from './services/rate-limit.service';
import { JwtStrategy } from './guards/jwt.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN || '1h' },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    UsersService,
    TenantCreationService,
    DomainProvisioningService,
    TokenBlacklistService,
    RateLimitService,
    JwtStrategy,
    JwtAuthGuard,
    RateLimitGuard,
  ],
  exports: [
    AuthService,
    UsersService,
    TenantCreationService,
    DomainProvisioningService,
    TokenBlacklistService,
    RateLimitService,
    JwtStrategy,
    JwtAuthGuard,
    RateLimitGuard,
  ],
})
export class IdentityModule {}
