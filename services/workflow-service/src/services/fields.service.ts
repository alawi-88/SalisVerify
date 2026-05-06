import { Injectable, Logger } from '@nestjs/common';
import { prisma } from '@salis/database';
import { FieldDefinition } from '@salis/shared';

@Injectable()
export class FieldsService {
  private readonly logger = new Logger(FieldsService.name);

  /**
   * Get all available fields that can be used in decision rules
   * This combines:
   * 1. Provider rule fields from check types (joined with catalog)
   * 2. Subject fields (input data)
   * 3. Verification metadata fields
   */
  async getAvailableFields(workflowId?: string): Promise<FieldDefinition[]> {
    const fields: FieldDefinition[] = [];

    // Get provider rule fields from check types (joined with provider catalog)
    // Note: rule_fields in provider_check_types contains the actual field definitions
    // The old query used provider_catalog.output_fields which was never populated
    const checkTypes = await prisma.$queryRaw<any[]>`
      SELECT
        p.code as provider_code,
        p.name as provider_name,
        ct.code as check_type_code,
        ct.name as check_type_name,
        ct.rule_fields as "ruleFields"
      FROM public.provider_catalog p
      JOIN public.provider_check_types ct ON p.id = ct.provider_id
      WHERE p.is_active = true AND ct.is_active = true
    `;

    for (const ct of checkTypes) {
      const ruleFields = typeof ct.ruleFields === 'string'
        ? JSON.parse(ct.ruleFields)
        : ct.ruleFields;

      if (Array.isArray(ruleFields)) {
        for (const field of ruleFields) {
          // Map to full path format for rule building
          // Format: checks.<provider_code>_<check_type_code>.data.<field_path>
          fields.push({
            path: `checks.${ct.provider_code}_${ct.check_type_code}.data.${field.path}`,
            label: `${ct.provider_name} (${ct.check_type_name}): ${field.label}`,
            type: field.type,
            provider: ct.provider_code,
            checkType: ct.check_type_code,
            description: field.description,
            sampleValue: this.getSampleValue(field.type),
          });
        }
      }
    }

    // Add common subject fields
    const subjectFields: FieldDefinition[] = [
      { path: 'subject.type', label: 'Subject Type', type: 'string', provider: 'system', checkType: 'input', description: 'Individual or business' },
      { path: 'subject.firstName', label: 'First Name', type: 'string', provider: 'system', checkType: 'input' },
      { path: 'subject.lastName', label: 'Last Name', type: 'string', provider: 'system', checkType: 'input' },
      { path: 'subject.email', label: 'Email', type: 'string', provider: 'system', checkType: 'input' },
      { path: 'subject.dateOfBirth', label: 'Date of Birth', type: 'string', provider: 'system', checkType: 'input' },
      { path: 'subject.address.state', label: 'State', type: 'string', provider: 'system', checkType: 'input' },
      { path: 'subject.address.country', label: 'Country', type: 'string', provider: 'system', checkType: 'input' },
    ];
    fields.push(...subjectFields);

    // Add metadata fields
    const metadataFields: FieldDefinition[] = [
      { path: 'metadata.channel', label: 'Channel', type: 'string', provider: 'system', checkType: 'metadata', description: 'web, mobile, api' },
      { path: 'metadata.applicationId', label: 'Application ID', type: 'string', provider: 'system', checkType: 'metadata' },
    ];
    fields.push(...metadataFields);

    // Add computed fields
    const computedFields: FieldDefinition[] = [
      { path: 'riskScore', label: 'Risk Score', type: 'number', provider: 'system', checkType: 'computed', description: 'Calculated risk score 0-100' },
    ];
    fields.push(...computedFields);

    return fields;
  }

  /**
   * Get fields grouped by provider for the UI
   */
  async getFieldsGroupedByProvider(): Promise<Record<string, FieldDefinition[]>> {
    const fields = await this.getAvailableFields();
    const grouped: Record<string, FieldDefinition[]> = {};

    for (const field of fields) {
      const key = field.provider;
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(field);
    }

    return grouped;
  }

  /**
   * Get operators available for a field type
   */
  getOperatorsForType(fieldType: string): Array<{ value: string; label: string }> {
    const commonOperators = [
      { value: 'equals', label: 'Equals' },
      { value: 'not_equals', label: 'Not Equals' },
      { value: 'is_null', label: 'Is Empty' },
      { value: 'is_not_null', label: 'Is Not Empty' },
    ];

    const numericOperators = [
      { value: 'greater_than', label: 'Greater Than' },
      { value: 'greater_than_or_equals', label: 'Greater Than or Equals' },
      { value: 'less_than', label: 'Less Than' },
      { value: 'less_than_or_equals', label: 'Less Than or Equals' },
    ];

    const stringOperators = [
      { value: 'contains', label: 'Contains' },
      { value: 'not_contains', label: 'Does Not Contain' },
      { value: 'in_list', label: 'In List' },
      { value: 'not_in_list', label: 'Not In List' },
      { value: 'regex', label: 'Matches Pattern' },
    ];

    const booleanOperators = [
      { value: 'is_true', label: 'Is True' },
      { value: 'is_false', label: 'Is False' },
    ];

    switch (fieldType) {
      case 'number':
        return [...commonOperators, ...numericOperators];
      case 'string':
        return [...commonOperators, ...stringOperators];
      case 'boolean':
        return [...commonOperators, ...booleanOperators];
      case 'array':
        return [
          { value: 'contains', label: 'Contains' },
          { value: 'not_contains', label: 'Does Not Contain' },
          { value: 'is_null', label: 'Is Empty' },
          { value: 'is_not_null', label: 'Is Not Empty' },
        ];
      default:
        return commonOperators;
    }
  }

  private getSampleValue(type: string): unknown {
    switch (type) {
      case 'number':
        return 720;
      case 'boolean':
        return true;
      case 'string':
        return 'example';
      case 'array':
        return ['item1', 'item2'];
      default:
        return null;
    }
  }
}
