import { describe, it, expect } from 'vitest';
import { getLanguageName, detectLanguageFromText } from './languageUtils';

describe('languageUtils', () => {
  describe('getLanguageName', () => {
    it('resolves exact and base language codes', () => {
      expect(getLanguageName('en-IN')).toBe('English');
      expect(getLanguageName('hi')).toBe('Hindi');
      expect(getLanguageName('  TA-in ')).toBe('Tamil');
    });

    it('handles special and missing values', () => {
      expect(getLanguageName(undefined)).toBe('Unknown');
      expect(getLanguageName('auto')).toBe('Auto');
      expect(getLanguageName('unknown')).toBe('Auto');
      expect(getLanguageName('zz-ZZ')).toBe('zz-ZZ');
    });
  });

  describe('detectLanguageFromText', () => {
    it('returns auto for empty or whitespace strings', () => {
      expect(detectLanguageFromText('')).toBe('auto');
      expect(detectLanguageFromText('   ')).toBe('auto');
    });

    it('distinguishes Hindi and Marathi in Devanagari script', () => {
      expect(detectLanguageFromText('धान की खेती कैसे करें')).toBe('hi-IN');
      expect(detectLanguageFromText('पावसाळा कधी सुरू होईल')).toBe('mr-IN');
      expect(detectLanguageFromText('नमस्कार', 'mr-IN')).toBe('mr-IN');
    });

    it('detects Indic scripts and English accurately', () => {
      expect(detectLanguageFromText('ধান চাষ')).toBe('bn-IN');
      expect(detectLanguageFromText('অসমীয়া ৰাজ্য')).toBe('as-IN');
      expect(detectLanguageFromText('অসমীয়া', 'as-IN')).toBe('as-IN');
      expect(detectLanguageFromText('ਕਣਕ ਦੀ ਖੇਤੀ')).toBe('pa-IN');
      expect(detectLanguageFromText('કપાસ')).toBe('gu-IN');
      expect(detectLanguageFromText('ଧାନ')).toBe('od-IN');
      expect(detectLanguageFromText('நெல்')).toBe('ta-IN');
      expect(detectLanguageFromText('వరి')).toBe('te-IN');
      expect(detectLanguageFromText('ಭತ್ತ')).toBe('kn-IN');
      expect(detectLanguageFromText('നെല്ല്')).toBe('ml-IN');
      expect(detectLanguageFromText('گندم کی کاشت')).toBe('ur-IN');
      expect(detectLanguageFromText('Wheat crop pest advisory')).toBe('en-IN');
    });
  });
});
