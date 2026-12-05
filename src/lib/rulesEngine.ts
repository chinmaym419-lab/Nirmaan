export type Severity = 'High' | 'Medium' | 'Low';
export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'not_found';

export interface SplitClause {
  clauseNo: string;
  heading: string;
  text: string;
  page: number;
}

export interface ExtractedTermInput {
  key: string;
  value: string | null;
  unit?: string | null;
  sourceQuote?: string;
  page?: number;
  confidence: ConfidenceLevel;
}

export interface RuleRiskFinding {
  ruleId: string;
  clauseNo: string | null;
  category: string;
  title: string;
  severity: Severity;
  why: string;
  quotedText: string;
  topic: string;
  confidence: 'high' | 'medium' | 'low';
}

export const REQUIRED_TERM_KEYS = [
  'monthly_rent',
  'security_deposit',
  'lock_in_period',
  'maintenance_charges',
  'notice_period_tenant',
  'notice_period_landlord',
  'early_exit_terms',
  'rent_increase',
  'start_date',
  'end_date',
  'deposit_refund_terms',
] as const;

export type TermKey = (typeof REQUIRED_TERM_KEYS)[number];

/**
 * Masks sensitive personal identifiers before sending agreement text to an LLM.
 * Covers Indian mobile/phone numbers, 12-digit Aadhaar-like numbers, PAN, and bank account numbers.
 */
export function maskPII(text: string): string {
  let masked = text;
  // PAN format: 5 uppercase letters, 4 digits, 1 uppercase letter
  masked = masked.replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, '[PAN_REDACTED]');
  // Aadhaar-like 12 digits (spaced, hyphenated, or contiguous)
  masked = masked.replace(
    /(?<!\d)(?:\d{4}[\s-]\d{4}[\s-]\d{4}|\d{12})(?!\d)/g,
    '[AADHAAR_REDACTED]',
  );
  // Bank account numbers (11 to 18 contiguous digits, after Aadhaar check)
  masked = masked.replace(/(?<!\d)\d{11,18}(?!\d)/g, '[BANK_ACCOUNT_REDACTED]');
  // Indian phone numbers (+91 or 0 prefix or standalone 10-digit mobile starting with 6-9)
  masked = masked.replace(
    /(?:\+91[\s-]?|0)?(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)/g,
    '[PHONE_REDACTED]',
  );
  return masked;
}

/**
 * Splits normalized agreement text into numbered clauses with page numbers.
 * Falls back to paragraph splitting if numbering is not detected.
 */
export function splitIntoClauses(rawText: string): SplitClause[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Track page markers like --- Page 2 --- or [Page 2]
  const lines = normalized.split('\n');
  let currentPage = 1;
  const pageTaggedLines: Array<{ page: number; line: string }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const pageMatch = line.match(/^(?:---\s*)?\[?Page\s+(\d+)\]?(?:\s*---)?$/i);
    if (pageMatch) {
      currentPage = Math.max(1, parseInt(pageMatch[1], 10));
      continue;
    }
    pageTaggedLines.push({ page: currentPage, line });
  }

  const clauseHeadingRegex =
    /^(?:Clause\s+)?(\d+(?:\.\d+)?)[.):]\s*(.+)$/i;

  const clauses: SplitClause[] = [];
  let active: {
    clauseNo: string;
    heading: string;
    lines: string[];
    page: number;
  } | null = null;

  for (const entry of pageTaggedLines) {
    if (!entry.line) {
      if (active) active.lines.push('');
      continue;
    }

    const match = entry.line.match(clauseHeadingRegex);
    if (match) {
      if (active) {
        clauses.push({
          clauseNo: active.clauseNo,
          heading: active.heading,
          text: active.lines.join('\n').trim(),
          page: active.page,
        });
      }
      const clauseNo = match[1];
      const rest = match[2].trim();
      const colonIdx = rest.indexOf(':');
      const dashIdx = rest.indexOf(' - ');
      let heading = `Clause ${clauseNo}`;
      if (colonIdx > 0 && colonIdx < 50) {
        heading = rest.slice(0, colonIdx).trim();
      } else if (dashIdx > 0 && dashIdx < 50) {
        heading = rest.slice(0, dashIdx).trim();
      }
      active = {
        clauseNo,
        heading,
        lines: [entry.line],
        page: entry.page,
      };
    } else if (active) {
      active.lines.push(entry.line);
    } else {
      // Preamble before Clause 1
      active = {
        clauseNo: '0',
        heading: 'Preamble & Parties',
        lines: [entry.line],
        page: entry.page,
      };
    }
  }

  if (active) {
    clauses.push({
      clauseNo: active.clauseNo,
      heading: active.heading,
      text: active.lines.join('\n').trim(),
      page: active.page,
    });
  }

  // Fallback to paragraph splitting if numbering produced <= 1 chunk on longer text
  if (clauses.length <= 1 && normalized.length > 220) {
    const paragraphs = normalized
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 15 && !/^(?:---\s*)?\[?Page\s+\d+\]?(?:\s*---)?$/i.test(p));

    if (paragraphs.length > 1) {
      return paragraphs.map((p, idx) => ({
        clauseNo: String(idx + 1),
        heading: `Section ${idx + 1}`,
        text: p,
        page: 1,
      }));
    }
  }

  return clauses;
}

