import { IsEmail, IsString, MinLength, MaxLength, IsOptional } from 'class-validator';

export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MinLength(1) password: string;
  @IsOptional() @IsString() mfaCode?: string;
}

export class RegisterDto {
  @IsEmail() email: string;
  @IsString() @MinLength(8) @MaxLength(72) password: string;
  @IsString() @MinLength(1) @MaxLength(255) name: string;
  @IsString() @MinLength(2) @MaxLength(255) companyName: string;
  @IsOptional() @IsString() role?: string;
}

export class RefreshTokenDto {
  @IsString() refreshToken: string;
}

export interface AuthResponse {
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  user?: { id: string; email: string; name: string; role: string; mfaEnabled: boolean };
  requiresMfa?: boolean;
  mfaToken?: string;
  tenantId?: string;
  tenantSlug?: string;
}
