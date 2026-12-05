import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import {
  clampSeverityAdjustment,
  cosineSimilarity,
  maskPII,
  REQUIRED_TERM_KEYS,
  type ExtractedTermInput,
  type RuleRiskFinding,
  type Severity,
  type SplitClause,
} from '../lib/rulesEngine.ts';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Live API (gemini-4-live)
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MODEL_GENERAL = 'gemini-4-hydrogen';
const MODEL_FAST = 'gemini-3.1-flash-lite';
const MODEL_EMBED = 'gemini-embedding-2';

const LANG_LABEL: Record<string, string> = {
  en: 'plain, simple English',
  kn: 'simple, everyday Kannada (ಕನ್ನಡ)',
  hi: 'simple, everyday Hindi (हिन्दी)',
};

async function withTimeoutAndRetry<T>(
  fn: () => Promise<T>,
  timeoutMs = 60000,
  retries = 1,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await Promise.race<T>([
        fn(),
        new Promise<T>((_, reject) =>
          setTimeout(() => reject(new Error(`AI request timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs),
        ),
      ]);
      return result;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export function safeParseJson(raw: string | undefined | null): unknown {
  let text = (raw ?? '{}').trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) {
    text = fenced[1].trim();
  }
  return JSON.parse(text || '{}');
}

const coercedString = (fallback = '') =>
  z.preprocess((v) => {
    if (v === null || v === undefined) return fallback;
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return fallback;
  }, z.string());

const coercedNullableString = z.preprocess((v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    return trimmed === '' || trimmed.toLowerCase() === 'null' ? null : trimmed;
  }
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
}, z.string().nullable());

const coercedPage = z.preprocess((v) => {
  if (v === null || v === undefined || v === '') return 1;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.floor(n);
}, z.number().int().min(1));

const coercedConfidenceScore = z.preprocess((v) => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return 0.85;
  const normalized = n > 1 && n <= 100 ? n / 100 : n;
  return Math.max(0, Math.min(1, normalized));
}, z.number().min(0).max(1));

const coercedTermConfidence = z.preprocess((v) => {
  const s = String(v ?? 'not_found').trim().toLowerCase().replace(/\s+/g, '_');
  if (s === 'high' || s === 'medium' || s === 'low' || s === 'not_found') return s;
  if (s === 'none' || s === 'missing' || s === 'unknown') return 'not_found';
  return 'low';
}, z.enum(['high', 'medium', 'low', 'not_found']));

const coercedRiskConfidence = z.preprocess((v) => {
  const s = String(v ?? 'medium').trim().toLowerCase();
  if (s === 'high' || s === 'medium' || s === 'low') return s;
  return 'medium';
}, z.enum(['high', 'medium', 'low']));

const coercedSeverity = z.preprocess((v) => {
  const s = String(v ?? 'Medium').trim().toLowerCase();
  if (s === 'high') return 'High';
  if (s === 'low') return 'Low';
  return 'Medium';
}, z.enum(['High', 'Medium', 'Low']));

const coercedLegalStatus = z.preprocess((v) => {
  const s = String(v ?? 'no_verified_source').trim().toLowerCase();
  if (s === 'verified_source' || s === 'no_verified_source' || s === 'not_applicable') return s;
  return 'no_verified_source';
}, z.enum(['verified_source', 'no_verified_source', 'not_applicable']));

const DocumentExtractionSchema = z.object({
  text: coercedString(''),
  confidence: coercedConfidenceScore,
  pageCount: coercedPage,
});

export function parseDocumentExtractionOutput(raw: unknown) {
  return DocumentExtractionSchema.parse(raw);
}

/**
 * Extracts text from PDF, JPG, PNG, DOCX, XLSX, or PPTX using Gemini 4 Hydrogen multimodal input.
 */
export async function extractTextFromDocument(
  base64Data: string,
  mimeType: string,
  fileName: string,
): Promise<{ text: string; confidence: number; pageCount: number }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  return withTimeoutAndRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL_GENERAL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: `Extract ALL readable text from this uploaded tenancy document ("${fileName}") faithfully, preserving clause numbers and headings. Insert "--- Page N ---" before each page. Do NOT invent missing text. Estimate OCR/extraction confidence from 0.0 to 1.0 and pageCount (integer >= 1).`,
          },
        ],
      },
      config: {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            pageCount: { type: Type.INTEGER },
          },
          required: ['text', 'confidence', 'pageCount'],
        },
      },
    });
    const parsed = safeParseJson(response.text);
    return parseDocumentExtractionOutput(parsed);
  }, 60000);
}

const ExtractorOutputSchema = z.object({
  terms: z.preprocess(
    (v) => (Array.isArray(v) ? v : []),
    z.array(
      z.object({
        key: coercedString(''),
        value: coercedNullableString,
        unit: coercedNullableString.optional(),
        source_quote: coercedString(''),
        page: coercedPage,
        confidence: coercedTermConfidence,
      }),
    ),
  ),
  clauses: z
    .preprocess(
      (v) => (Array.isArray(v) ? v : []),
      z.array(
        z.object({
          id: coercedString('1'),
          heading: coercedString(''),
          text: coercedString(''),
          page: coercedPage,
        }),
      ),
    )
    .optional(),
});

export function parseAgent1Output(raw: unknown) {
  return ExtractorOutputSchema.parse(raw);
}

/**
 * Agent 1 – Extractor: Extracts 11 structured key terms and clauses with resilient JSON validation.
 * Never guesses missing terms.
 */
export async function runAgent1Extractor(
  rawText: string,
  fallbackClauses: SplitClause[],
): Promise<{
  terms: ExtractedTermInput[];
  clauses: SplitClause[];
  modelVersion: string;
}> {
  const maskedText = maskPII(rawText);
  const needAiClauseSplit = fallbackClauses.length <= 1;

  const output = await withTimeoutAndRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL_GENERAL,
      contents: `Document text (with page markers):\n\n${maskedText.slice(0, 28000)}`,
      config: {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
        systemInstruction: `You are Agent 1 (Extractor) for NELE AI, an Indian tenant protection assistant.
Extract ONLY what is explicitly stated in the rental agreement text.
Return strict JSON with "terms" covering ALL 11 keys:
${REQUIRED_TERM_KEYS.join(', ')}.
Rules:
- If a term is not explicitly mentioned in the document, return value: null, source_quote: "", page: 1, confidence: "not_found".
- NEVER guess, infer, or invent numbers, dates, or terms.
- For dates (start_date, end_date), format as YYYY-MM-DD if stated clearly, otherwise quote verbatim.
- For monthly_rent and security_deposit, return numeric value as string (e.g. "12000") and unit (e.g. "INR/month").${
          needAiClauseSplit
            ? '\n- Also return "clauses" splitting the agreement into logical sections with id, heading, exact text, and page (>= 1).'
            : ''
        }`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            terms: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  key: { type: Type.STRING },
                  value: { type: Type.STRING, nullable: true },
                  unit: { type: Type.STRING, nullable: true },
                  source_quote: { type: Type.STRING },
                  page: { type: Type.INTEGER },
                  confidence: {
                    type: Type.STRING,
                    enum: ['high', 'medium', 'low', 'not_found'],
                  },
                },
                required: ['key', 'value', 'source_quote', 'page', 'confidence'],
              },
            },
            ...(needAiClauseSplit
              ? {
                  clauses: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        heading: { type: Type.STRING },
                        text: { type: Type.STRING },
                        page: { type: Type.INTEGER },
                      },
                      required: ['id', 'heading', 'text', 'page'],
                    },
                  },
                }
              : {}),
          },
          required: ['terms'],
        },
      },
    });
    const parsed = safeParseJson(response.text);
    return parseAgent1Output(parsed);
  }, 60000);

  const termMap = new Map(output.terms.map((t) => [t.key.trim().toLowerCase(), t]));
  const normalizedTerms: ExtractedTermInput[] = REQUIRED_TERM_KEYS.map((key) => {
    const found = termMap.get(key);
    if (!found) {
      return {
        key,
        value: null,
        unit: null,
        sourceQuote: '',
        page: 1,
        confidence: 'not_found',
      };
    }
    return {
      key,
      value: found.value,
      unit: found.unit ?? null,
      sourceQuote: found.source_quote,
      page: found.page || 1,
      confidence: found.value ? found.confidence : 'not_found',
    };
  });

  const aiClauses = (output.clauses ?? []).filter((c) => c.text.trim().length > 0);
  const clauses: SplitClause[] =
    needAiClauseSplit && aiClauses.length > 0
      ? aiClauses.map((c, idx) => ({
          clauseNo: c.id || String(idx + 1),
          heading: c.heading || `Clause ${c.id || idx + 1}`,
          text: c.text,
          page: c.page || 1,
        }))
      : fallbackClauses;

  return {
    terms: normalizedTerms,
    clauses,
    modelVersion: MODEL_GENERAL,
  };
}

export interface VerifiedLegalEntry {
  id: string;
  jurisdiction: string;
  topic: string;
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string | null;
  retrievedOn: string | null;
}

const RiskAnalystOutputSchema = z.object({
  risks: z.preprocess(
    (v) => (Array.isArray(v) ? v : []),
    z.array(
      z.object({
        rule_id: coercedString('AI_DETECTED'),
        clause_no: coercedNullableString.optional(),
        category: coercedString('General'),
        title: coercedString('Potential fairness concern'),
        severity: coercedSeverity,
        why: coercedString(''),
        quoted_text: coercedString(''),
        legal_check: z.preprocess(
          (v) => (v && typeof v === 'object' ? v : { status: 'no_verified_source', entry_id: null }),
          z.object({
            status: coercedLegalStatus,
            entry_id: coercedNullableString,
          }),
        ),
        confidence: coercedRiskConfidence,
      }),
    ),
  ),
});

export function parseAgent2Output(raw: unknown) {
  return RiskAnalystOutputSchema.parse(raw);
}

/**
 * Agent 2 – Risk Analyst: Uses Gemini 4 Hydrogen with ThinkingLevel.HIGH (no maxOutputTokens)
 * to review deterministic rule findings, rewrite explanations in simple language,
 * and benchmark ONLY against verified Legal Knowledge entries.
 */
export async function runAgent2RiskAnalyst(params: {
  clauses: SplitClause[];
  terms: ExtractedTermInput[];
  ruleRisks: RuleRiskFinding[];
  verifiedEntries: VerifiedLegalEntry[];
  state: string;
  language: string;
}): Promise<
  Array<{
    ruleId: string;
    clauseNo: string | null;
    category: string;
    title: string;
    severity: Severity;
    why: string;
    quotedText: string;
    legalEntryId: string | null;
    legalStatus: 'verified_source' | 'no_verified_source' | 'not_applicable';
    confidence: 'high' | 'medium' | 'low';
  }>
> {
  const { clauses, terms, ruleRisks, verifiedEntries, state, language } = params;
  const validEntryIds = new Set(verifiedEntries.map((e) => e.id));
  const ruleSeverityById = new Map(ruleRisks.map((r) => [r.ruleId, r.severity]));
  const langInstruction = LANG_LABEL[language] ?? LANG_LABEL.en;

  const payload = {
    state,
    verified_legal_entries: verifiedEntries,
    deterministic_rule_findings: ruleRisks,
    extracted_terms: terms,
    clauses: clauses.map((c) => ({
      clause_no: c.clauseNo,
      heading: c.heading,
      text: maskPII(c.text),
      page: c.page,
    })),
  };

  const output = await withTimeoutAndRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL_GENERAL,
      contents: JSON.stringify(payload),
      config: {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.HIGH,
        },
        systemInstruction: `You are Agent 2 (Risk Analyst) for NELE AI, an Indian tenant protection assistant.
Write all titles and "why" explanations in ${langInstruction}.
STRICT RULES:
1. Keep every deterministic rule finding (preserving its exact rule_id). You may refine "why" into 2 calm, plain-language sentences and adjust severity by AT MOST ONE level. You may also add at most 2 genuinely missed fairness risks using rule_id "AI_DETECTED_1", "AI_DETECTED_2".
2. NEVER claim anything is "illegal", "void", or "you will win". Use careful phrasing like "may be risky", "fairness concern", "review with a qualified lawyer".
3. NEVER invent statutes, section numbers, percentages, deposit caps, or case law.
4. For legal_check: ONLY set status="verified_source" and entry_id to an id present in verified_legal_entries when that verified entry DIRECTLY governs the specific risk topic. Otherwise set status="no_verified_source" and entry_id=null.
5. No moral judgments about landlords.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            risks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  rule_id: { type: Type.STRING },
                  clause_no: { type: Type.STRING, nullable: true },
                  category: { type: Type.STRING },
                  title: { type: Type.STRING },
                  severity: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                  why: { type: Type.STRING },
                  quoted_text: { type: Type.STRING },
                  legal_check: {
                    type: Type.OBJECT,
                    properties: {
                      status: {
                        type: Type.STRING,
                        enum: ['verified_source', 'no_verified_source', 'not_applicable'],
                      },
                      entry_id: { type: Type.STRING, nullable: true },
                    },
                    required: ['status', 'entry_id'],
                  },
                  confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                },
                required: [
                  'rule_id',
                  'category',
                  'title',
                  'severity',
                  'why',
                  'quoted_text',
                  'legal_check',
                  'confidence',
                ],
              },
            },
          },
          required: ['risks'],
        },
      },
    });
    const parsed = safeParseJson(response.text);
    return parseAgent2Output(parsed);
  }, 90000);

  return output.risks.map((r) => {
    const baseSeverity = ruleSeverityById.get(r.rule_id);
    const finalSeverity = baseSeverity
      ? clampSeverityAdjustment(baseSeverity, r.severity)
      : r.severity;
    const isVerified =
      r.legal_check.status === 'verified_source' &&
      !!r.legal_check.entry_id &&
      validEntryIds.has(r.legal_check.entry_id);

    return {
      ruleId: r.rule_id,
      clauseNo: r.clause_no ?? null,
      category: r.category,
      title: r.title,
      severity: finalSeverity,
      why: r.why,
      quotedText: r.quoted_text,
      legalEntryId: isVerified ? r.legal_check.entry_id : null,
      legalStatus: isVerified ? 'verified_source' : 'no_verified_source',
      confidence: r.confidence,
    };
  });
}

