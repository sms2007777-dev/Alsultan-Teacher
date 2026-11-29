import { describe, it, expect } from 'vitest';
import { normalizeWhatsAppPhone, displayPhone, whatsAppLink, renderCommunicationTemplate, missingTemplateFields, nextQueuedMessage, mayTransitionMessage } from './communication';
describe('manual WhatsApp communication rules', () => {
  it('converts Saudi 05 mobiles to 9665 and strips spaces and symbols', () => { expect(normalizeWhatsAppPhone('05 5123-4567')).toBe('966551234567'); });
  it('accepts international and Arabic-digit versions of the same mobile', () => { expect(normalizeWhatsAppPhone('+966 55 123 4567')).toBe('966551234567'); expect(normalizeWhatsAppPhone('٠٠٩٦٦٥٥١٢٣٤٥٦٧')).toBe('966551234567'); });
  it('rejects incomplete and invalid Saudi mobile numbers', () => { expect(normalizeWhatsAppPhone('055123')).toBeNull(); expect(normalizeWhatsAppPhone('966451234567')).toBeNull(); expect(normalizeWhatsAppPhone('')).toBeNull(); });
  it('encodes the message in a manual click-to-chat link', () => { const text = 'تقرير الطالب\n١ & ٢'; expect(whatsAppLink('0551234567', text)).toBe(`https://wa.me/966551234567?text=${encodeURIComponent(text)}`); });
  it('opens WhatsApp Web directly on a computer', () => { expect(whatsAppLink('0551234567', 'مرحبا', '966', true)).toBe(`https://web.whatsapp.com/send?phone=966551234567&text=${encodeURIComponent('مرحبا')}`); });
  it('shows Saudi numbers starting with 05', () => { expect(displayPhone('966551234567')).toBe('0551234567'); expect(displayPhone('0551234567')).toBe('0551234567'); });
  it('does not create a link for a missing recipient phone', () => { expect(() => whatsAppLink('', 'تقرير')).toThrow(); });
  it('does not silently send unresolved template data', () => { const message = renderCommunicationTemplate('{اسم_المعلم} {الحصة}', { اسم_المعلم: 'أحمد' }); expect(missingTemplateFields(message)).toEqual(['الحصة']); });
  it('opens only the next queued recipient and preserves opened and skipped entries on resume', () => { expect(nextQueuedMessage([{ sequence: 1, status: 'opened' }, { sequence: 3, status: 'queued' }, { sequence: 2, status: 'skipped' }])?.sequence).toBe(3); });
  it('opening WhatsApp is not confirmation of sending', () => { expect(mayTransitionMessage('queued', 'confirmed')).toBe(false); expect(mayTransitionMessage('queued', 'opened')).toBe(true); expect(mayTransitionMessage('opened', 'confirmed')).toBe(true); });
});
