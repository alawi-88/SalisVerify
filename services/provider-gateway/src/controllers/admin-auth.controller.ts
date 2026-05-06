import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from '@nestjs/common';
import { IsEmail, IsString, IsOptional } from 'class-validator';
import { AdminAuthService, AdminAuthResponse, AdminUser } from '../services/admin-auth.service';
import { AdminAuditService } from '../services/admin-audit.service';
import { AdminGuard } from '../guards/admin.guard';

class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}

class RefreshTokenDto {
  @IsString()
  refreshToken: string;
}

class LogoutDto {
  @IsOptional()
  @IsString()
  accessToken?: string;

  @IsOptional()
  @IsString()
  refreshToken?: string;
}

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly authService: AdminAuthService,
    private readonly auditService: AdminAuditService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: LoginDto, @Req() req: any): Promise<AdminAuthResponse> {
    try {
      const result = await this.authService.login(body.email, body.password);
      this.auditService.log({
        action: 'admin.login',
        actorId: result.user.id,
        actorEmail: result.user.email,
        resourceType: 'admin_user',
        resourceId: result.user.id,
        ipAddress: req.ip,
      });
      return result;
    } catch (error) {
      this.auditService.log({
        action: 'admin.login.failed',
        actorEmail: body.email,
        resourceType: 'admin_user',
        details: { reason: 'invalid_credentials' },
        ipAddress: req.ip,
      });
      throw error;
    }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() body: RefreshTokenDto): Promise<AdminAuthResponse> {
    return this.authService.refreshToken(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() body: LogoutDto, @Req() req: any): Promise<void> {
    this.auditService.log({
      action: 'admin.logout',
      ipAddress: req.ip,
    });
    await this.authService.logout(body.accessToken, body.refreshToken);
  }

  @Get('me')
  @UseGuards(AdminGuard)
  async me(@Req() req: any): Promise<AdminUser> {
    return this.authService.getCurrentUser(req.user.userId);
  }
}