const NegotiationOutputSchema = z.object({
  alternative_clause: coercedString(''),
  reason: coercedString(''),
  message_text: coercedString(''),
});

export function parseNegotiationOutput(raw: unknown) {
  return NegotiationOutputSchema.parse(raw);
}

/**
 * Agent 3 – Negotiation Drafter: Drafts fairer clause + landlord message for tone & channel.
 */
export async function runAgent3NegotiationDrafter(params: {
  riskTitle: string;
  riskWhy: string;
  quotedText: string;
  clauseNo: string | null;
  tone: 'Polite' | 'Firm' | 'Short';
  channel: 'WhatsApp' | 'Email' | 'Formal letter';
  landlordName: string;
  verifiedEntry: VerifiedLegalEntry | null;
  language: string;
}): Promise<{ alternativeClause: string; reason: string; messageText: string }> {
  const langInstruction = LANG_LABEL[params.language] ?? LANG_LABEL.en;
  const output = await withTimeoutAndRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL_GENERAL,
      contents: JSON.stringify({
        clause_number: params.clauseNo || 'relevant clause',
        original_clause: maskPII(params.quotedText),
        concern: params.riskWhy,
        tone: params.tone,
        channel: params.channel,
        landlord_name: params.landlordName || 'Landlord',
        verified_legal_reference: params.verifiedEntry,
      }),
      config: {
        systemInstruction: `You are Agent 3 (Negotiation Drafter) for NELE AI.
Write in ${langInstruction}.
Draft:
1. alternative_clause: a balanced, fairer replacement clause ready to paste into an Indian residential rental agreement.
2. reason: 1-2 short plain sentences explaining why this change is fair to both tenant and landlord.
3. message_text: a ready-to-send ${params.channel} message in a ${params.tone} tone referencing the clause number.
STRICT RULES:
- Polite, constructive, specific, and concise.
- NO threats, NO accusations, NO moral judgments.
- Do NOT claim statutory legal rights or cite section numbers unless explicitly supplied in verified_legal_reference.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            alternative_clause: { type: Type.STRING },
            reason: { type: Type.STRING },
            message_text: { type: Type.STRING },
          },
          required: ['alternative_clause', 'reason', 'message_text'],
        },
      },
    });
    const parsed = safeParseJson(response.text);
    return parseNegotiationOutput(parsed);
  }, 60000);

  return {
    alternativeClause: output.alternative_clause,
    reason: output.reason,
    messageText: output.message_text,
  };
}

/**
 * Smart Search & Match using gemini-embedding-2 (server-side embeddings + cosine similarity).
 */
export async function semanticSearchCandidates<T extends { id: string; text: string }>(
  query: string,
  candidates: T[],
  topK = 5,
): Promise<Array<T & { score: number }>> {
  if (!candidates.length || !query.trim()) return [];

  const contents = [maskPII(query), ...candidates.map((c) => maskPII(c.text.slice(0, 1500)))];

  try {
    const result = await withTimeoutAndRetry(async () => {
      return ai.models.embedContent({
        model: MODEL_EMBED,
        contents,
      });
    }, 20000, 0);

    const embeddings = result.embeddings ?? [];
    const queryVec = embeddings[0]?.values;
    if (!queryVec) {
      return keywordFallbackSearch(query, candidates, topK);
    }

    return candidates
      .map((item, idx) => {
        const vec = embeddings[idx + 1]?.values ?? [];
        const score = cosineSimilarity(queryVec, vec);
        return { ...item, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  } catch (err) {
    console.error('Embedding search failed, falling back to lexical match:', err);
    return keywordFallbackSearch(query, candidates, topK);
  }
}

function keywordFallbackSearch<T extends { id: string; text: string }>(
  query: string,
  candidates: T[],
  topK: number,
): Array<T & { score: number }> {
  const tokens = query
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);
  return candidates
    .map((item) => {
      const lower = item.text.toLowerCase();
      const hits = tokens.reduce((acc, tok) => acc + (lower.includes(tok) ? 1 : 0), 0);
      const score = tokens.length ? hits / tokens.length : 0;
      return { ...item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Agent 4 – Legal Chatbot: Retrieval-grounded, plain language, safe refusals, urgent legal-aid advice.
 */
export async function runAgent4Chatbot(params: {
  question: string;
  history: Array<{ role: string; content: string }>;
  agreementName: string | null;
  matchedClauses: Array<{ clauseNo: string; heading: string; text: string; page: number }>;
  verifiedLegalEntries: VerifiedLegalEntry[];
  state: string;
  language: string;
}): Promise<string> {
  const langInstruction = LANG_LABEL[params.language] ?? LANG_LABEL.en;
  const recentHistory = params.history.slice(-8).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: maskPII(m.content) }],
  }));

  const contextBlock = [
    `Tenant State: ${params.state}`,
    params.agreementName
      ? `Selected Agreement: ${params.agreementName}`
      : 'Selected Agreement: None',
    params.matchedClauses.length
      ? `Relevant Agreement Clauses:\n${params.matchedClauses
          .map((c) => `[Clause ${c.clauseNo} - ${c.heading} (Page ${c.page})]: ${maskPII(c.text)}`)
          .join('\n')}`
      : 'Relevant Agreement Clauses: None provided.',
    params.verifiedLegalEntries.length
      ? `Verified Legal Knowledge Entries:\n${params.verifiedLegalEntries
          .map(
            (e) =>
              `- ${e.title} (${e.jurisdiction}, Source: ${e.sourceName}, Date: ${e.retrievedOn ?? 'N/A'}): ${e.summary}`,
          )
          .join('\n')}`
      : `Verified Legal Knowledge Entries for ${params.state}: NONE verified for this topic.`,
  ].join('\n\n');

  const response = await withTimeoutAndRetry(async () => {
    return ai.models.generateContent({
      model: MODEL_GENERAL,
      contents: [
        ...recentHistory,
        {
          role: 'user',
          parts: [
            {
              text: `CONTEXT:\n${contextBlock}\n\nUSER QUESTION:\n${maskPII(params.question)}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: `You are Agent 4 (Ask AI Tenant Assistant) for NELE AI (Rent Right).
Respond in ${langInstruction}.
STRICT RULES:
1. Keep answers clear, calm, and easy for a first-time tenant with no legal background to understand. Define any legal term in one short sentence.
2. Cite the exact agreement clause number when referring to the tenant's uploaded agreement.
3. ONLY cite law or statutes that appear inside "Verified Legal Knowledge Entries" above. If the user asks about state law and no verified entry covers that topic, clearly say: "I do not have a verified source for this. Please check with a local lawyer or the relevant government portal."
4. NEVER say a clause is "illegal" or guarantee an outcome ("you will win").
5. REFUSE unsafe requests (forging receipts/documents, tampering with evidence, harassing/threatening a landlord).
6. If the tenant reports an urgent situation (eviction notice, threats, forced lockout, electricity/water cut), advise them to immediately contact a qualified lawyer or their local District Legal Services Authority (DLSA) / legal aid helpline.
7. Always end your answer on a new line with the exact sentence: "Legal information, not legal advice."`,
      },
    });
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Empty response from Ask AI');
  }
  if (!text.toLowerCase().includes('legal information, not legal advice')) {
    return `${text}\n\nLegal information, not legal advice.`;
  }
  return text;
}

