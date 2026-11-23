import { CONSENT_VERSION, consentStatement } from '@ustaad/shared';

export type ConsentInput = { consent: unknown; statementVersion?: unknown; statementText?: unknown };

/**
 * Consent is valid only if the box was ticked AND the statement shown to the user is exactly the current
 * versioned text for this teacher and flow (self vs on-behalf).
 */
export function validateConsent(input: ConsentInput, teacherName: string, onBehalf: boolean): { ok: true; text: string } | { ok: false; reason: string } {
  const ticked = input.consent === true || input.consent === 'true';
  if (!ticked) return { ok: false, reason: 'Consent is required before uploading a photo or voice.' };
  if (input.statementVersion !== CONSENT_VERSION) return { ok: false, reason: 'The consent statement is out of date. Please reload the page.' };
  const expected = consentStatement(teacherName, onBehalf);
  if (typeof input.statementText !== 'string' || input.statementText.trim() !== expected) {
    return { ok: false, reason: 'The consent statement does not match. Please reload the page.' };
  }
  return { ok: true, text: expected };
}
