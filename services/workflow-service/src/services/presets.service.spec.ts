import { NotFoundException } from '@nestjs/common';
import { PresetsService } from './presets.service';

describe('PresetsService', () => {
  let service: PresetsService;

  beforeEach(() => {
    service = new PresetsService();
  });

  // ---------------------------------------------------------------------------
  // getAllPresets
  // ---------------------------------------------------------------------------
  describe('getAllPresets', () => {
    it('should return all preset rules', () => {
      const presets = service.getAllPresets();

      expect(presets.length).toBeGreaterThan(0);
      expect(presets[0]).toHaveProperty('id');
      expect(presets[0]).toHaveProperty('name');
      expect(presets[0]).toHaveProperty('conditions');
      expect(presets[0]).toHaveProperty('action');
    });
  });

  // ---------------------------------------------------------------------------
  // getPresetsByCategory
  // ---------------------------------------------------------------------------
  describe('getPresetsByCategory', () => {
    it('should return presets filtered by category', () => {
      const creditPresets = service.getPresetsByCategory('credit');

      expect(creditPresets.length).toBeGreaterThan(0);
      creditPresets.forEach(preset => {
        expect(preset.category).toBe('credit');
      });
    });

    it('should return empty array for non-existent category', () => {
      const result = service.getPresetsByCategory('nonexistent');

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // getPreset
  // ---------------------------------------------------------------------------
  describe('getPreset', () => {
    it('should return preset when found by id', () => {
      const preset = service.getPreset('credit_score_minimum');

      expect(preset.id).toBe('credit_score_minimum');
      expect(preset.name).toBe('Minimum Credit Score');
      expect(preset.category).toBe('credit');
    });

    it('should throw NotFoundException when preset not found', () => {
      expect(() => service.getPreset('nonexistent'))
        .toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // getCategories
  // ---------------------------------------------------------------------------
  describe('getCategories', () => {
    it('should return unique category list', () => {
      const categories = service.getCategories();

      expect(categories).toContain('credit');
      expect(categories).toContain('aml');
      expect(categories).toContain('identity');
      expect(categories).toContain('combined');
      // Ensure uniqueness
      const unique = new Set(categories);
      expect(unique.size).toBe(categories.length);
    });
  });
});
