import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import { CreateRuleDto, UpdateRuleDto, RuleResponseDto, ApplyPresetDto } from '../dto/rule.dto';
import { PresetsService } from './presets.service';

@Injectable()
export class RulesService {
  private readonly logger = new Logger(RulesService.name);

  constructor(private readonly presetsService: PresetsService) {}

  async findAll(tenantId: string, workflowId?: string): Promise<RuleResponseDto[]> {
    return withTenantContext(tenantId, async () => {
      let query: string;
      let rules: any[];

      if (workflowId) {
        // Get rules for specific workflow OR global rules (workflowId IS NULL)
        rules = await prisma.$queryRaw<any[]>`
          SELECT id, name, description, workflow_id as "workflowId",
                 priority, is_active as "isActive", conditions, action,
                 created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
          FROM decision_rules
          WHERE (workflow_id = ${workflowId}::uuid OR workflow_id IS NULL)
            AND deleted_at IS NULL
          ORDER BY priority DESC, created_at ASC
        `;
      } else {
        // Get all rules
        rules = await prisma.$queryRaw<any[]>`
          SELECT id, name, description, workflow_id as "workflowId",
                 priority, is_active as "isActive", conditions, action,
                 created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
          FROM decision_rules
          WHERE deleted_at IS NULL
          ORDER BY priority DESC, created_at ASC
        `;
      }

      return rules.map(this.mapToResponse);
    });
  }

  async findById(id: string, tenantId: string): Promise<RuleResponseDto> {
    return withTenantContext(tenantId, async () => {
      const rules = await prisma.$queryRaw<any[]>`
        SELECT id, name, description, workflow_id as "workflowId",
               priority, is_active as "isActive", conditions, action,
               created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
        FROM decision_rules
        WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;

      if (!rules.length) {
        throw new NotFoundException(`Decision rule ${id} not found`);
      }

      return this.mapToResponse(rules[0]);
    });
  }

  async findByWorkflow(workflowId: string, tenantId: string): Promise<RuleResponseDto[]> {
    return withTenantContext(tenantId, async () => {
      // Get rules for this workflow AND global rules, sorted by priority
      const rules = await prisma.$queryRaw<any[]>`
        SELECT id, name, description, workflow_id as "workflowId",
               priority, is_active as "isActive", conditions, action,
               created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
        FROM decision_rules
        WHERE (workflow_id = ${workflowId}::uuid OR workflow_id IS NULL)
          AND is_active = true
          AND deleted_at IS NULL
        ORDER BY priority DESC
      `;

      return rules.map(this.mapToResponse);
    });
  }

  async create(dto: CreateRuleDto, tenantId: string, userId?: string): Promise<RuleResponseDto> {
    return withTenantContext(tenantId, async () => {
      const rules = await prisma.$queryRaw<any[]>`
        INSERT INTO decision_rules (name, description, workflow_id, priority, is_active, conditions, action, created_by)
        VALUES (
          ${dto.name},
          ${dto.description || null},
          ${dto.workflowId || null}::uuid,
          ${dto.priority || 0},
          ${dto.isActive ?? true},
          ${JSON.stringify(dto.conditions)}::jsonb,
          ${JSON.stringify(dto.action)}::jsonb,
          ${userId || null}::uuid
        )
        RETURNING id, name, description, workflow_id as "workflowId",
                  priority, is_active as "isActive", conditions, action,
                  created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
      `;

      this.logger.log(`Created decision rule: ${rules[0].id} for tenant: ${tenantId}`);
      return this.mapToResponse(rules[0]);
    });
  }

  async update(id: string, dto: UpdateRuleDto, tenantId: string): Promise<RuleResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Check rule exists
      await this.findById(id, tenantId);

      const rules = await prisma.$queryRaw<any[]>`
        UPDATE decision_rules SET
          name = COALESCE(${dto.name || null}, name),
          description = COALESCE(${dto.description || null}, description),
          workflow_id = COALESCE(${dto.workflowId || null}::uuid, workflow_id),
          priority = COALESCE(${dto.priority ?? null}, priority),
          is_active = COALESCE(${dto.isActive ?? null}, is_active),
          conditions = COALESCE(${dto.conditions ? JSON.stringify(dto.conditions) : null}::jsonb, conditions),
          action = COALESCE(${dto.action ? JSON.stringify(dto.action) : null}::jsonb, action),
          updated_at = NOW()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, name, description, workflow_id as "workflowId",
                  priority, is_active as "isActive", conditions, action,
                  created_by as "createdBy", created_at as "createdAt", updated_at as "updatedAt"
      `;

      if (!rules.length) {
        throw new NotFoundException(`Decision rule ${id} not found`);
      }

      this.logger.log(`Updated decision rule: ${id}`);
      return this.mapToResponse(rules[0]);
    });
  }

  async delete(id: string, tenantId: string): Promise<void> {
    return withTenantContext(tenantId, async () => {
      await this.findById(id, tenantId);

      await prisma.$executeRaw`
        UPDATE decision_rules SET deleted_at = NOW() WHERE id = ${id}::uuid
      `;

      this.logger.log(`Deleted decision rule: ${id}`);
    });
  }

  async toggleActive(id: string, tenantId: string): Promise<RuleResponseDto> {
    return withTenantContext(tenantId, async () => {
      const rule = await this.findById(id, tenantId);
      return this.update(id, { isActive: !rule.isActive }, tenantId);
    });
  }

  async applyPreset(dto: ApplyPresetDto, tenantId: string, userId?: string): Promise<RuleResponseDto> {
    const preset = this.presetsService.getPreset(dto.presetId);

    // Apply customizations to the preset
    let conditions = preset.conditions;
    let action = preset.action;

    if (dto.customizations) {
      // Deep clone and apply customizations
      conditions = JSON.parse(JSON.stringify(preset.conditions));
      action = JSON.parse(JSON.stringify(preset.action));

      // Apply customizations based on preset's configurable fields
      for (const [key, value] of Object.entries(dto.customizations)) {
        this.applyCustomization(conditions, action, key, value);
      }
    }

    return this.create({
      name: preset.name,
      description: preset.description,
      workflowId: dto.workflowId,
      priority: 50, // Default priority for preset rules
      isActive: true,
      conditions: conditions as any,
      action: action as any,
    }, tenantId, userId);
  }

  private applyCustomization(conditions: any, action: any, key: string, value: unknown): void {
    // Handle common customization patterns
    // e.g., "conditions.0.value" -> conditions.conditions[0].value
    const parts = key.split('.');

    if (parts[0] === 'conditions') {
      let current = conditions;
      for (let i = 1; i < parts.length - 1; i++) {
        const part = parts[i];
        if (part === 'conditions') {
          current = current.conditions;
        } else if (!isNaN(parseInt(part))) {
          current = current[parseInt(part)];
        } else {
          current = current[part];
        }
      }
      current[parts[parts.length - 1]] = value;
    } else if (parts[0] === 'action') {
      let current: any = action;
      for (let i = 1; i < parts.length - 1; i++) {
        current = current[parts[i]];
      }
      current[parts[parts.length - 1]] = value;
    }
  }

  private mapToResponse(row: any): RuleResponseDto {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      workflowId: row.workflowId,
      priority: row.priority,
      isActive: row.isActive,
      conditions: typeof row.conditions === 'string' ? JSON.parse(row.conditions) : row.conditions,
      action: typeof row.action === 'string' ? JSON.parse(row.action) : row.action,
      createdBy: row.createdBy,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      updatedAt: row.updatedAt?.toISOString?.() || row.updatedAt,
    };
  }
}