function findMatchingClause(
  clauses: SplitClause[],
  pattern: RegExp,
): SplitClause | undefined {
  return clauses.find((c) => pattern.test(c.text));
}

function parseDaysOrMonthsToDays(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.toLowerCase();
  const monthMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:month|months|mo)/);
  if (monthMatch) return Math.round(parseFloat(monthMatch[1]) * 30);
  const dayMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:day|days)/);
  if (dayMatch) return Math.round(parseFloat(dayMatch[1]));
  return null;
}

/**
 * Deterministic 12-rule fairness check engine (Part 9).
 * Runs BEFORE AI analysis so every finding has an explainable, testable rule_id.
 */
export function runDeterministicRules(
  clauses: SplitClause[],
  terms: ExtractedTermInput[],
  fullText: string,
): RuleRiskFinding[] {
  const findings: RuleRiskFinding[] = [];
  const lowerFull = fullText.toLowerCase();
  const termMap = new Map(terms.map((t) => [t.key, t]));

  // Rule 1: Full or heavy deposit forfeiture on early exit or breach (High)
  const forfeiturePattern =
    /(?:forfeit(?:ure)?\s+of\s+(?:the\s+)?(?:entire|full|100%|complete)\s+(?:security\s+)?deposit|entire\s+(?:security\s+)?deposit\s+(?:shall\s+be|will\s+be|stands)\s+forfeited|forfeit\s+(?:the\s+)?(?:entire|whole|full)\s+deposit)/i;
  const c1 = findMatchingClause(clauses, forfeiturePattern);
  if (c1 || forfeiturePattern.test(fullText)) {
    findings.push({
      ruleId: 'RULE_01_DEPOSIT_FORFEITURE',
      clauseNo: c1?.clauseNo ?? null,
      category: 'Security Deposit',
      title: 'Full security deposit forfeiture on early exit',
      severity: 'High',
      why: 'Forfeiting the entire security deposit regardless of actual loss or notice given may be unfair and leave you with significant financial loss if you must relocate.',
      quotedText: c1?.text ?? 'Early termination results in forfeiture of the entire security deposit.',
      topic: 'security_deposit',
      confidence: 'high',
    });
  }

  // Rule 2: Deposit refund timeline missing or open-ended (Medium)
  const openEndedRefundPattern =
    /(?:when\s+(?:the\s+)?landlord\s+is\s+satisfied|at\s+(?:the\s+)?landlord'?s?\s+(?:sole\s+)?discretion|in\s+due\s+course|after\s+vacating,\s+when\s+landlord)/i;
  const specificRefundDaysPattern =
    /(?:refund(?:ed)?|return(?:ed)?).{0,80}(?:\b\d+\s*(?:days?|working\s+days?|weeks?|month)\b|at\s+the\s+time\s+of\s+handing\s+over)/i;
  const c2 =
    findMatchingClause(clauses, openEndedRefundPattern) ||
    findMatchingClause(clauses, /deposit.{0,60}(?:refund|return|vacat)/i);
  const refundTerm = termMap.get('deposit_refund_terms');
  if (
    openEndedRefundPattern.test(fullText) ||
    (!specificRefundDaysPattern.test(fullText) &&
      (!refundTerm || !refundTerm.value || refundTerm.confidence === 'not_found'))
  ) {
    findings.push({
      ruleId: 'RULE_02_REFUND_TIMELINE',
      clauseNo: c2?.clauseNo ?? null,
      category: 'Deposit Refund',
      title: 'Missing or open-ended deposit refund timeline',
      severity: 'Medium',
      why: 'Without a fixed number of days (for example, 15 to 30 days after key handover), deposit refunds may be delayed indefinitely.',
      quotedText:
        c2?.text ??
        refundTerm?.sourceQuote ??
        'No fixed refund deadline is mentioned in the agreement.',
      topic: 'deposit_refund_timeline',
      confidence: openEndedRefundPattern.test(fullText) ? 'high' : 'medium',
    });
  }

  // Rule 3: Deductions not itemised or not limited to damage/unpaid dues (High)
  const blanketDeductionPattern =
    /(?:deduct\s+any\s+amount|painting\s+(?:and\s+cleaning\s+)?charges?\s+of\s+(?:one|1|two|2)\s+month|sole\s+discretion.{0,50}deduct|without\s+providing\s+(?:bills|receipts|itemis)|satisfied.{0,60}deduct|deduct.{0,40}deemed\s+fit)/i;
  const hasItemisedReceiptGuarantee =
    /(?:itemis(?:ed|e)|actual\s+bills?|receipts?|invoice).{0,60}(?:deduct|damage|dues)/i.test(
      fullText,
    );
  const c3 =
    findMatchingClause(clauses, blanketDeductionPattern) ||
    findMatchingClause(clauses, /deduct(?:ion)?s?.{0,60}(?:deposit|damage|paint)/i);
  if (blanketDeductionPattern.test(fullText) || (c3 && !hasItemisedReceiptGuarantee)) {
    findings.push({
      ruleId: 'RULE_03_UNITEMISED_DEDUCTIONS',
      clauseNo: c3?.clauseNo ?? null,
      category: 'Deposit Deductions',
      title: 'Deposit deductions not limited to itemised actual costs',
      severity: 'High',
      why: 'Broad or subjective deduction language without requiring bills or excluding normal wear and tear may allow arbitrary deductions from your deposit.',
      quotedText:
        c3?.text ??
        'Deduction terms do not require itemised bills or exclude normal wear and tear.',
      topic: 'security_deposit',
      confidence: blanketDeductionPattern.test(fullText) ? 'high' : 'medium',
    });
  }

  // Rule 4: Lock-in applies only to tenant or longer than 12 months without reciprocal landlord commitment (Medium)
  const lockInClause = findMatchingClause(clauses, /lock[\s-]?in/i);
  const lockInTerm = termMap.get('lock_in_period');
  const lockInText = `${lockInClause?.text ?? ''} ${lockInTerm?.value ?? ''}`;
  const lockInMonthsMatch = lockInText.match(/(\d+)\s*months?/i);
  const lockInMonths = lockInMonthsMatch ? parseInt(lockInMonthsMatch[1], 10) : 0;
  const tenantOnlyLockIn =
    /lock[\s-]?in/i.test(lockInText) &&
    /(?:for\s+the\s+tenant|tenant\s+shall\s+not\s+vacate|applicable\s+to\s+(?:the\s+)?tenant)/i.test(
      lockInText,
    ) &&
    !/(?:both\s+parties|mutual|neither\s+party|landlord\s+and\s+tenant\s+shall\s+not)/i.test(
      lockInText,
    );
  if (tenantOnlyLockIn || lockInMonths > 12) {
    findings.push({
      ruleId: 'RULE_04_LOCK_IN_ONE_SIDED',
      clauseNo: lockInClause?.clauseNo ?? null,
      category: 'Lock-in Period',
      title: 'One-sided or lengthy lock-in period',
      severity: 'Medium',
      why: 'This lock-in period appears to bind only the tenant (or extends beyond 12 months) without a matching commitment from the landlord not to evict during that period.',
      quotedText:
        lockInClause?.text ??
        lockInTerm?.sourceQuote ??
        'Lock-in period applies only to the tenant.',
      topic: 'lock_in',
      confidence: 'high',
    });
  }

  // Rule 5: Notice period asymmetric or very short landlord termination notice (High)
  const noticeClause = findMatchingClause(clauses, /notice\s+period|prior\s+written\s+notice|days?'?\s+notice/i);
  const tenantNoticeDays = parseDaysOrMonthsToDays(
    termMap.get('notice_period_tenant')?.value,
  );
  const landlordNoticeDays = parseDaysOrMonthsToDays(
    termMap.get('notice_period_landlord')?.value,
  );
  const regexTenantMatch = fullText.match(
    /tenant.{0,60}?(\d+)\s*(months?|days?)\s*(?:prior\s+)?(?:written\s+)?notice/i,
  );
  const regexLandlordMatch = fullText.match(
    /landlord.{0,60}?(\d+)\s*(months?|days?)\s*(?:prior\s+)?(?:written\s+)?notice/i,
  );
  const inferredTenantDays =
    tenantNoticeDays ??
    (regexTenantMatch
      ? parseDaysOrMonthsToDays(`${regexTenantMatch[1]} ${regexTenantMatch[2]}`)
      : null);
  const inferredLandlordDays =
    landlordNoticeDays ??
    (regexLandlordMatch
      ? parseDaysOrMonthsToDays(`${regexLandlordMatch[1]} ${regexLandlordMatch[2]}`)
      : null);

  if (
    (inferredTenantDays !== null &&
      inferredLandlordDays !== null &&
      inferredTenantDays > inferredLandlordDays) ||
    (inferredLandlordDays !== null && inferredLandlordDays < 30)
  ) {
    findings.push({
      ruleId: 'RULE_05_ASYMMETRIC_NOTICE',
      clauseNo: noticeClause?.clauseNo ?? null,
      category: 'Notice Period',
      title: 'Unequal notice period favoring the landlord',
      severity: 'High',
      why: 'Requiring a much longer notice period from the tenant than from the landlord—or giving the landlord very short notice to end the tenancy—may leave you scrambling to find a new home.',
      quotedText:
        noticeClause?.text ??
        `Tenant notice: ${termMap.get('notice_period_tenant')?.value ?? 'longer'} vs Landlord notice: ${termMap.get('notice_period_landlord')?.value ?? 'shorter'}.`,
      topic: 'notice_period',
      confidence: 'high',
    });
  }

  // Rule 6: Rent increase unilateral, unspecified or uncapped (Medium)
  const rentIncreasePattern =
    /(?:revise\s+(?:the\s+)?rent\s+at\s+any\s+time|increase\s+(?:the\s+)?rent\s+at\s+(?:his|her|their|landlord'?s?)\s+(?:sole\s+)?discretion|rent\s+(?:may|shall)\s+be\s+(?:revised|increased)\s+(?:as\s+decided|at\s+any\s+time|without\s+prior))/i;
  const c6 = findMatchingClause(clauses, rentIncreasePattern);
  if (c6 || rentIncreasePattern.test(fullText)) {
    findings.push({
      ruleId: 'RULE_06_UNILATERAL_RENT_INCREASE',
      clauseNo: c6?.clauseNo ?? null,
      category: 'Rent Escalation',
      title: 'Unilateral or uncapped rent increase',
      severity: 'Medium',
      why: 'Allowing the landlord to revise rent at any time without a fixed annual percentage cap or renewal date creates unpredictable housing costs.',
      quotedText: c6?.text ?? 'Landlord may revise rent at any time.',
      topic: 'rent_increase',
      confidence: 'high',
    });
  }

  // Rule 7: Maintenance charges undefined or open-ended (Medium)
  const openMaintPattern =
    /(?:maintenance.{0,160}(?:as\s+(?:specified|decided|determined)\s+by\s+(?:the\s+)?landlord|from\s+time\s+to\s+time|as\s+applicable\s+without\s+limit))/i;
  const openMaintValuePattern =
    /(?:as\s+(?:specified|decided|determined)|from\s+time\s+to\s+time|unspecified)/i;
  const maintTerm = termMap.get('maintenance_charges');
  const c7 = findMatchingClause(clauses, /maintenance/i);
  if (
    openMaintPattern.test(fullText) ||
    !maintTerm ||
    !maintTerm.value ||
    maintTerm.confidence === 'not_found' ||
    openMaintValuePattern.test(maintTerm.value)
  ) {
    findings.push({
      ruleId: 'RULE_07_UNDEFINED_MAINTENANCE',
      clauseNo: c7?.clauseNo ?? null,
      category: 'Maintenance Charges',
      title: 'Undefined or open-ended maintenance charges',
      severity: 'Medium',
      why: 'Leaving maintenance charges unspecified or "as decided by the landlord" may lead to unexpected monthly add-ons that were not agreed upfront.',
      quotedText:
        c7?.text ??
        maintTerm?.sourceQuote ??
        'Maintenance charges are not clearly stated with a fixed amount or society receipt basis.',
      topic: 'maintenance',
      confidence: openMaintPattern.test(fullText) ? 'high' : 'medium',
    });
  }

  // Rule 8: Landlord entry without notice (Medium)
  const noNoticeEntryPattern =
    /(?:enter\s+(?:the\s+)?(?:premises|flat|house|property)\s+(?:at\s+)?any\s+time|inspect.{0,40}(?:at\s+any\s+time|without\s+(?:prior\s+)?notice))/i;
  const c8 = findMatchingClause(clauses, noNoticeEntryPattern);
  if (c8 || noNoticeEntryPattern.test(fullText)) {
    findings.push({
      ruleId: 'RULE_08_NO_NOTICE_ENTRY',
      clauseNo: c8?.clauseNo ?? null,
      category: 'Privacy & Entry',
      title: 'Landlord right to enter premises without prior notice',
      severity: 'Medium',
      why: 'Allowing entry "at any time" without reasonable advance notice (such as 24 hours except in emergencies) may affect your quiet enjoyment and privacy.',
      quotedText: c8?.text ?? 'Landlord may enter the premises at any time.',
      topic: 'landlord_entry',
      confidence: 'high',
    });
  }

  // Rule 9: Tenant responsible for major structural repairs (Medium)
  const structuralPattern =
    /(?:tenant.{0,60}(?:all\s+repairs\s+including\s+structural|major\s+(?:and\s+minor\s+)?structural\s+repairs|structural\s+(?:and\s+external\s+)?repairs))/i;
  const c9 = findMatchingClause(clauses, structuralPattern);
  if (c9 || structuralPattern.test(fullText)) {
    findings.push({
      ruleId: 'RULE_09_STRUCTURAL_REPAIRS',
      clauseNo: c9?.clauseNo ?? null,
      category: 'Repairs & Upkeep',
      title: 'Tenant made responsible for major structural repairs',
      severity: 'Medium',
      why: 'Tenants normally handle day-to-day minor upkeep, while major structural, roof, or concealed plumbing repairs are typically the owner’s responsibility.',
      quotedText:
        c9?.text ?? 'Tenant is responsible for major or structural repairs.',
      topic: 'maintenance',
      confidence: 'high',
    });
  }

  // Rule 10: Missing key terms (no rent due date, no deposit amount, no end date) (Medium)
  const missingLabels: string[] = [];
  if (!termMap.get('monthly_rent')?.value) missingLabels.push('monthly rent');
  if (!termMap.get('security_deposit')?.value) missingLabels.push('security deposit');
  if (!termMap.get('end_date')?.value) missingLabels.push('agreement end date');
  const hasDueDate = /(?:due\s+(?:on|by)|payable\s+(?:on|by|before)|every\s+month\s+by\s+the\s+\d+)/i.test(
    fullText,
  );
  if (!hasDueDate) missingLabels.push('rent due date');

  if (missingLabels.length > 0 && fullText.length >= 100) {
    findings.push({
      ruleId: 'RULE_10_MISSING_KEY_TERMS',
      clauseNo: null,
      category: 'Missing Key Terms',
      title: `Key terms not clearly stated (${missingLabels.join(', ')})`,
      severity: 'Medium',
      why: `Leaving essential items like ${missingLabels.join(', ')} unstated in writing can cause avoidable disputes later.`,
      quotedText: `Not clearly stated in the agreement text: ${missingLabels.join(', ')}.`,
      topic: 'general',
      confidence: 'medium',
    });
  }

  // Rule 11: Penalty or fine clauses without a stated amount or basis (Medium)
  const vaguePenaltyPattern =
    /(?:penalty|fine|liquidated\s+damages).{0,60}(?:as\s+decided|at\s+(?:the\s+)?landlord'?s?\s+discretion|heavy\s+penalty|appropriate\s+fine|penalty\s+as\s+deemed)/i;
  const c11 = findMatchingClause(clauses, vaguePenaltyPattern);
  if (c11 || vaguePenaltyPattern.test(fullText)) {
    findings.push({
      ruleId: 'RULE_11_VAGUE_PENALTY',
      clauseNo: c11?.clauseNo ?? null,
      category: 'Penalties & Fines',
      title: 'Penalty or fine without a stated amount or basis',
      severity: 'Medium',
      why: 'Open-ended penalty clauses without a fixed cap or clear calculation basis may expose you to arbitrary extra charges.',
      quotedText:
        c11?.text ?? 'Agreement includes a penalty clause without a fixed cap or basis.',
      topic: 'general',
      confidence: 'medium',
    });
  }

  // Rule 12: Agreement unsigned, unstamped or unregistered indications (Low; informational)
  const unsignedHint =
    /(?:draft|unsigned|not\s+registered|unregistered|stamp\s+paper\s+not\s+attached|signature:\s*_+\s*$)/i.test(
      lowerFull,
    ) || !/(?:signed|witness|stamp\s+duty|executed\s+on)/i.test(lowerFull);
  if (unsignedHint && fullText.length >= 100) {
    findings.push({
      ruleId: 'RULE_12_UNSIGNED_UNSTAMPED',
      clauseNo: null,
      category: 'Execution & Formalities',
      title: 'Draft or execution details to confirm before signing',
      severity: 'Low',
      why: 'This document does not clearly show final signatures, witness lines, or stamp/registration details. Confirm how the final copy will be executed and keep a signed copy for your records.',
      quotedText: 'Informational check: verify signatures, witnesses, and execution format before paying the deposit.',
      topic: 'general',
      confidence: 'low',
    });
  }

  return findings;
}

const SEVERITY_ORDER: Severity[] = ['Low', 'Medium', 'High'];

/**
 * Allows AI to adjust deterministic rule severity by at most one level.
 */
export function clampSeverityAdjustment(
  ruleSeverity: Severity,
  aiProposed: Severity,
): Severity {
  const baseIdx = SEVERITY_ORDER.indexOf(ruleSeverity);
  const targetIdx = SEVERITY_ORDER.indexOf(aiProposed);
  if (baseIdx === -1 || targetIdx === -1) return ruleSeverity;
  const delta = targetIdx - baseIdx;
  if (Math.abs(delta) <= 1) return aiProposed;
  return SEVERITY_ORDER[baseIdx + Math.sign(delta)];
}

/**
 * Cosine similarity between two numeric embedding vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Validates dates and positive financial amounts (Part 12).
 */
export function validateRentPlanInput(input: {
  monthlyRent: number;
  securityDeposit?: number;
  startDate?: string;
  endDate?: string;
  dueDay?: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Number.isFinite(input.monthlyRent) || input.monthlyRent <= 0) {
    errors.push('Monthly rent must be a positive number.');
  }
  if (
    input.securityDeposit !== undefined &&
    (!Number.isFinite(input.securityDeposit) || input.securityDeposit < 0)
  ) {
    errors.push('Security deposit must be zero or a positive number.');
  }
  if (input.dueDay !== undefined && (input.dueDay < 1 || input.dueDay > 31)) {
    errors.push('Rent due day must be between 1 and 31.');
  }
  if (input.startDate && input.endDate) {
    const start = Date.parse(input.startDate);
    const end = Date.parse(input.endDate);
    if (Number.isNaN(start) || Number.isNaN(end)) {
      errors.push('Start date and end date must be valid dates.');
    } else if (end <= start) {
      errors.push('End date must be after the start date.');
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Builds practical pre-signing questions for the landlord based on missing or risky terms.
 */
export function generatePreSigningChecklist(
  terms: Array<{ key: string; value: string | null; confidence: string }>,
  risks: Array<{ ruleId: string; title: string; severity: string }>,
): Array<{ id: string; question: string; reason: string; priority: Severity }> {
  const items: Array<{ id: string; question: string; reason: string; priority: Severity }> = [];
  const seen = new Set<string>();

  const add = (id: string, question: string, reason: string, priority: Severity) => {
    if (seen.has(id)) return;
    seen.add(id);
    items.push({ id, question, reason, priority });
  };

  for (const r of risks) {
    if (r.ruleId === 'RULE_01_DEPOSIT_FORFEITURE') {
      add(
        'q_forfeit',
        'If I need to move out early due to a job transfer or emergency, can we replace full deposit forfeiture with a clear notice period or pro-rata adjustment?',
        'Current clause forfeits the entire security deposit.',
        'High',
      );
    } else if (r.ruleId === 'RULE_02_REFUND_TIMELINE') {
      add(
        'q_refund_time',
        'Can we write a specific refund deadline (such as within 15 or 30 days of handing back keys) into the agreement?',
        'Refund timing is currently open-ended.',
        'Medium',
      );
    } else if (r.ruleId === 'RULE_03_UNITEMISED_DEDUCTIONS') {
      add(
        'q_deductions',
        'Will all deposit deductions be supported by actual repair bills, excluding normal wear and tear?',
        'Deduction criteria are not itemised.',
        'High',
      );
    } else if (r.ruleId === 'RULE_04_LOCK_IN_ONE_SIDED') {
      add(
        'q_lockin',
        'Can the lock-in period apply mutually to both tenant and landlord (or be shortened to 6 months)?',
        'Lock-in currently restricts only the tenant.',
        'Medium',
      );
    } else if (r.ruleId === 'RULE_05_ASYMMETRIC_NOTICE') {
      add(
        'q_notice',
        'Can we keep the same notice period (for example, 1 or 2 months) for both tenant and landlord?',
        'Notice period is unequal between parties.',
        'High',
      );
    } else if (r.ruleId === 'RULE_06_UNILATERAL_RENT_INCREASE') {
      add(
        'q_rent_hike',
        'Can we state that rent stays fixed during the agreement term and specify a clear annual renewal cap?',
        'Rent increase wording is uncapped.',
        'Medium',
      );
    } else if (r.ruleId === 'RULE_07_UNDEFINED_MAINTENANCE') {
      add(
        'q_maint',
        'What exact monthly maintenance amount is payable, and does it include society/water/common-area charges?',
        'Maintenance charges are open-ended.',
        'Medium',
      );
    } else if (r.ruleId === 'RULE_08_NO_NOTICE_ENTRY') {
      add(
        'q_entry',
        'Can we add 24 hours advance notice for routine visits or inspections, except in urgent emergencies?',
        'Current clause permits entry at any time.',
        'Medium',
      );
    } else if (r.ruleId === 'RULE_09_STRUCTURAL_REPAIRS') {
      add(
        'q_structural',
        'Can we clarify that major structural, seepage, and concealed plumbing repairs remain the owner’s responsibility?',
        'Agreement shifts major repairs to tenant.',
        'Medium',
      );
    }
  }

  for (const t of terms) {
    if (!t.value || t.confidence === 'not_found') {
      if (t.key === 'maintenance_charges') {
        add(
          'q_maint_missing',
          'Who pays monthly society maintenance and utility bills, and what is the current monthly amount?',
          'Maintenance charges were not mentioned.',
          'Medium',
        );
      } else if (t.key === 'deposit_refund_terms') {
        add(
          'q_refund_missing',
          'How and when will the security deposit be returned (bank transfer/UPI) when I vacate?',
          'Deposit refund process was not mentioned.',
          'Medium',
        );
      }
    }
  }

  add(
    'q_receipts',
    'Will you provide monthly rent receipts (and PAN details if needed for HRA records) once rent is paid?',
    'Useful for clear payment records and tax documentation.',
    'Low',
  );

  return items;
}
