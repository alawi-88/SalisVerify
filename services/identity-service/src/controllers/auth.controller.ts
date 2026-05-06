import { Controller, Post, Body, Headers, HttpCode, HttpStatus, Get, UseGuards, Req } from '@nestjs/common';
import { AuthService } from '../services/auth.service';
import { LoginDto, RegisterDto, RefreshTokenDto } from '../dto/auth.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RateLimit, RateLimitGuard } from '../guards/rate-limit.guard';

@Controller('auth')
@UseGuards(RateLimitGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // 5 login attempts per IP+email per 15 minutes — standard brute-force guard.
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 5, windowSeconds: 900, keyBy: 'ip+body-email', label: 'login' })
  async login(@Body() dto: LoginDto, @Headers('x-tenant-id') tenantId: string) {
    return this.authService.login(dto, tenantId);
  }

  // 10 registrations per IP per day — registration is expensive (creates tenant).
  @Post('register')
  @RateLimit({ limit: 10, windowSeconds: 86400, keyBy: 'ip', label: 'register' })
  async register(@Body() dto: RegisterDto) {
    // Registration creates a new tenant - no tenantId header needed
    return this.authService.register(dto);
  }

  // 30 refreshes per IP per 15 minutes — higher than login because legitimate
  // clients refresh regularly, but still caps runaway client loops.
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 30, windowSeconds: 900, keyBy: 'ip', label: 'refresh' })
  async refreshToken(@Body() dto: RefreshTokenDto, @Headers('x-tenant-id') tenantId: string) {
    return this.authService.refreshToken(dto, tenantId);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body() dto: RefreshTokenDto,
    @Headers('authorization') authHeader?: string,
  ) {
    // Extract access token from Authorization header to blacklist it too
    const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : undefined;
    return this.authService.logout(dto.refreshToken, accessToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getCurrentUser(@Req() req: any) {
    const { userId, tenantId } = req.user;
    return this.authService.getCurrentUser(userId, tenantId);
  }
}
