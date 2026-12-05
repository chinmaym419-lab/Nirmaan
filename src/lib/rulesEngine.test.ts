import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskPII,
  splitIntoClauses,
  runDeterministicRules,
  clampSeverityAdjustment,
  cosineSimilarity,
  validateRentPlanInput,
  generatePreSigningChecklist,
} from './rulesEngine';
import { SAMPLE_AGREEMENT_TEXT, SAMPLE_EXTRACTED_TERMS } from './sampleData';

test('maskPII redacts Indian phone numbers, Aadhaar, PAN, and bank account numbers', () => {
  const input =
    'Contact Rajesh on +91 98765 43210 or 9123456789. PAN: ABCDE1234F. Aadhaar: 1234 5678 9012. Account: 12345678901234.';
  const masked = maskPII(input);
  assert.ok(!masked.includes('98765 43210'), 'phone with +91 should be masked');
  assert.ok(!masked.includes('9123456789'), '10-digit mobile should be masked');
  assert.ok(!masked.includes('ABCDE1234F'), 'PAN should be masked');
  assert.ok(!masked.includes('1234 5678 9012'), 'Aadhaar should be masked');
  assert.ok(!masked.includes('12345678901234'), 'Bank account should be masked');
  assert.ok(masked.includes('[PAN_REDACTED]'));
  assert.ok(masked.includes('[AADHAAR_REDACTED]'));
  assert.ok(masked.includes('[PHONE_REDACTED]'));
  assert.ok(masked.includes('[BANK_ACCOUNT_REDACTED]'));
});

test('splitIntoClauses parses numbered clauses and page markers accurately', () => {
  const clauses = splitIntoClauses(SAMPLE_AGREEMENT_TEXT);
  assert.ok(clauses.length >= 10, `expected >= 10 clauses, got ${clauses.length}`);
  const clause6 = clauses.find((c) => c.clauseNo === '6');
  assert.ok(clause6, 'Clause 6 should exist');
  assert.equal(clause6?.page, 2, 'Clause 6 should be tracked on page 2');
});

test('runDeterministicRules detects at least 6 risks with at least 2 High on sample agreement', () => {
  const clauses = splitIntoClauses(SAMPLE_AGREEMENT_TEXT);
  const risks = runDeterministicRules(
    clauses,
    SAMPLE_EXTRACTED_TERMS,
    SAMPLE_AGREEMENT_TEXT,
  );
  const highRisks = risks.filter((r) => r.severity === 'High');
  assert.ok(risks.length >= 6, `expected >= 6 risks, got ${risks.length}`);
  assert.ok(highRisks.length >= 2, `expected >= 2 High risks, got ${highRisks.length}`);
  const ruleIds = new Set(risks.map((r) => r.ruleId));
  assert.ok(ruleIds.has('RULE_01_DEPOSIT_FORFEITURE'));
  assert.ok(ruleIds.has('RULE_02_REFUND_TIMELINE'));
  assert.ok(ruleIds.has('RULE_03_UNITEMISED_DEDUCTIONS'));
  assert.ok(ruleIds.has('RULE_04_LOCK_IN_ONE_SIDED'));
  assert.ok(ruleIds.has('RULE_05_ASYMMETRIC_NOTICE'));
  assert.ok(ruleIds.has('RULE_06_UNILATERAL_RENT_INCREASE'));
  assert.ok(ruleIds.has('RULE_07_UNDEFINED_MAINTENANCE'));
  assert.ok(ruleIds.has('RULE_08_NO_NOTICE_ENTRY'));
  assert.ok(ruleIds.has('RULE_09_STRUCTURAL_REPAIRS'));
  assert.ok(ruleIds.has('RULE_11_VAGUE_PENALTY'));
});

test('clampSeverityAdjustment limits AI severity change to at most one level', () => {
  assert.equal(clampSeverityAdjustment('High', 'Low'), 'Medium');
  assert.equal(clampSeverityAdjustment('Low', 'High'), 'Medium');
  assert.equal(clampSeverityAdjustment('Medium', 'High'), 'High');
  assert.equal(clampSeverityAdjustment('High', 'High'), 'High');
});

test('cosineSimilarity ranks identical vectors highest and orthogonal vectors at zero', () => {
  assert.equal(Math.round(cosineSimilarity([1, 0, 0], [1, 0, 0]) * 1000), 1000);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
  assert.ok(cosineSimilarity([1, 2], [2, 4]) > 0.999);
});

