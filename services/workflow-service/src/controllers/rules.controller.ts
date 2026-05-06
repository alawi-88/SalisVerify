import {
  Controller, Get, Post, Put, Delete, Body, Param, Headers,
  HttpCode, HttpStatus, Query
} from '@nestjs/common';
import { RulesService } from '../services/rules.service';
import { PresetsService } from '../services/presets.service';
import { CreateRuleDto, UpdateRuleDto, ApplyPresetDto } from '../dto/rule.dto';

@Controller('rules')
export class RulesController {
  constructor(
    private readonly rulesService: RulesService,
    private readonly presetsService: PresetsService
  ) {}

  @Get()
  async findAll(
    @Headers('x-tenant-id') tenantId: string,
    @Query('workflowId') workflowId?: string
  ) {
    return this.rulesService.findAll(tenantId, workflowId);
  }

  @Get('presets')
  async getPresets(@Query('category') category?: string) {
    if (category) {
      return this.presetsService.getPresetsByCategory(category);
    }
    return this.presetsService.getAllPresets();
  }

  @Get('presets/categories')
  async getPresetCategories() {
    return this.presetsService.getCategories();
  }

  @Get('presets/:id')
  async getPreset(@Param('id') id: string) {
    return this.presetsService.getPreset(id);
  }

  @Post('presets/:id/apply')
  async applyPreset(
    @Param('id') presetId: string,
    @Body() dto: Omit<ApplyPresetDto, 'presetId'>,
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string
  ) {
    return this.rulesService.applyPreset({ presetId, ...dto }, tenantId, userId);
  }

  @Get(':id')
  async findById(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.rulesService.findById(id, tenantId);
  }

  @Post()
  async create(
    @Body() dto: CreateRuleDto,
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-user-id') userId?: string
  ) {
    return this.rulesService.create(dto, tenantId, userId);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateRuleDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.rulesService.update(id, dto, tenantId);
  }

  @Post(':id/toggle')
  @HttpCode(HttpStatus.OK)
  async toggleActive(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.rulesService.toggleActive(id, tenantId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('id') id: string,
    @Headers('x-tenant-id') tenantId: string
  ) {
    await this.rulesService.delete(id, tenantId);
  }
}
