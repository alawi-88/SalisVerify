import { Controller, Get, Query } from '@nestjs/common';
import { FieldsService } from '../services/fields.service';

@Controller('fields')
export class FieldsController {
  constructor(private readonly fieldsService: FieldsService) {}

  /**
   * Get all available fields for rule building
   */
  @Get()
  async getAvailableFields(@Query('workflowId') workflowId?: string) {
    return this.fieldsService.getAvailableFields(workflowId);
  }

  /**
   * Get fields grouped by provider for UI display
   */
  @Get('grouped')
  async getFieldsGrouped() {
    return this.fieldsService.getFieldsGroupedByProvider();
  }

  /**
   * Get operators available for a specific field type
   */
  @Get('operators')
  async getOperators(@Query('type') fieldType: string = 'string') {
    return this.fieldsService.getOperatorsForType(fieldType);
  }
}