test('validateRentPlanInput catches negative rent and invalid date order', () => {
  const bad = validateRentPlanInput({
    monthlyRent: -500,
    securityDeposit: -10,
    startDate: '2026-06-01',
    endDate: '2026-05-01',
    dueDay: 35,
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);

  const ok = validateRentPlanInput({
    monthlyRent: 12000,
    securityDeposit: 50000,
    startDate: '2026-06-01',
    endDate: '2027-04-30',
    dueDay: 5,
  });
  assert.equal(ok.valid, true);
});

test('generatePreSigningChecklist produces landlord questions from risks', () => {
  const clauses = splitIntoClauses(SAMPLE_AGREEMENT_TEXT);
  const risks = runDeterministicRules(
    clauses,
    SAMPLE_EXTRACTED_TERMS,
    SAMPLE_AGREEMENT_TEXT,
  );
  const checklist = generatePreSigningChecklist(SAMPLE_EXTRACTED_TERMS, risks);
  assert.ok(checklist.length >= 5);
  assert.ok(checklist.some((q) => q.priority === 'High'));
});

test('Agent JSON parsers safely coerce zero/null pages, null quotes, numeric values, and fenced JSON', async () => {
  const {
    safeParseJson,
    parseAgent1Output,
    parseAgent2Output,
    parseDocumentExtractionOutput,
    parseNegotiationOutput,
  } = await import('../server/geminiAgents.ts');

  const fenced = safeParseJson('```json\n{"terms":[{"key":"monthly_rent","value":12000,"unit":null,"source_quote":null,"page":0,"confidence":"HIGH"},{"key":"lock_in_period","value":null,"source_quote":null,"page":null,"confidence":"Not Found"}],"clauses":null}\n```');
  const a1 = parseAgent1Output(fenced);
  assert.equal(a1.terms[0].value, '12000');
  assert.equal(a1.terms[0].page, 1);
  assert.equal(a1.terms[0].source_quote, '');
  assert.equal(a1.terms[0].confidence, 'high');
  assert.equal(a1.terms[1].value, null);
  assert.equal(a1.terms[1].page, 1);
  assert.equal(a1.terms[1].confidence, 'not_found');
  assert.deepEqual(a1.clauses, []);

  const a2 = parseAgent2Output({
    risks: [
      {
        rule_id: 'RULE_01_DEPOSIT_FORFEITURE',
        clause_no: 4,
        category: 'Security Deposit',
        title: 'Full forfeiture',
        severity: 'high',
        why: 'May risk full deposit.',
        quoted_text: null,
        legal_check: null,
        confidence: 'HIGH',
      },
    ],
  });
  assert.equal(a2.risks[0].clause_no, '4');
  assert.equal(a2.risks[0].severity, 'High');
  assert.equal(a2.risks[0].quoted_text, '');
  assert.equal(a2.risks[0].legal_check.status, 'no_verified_source');

  const doc = parseDocumentExtractionOutput({ text: 'Hello', confidence: 92, pageCount: 0 });
  assert.equal(doc.confidence, 0.92);
  assert.equal(doc.pageCount, 1);

  const neg = parseNegotiationOutput({ alternative_clause: 'Fair clause', reason: null, message_text: 'Hi' });
  assert.equal(neg.reason, '');
});

test('i18n has 100% key parity across English, Kannada, and Hindi and localizes dynamic text', async () => {
  const { t, hasAllTranslations, localizeDynamicText, localizeState, getTranslationKeys } = await import('./i18n.ts');
  assert.ok(getTranslationKeys().length >= 200, 'should have comprehensive UI dictionary');
  assert.equal(hasAllTranslations('en'), true);
  assert.equal(hasAllTranslations('kn'), true, 'Kannada dictionary must match every English key');
  assert.equal(hasAllTranslations('hi'), true, 'Hindi dictionary must match every English key');
  assert.equal(t('kn', 'brandName'), 'ನೆಲೆ AI');
  assert.equal(t('hi', 'brandName'), 'नेले AI');
  assert.notEqual(t('kn', 'uploadPhotoBtn'), t('en', 'uploadPhotoBtn'));
  assert.notEqual(t('kn', 'tabCompare'), t('en', 'tabCompare'));
  assert.notEqual(localizeState('kn', 'Karnataka'), 'Karnataka');
  assert.notEqual(localizeDynamicText('kn', 'Living room'), 'Living room');
  assert.notEqual(
    localizeDynamicText('kn', 'Walls, paint condition, electrical switches & ceiling fan'),
    'Walls, paint condition, electrical switches & ceiling fan',
  );
  assert.notEqual(
    localizeDynamicText('kn', '3 high-risk clauses to review'),
    '3 high-risk clauses to review',
  );
  assert.notEqual(
    localizeDynamicText('kn', 'Monthly rent ₹12,000 due on day 5'),
    'Monthly rent ₹12,000 due on day 5',
  );
  assert.notEqual(localizeDynamicText('hi', 'Living room'), 'Living room');
});