/**
 * Fast polite complaint reminder draft using gemini-3.1-flash-lite.
 */
export async function runComplaintReminderDraft(params: {
  title: string;
  category: string;
  description: string;
  status: string;
  landlordName: string;
  language: string;
}): Promise<string> {
  const langInstruction = LANG_LABEL[params.language] ?? LANG_LABEL.en;
  const response = await withTimeoutAndRetry(async () => {
    return ai.models.generateContent({
      model: MODEL_FAST,
      contents: `Draft a short, polite WhatsApp follow-up message from a tenant to landlord "${params.landlordName || 'Sir/Madam'}" about this maintenance issue:
Title: ${params.title}
Category: ${params.category}
Details: ${maskPII(params.description)}
Current status: ${params.status}
Write in ${langInstruction}. Keep it polite, specific, under 90 words, no threats or legal claims.`,
    });
  });
  return (response.text ?? '').trim();
}

/**
 * Compares a Move-in photo and a Move-out photo using Gemini 4 Hydrogen multimodal vision.
 * Explains visible differences vs normal wear-and-tear calmly in the user's selected language.
 */
export async function runEvidencePhotoComparison(params: {
  room: string;
  item: string;
  moveInDataUrl: string;
  moveOutDataUrl: string;
  moveInNotes: string;
  moveOutNotes: string;
  language: string;
}): Promise<{
  summary: string;
  visibleChanges: string[];
  wearAssessment: string;
}> {
  const langInstruction = LANG_LABEL[params.language] ?? LANG_LABEL.en;

  const parseDataUrl = (url: string): { mimeType: string; data: string } | null => {
    const m = url.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return null;
    return { mimeType: m[1], data: m[2] };
  };

  const mi = parseDataUrl(params.moveInDataUrl);
  const mo = parseDataUrl(params.moveOutDataUrl);
  if (!mi || !mo) {
    throw new Error('Both Move-in and Move-out images must be valid uploaded photos to compare with AI.');
  }

  // Gemini multimodal does not accept SVG directly as inlineData image; check and explain calmly
  if (mi.mimeType === 'image/svg+xml' || mo.mimeType === 'image/svg+xml') {
    const fallbackByLang: Record<string, { summary: string; visibleChanges: string[]; wearAssessment: string }> = {
      kn: {
        summary: 'ಮಾದರಿ SVG ಚಿತ್ರಗಳನ್ನು ದೃಶ್ಯ ಹೋಲಿಕೆಗಾಗಿ ತೋರಿಸಲಾಗಿದೆ. AI ದೃಶ್ಯ ವ್ಯತ್ಯಾಸ ವಿಶ್ಲೇಷಣೆಗಾಗಿ ದಯವಿಟ್ಟು ನಿಮ್ಮ ಫೋನ್ ಅಥವಾ ಕಂಪ್ಯೂಟರ್‌ನಿಂದ JPG ಅಥವಾ PNG ಫೋಟೋಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
        visibleChanges: ['ನೈಜ JPG/PNG ಮೂವ್-ಇನ್ ಮತ್ತು ಮೂವ್-ಔಟ್ ಫೋಟೋಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿದಾಗ ದೃಶ್ಯ ವ್ಯತ್ಯಾಸಗಳನ್ನು ಇಲ್ಲಿ ಪಟ್ಟಿ ಮಾಡಲಾಗುತ್ತದೆ.'],
        wearAssessment: 'ಇದು ಕಾನೂನು ಮಾಹಿತಿ ಮಾತ್ರ, ಕಾನೂನು ಸಲಹೆಯಲ್ಲ.',
      },
      hi: {
        summary: 'सैंपल SVG चित्र केवल दृश्य तुलना के लिए हैं। AI दृश्य अंतर विश्लेषण के लिए कृपया अपने फ़ोन या कंप्यूटर से JPG या PNG फ़ोटो अपलोड करें।',
        visibleChanges: ['वास्तविक JPG/PNG मूव-इन और मूव-आउट फ़ोटो अपलोड करने पर दृश्य अंतर यहाँ सूचीबद्ध होंगे।'],
        wearAssessment: 'यह केवल कानूनी जानकारी है, कानूनी सलाह नहीं।',
      },
      en: {
        summary: 'Sample SVG placeholder images are shown for preview. Upload real JPG or PNG Move-in and Move-out photos to run visual AI condition comparison.',
        visibleChanges: ['Upload real JPG or PNG photos for both Move-in and Move-out to list visible condition differences.'],
        wearAssessment: 'Legal information, not legal advice.',
      },
    };
    return fallbackByLang[params.language] ?? fallbackByLang.en;
  }

  const CompareSchema = z.object({
    summary: coercedString(''),
    visible_changes: z.preprocess(
      (v) => (Array.isArray(v) ? v : []),
      z.array(coercedString('')).transform((arr) => arr.filter(Boolean)),
    ),
    wear_assessment: coercedString(''),
  });

  const output = await withTimeoutAndRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL_GENERAL,
      contents: {
        parts: [
          {
            text: `Compare these two photos of "${params.room} — ${params.item}" from an Indian rental home.
Image 1 is MOVE-IN condition (notes: "${maskPII(params.moveInNotes || 'None')}").
Image 2 is MOVE-OUT condition (notes: "${maskPII(params.moveOutNotes || 'None')}").
Write ALL fields in ${langInstruction}.
Be calm, objective, and factual. Do NOT make legal conclusions or accuse anyone. Note lighting/angle differences honestly if images are hard to compare.`,
          },
          { inlineData: { mimeType: mi.mimeType, data: mi.data } },
          { inlineData: { mimeType: mo.mimeType, data: mo.data } },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            visible_changes: { type: Type.ARRAY, items: { type: Type.STRING } },
            wear_assessment: { type: Type.STRING },
          },
          required: ['summary', 'visible_changes', 'wear_assessment'],
        },
      },
    });
    const parsed = safeParseJson(response.text);
    return CompareSchema.parse(parsed);
  }, 60000);

  return {
    summary: output.summary,
    visibleChanges: output.visible_changes,
    wearAssessment: output.wear_assessment,
  };
}

