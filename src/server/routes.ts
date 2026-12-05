import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  agreements,
  agreementTerms,
  chatMessages,
  clauses,
  complaints,
  complaintUpdates,
  evidenceItems,
  evidencePhotos,
  legalKnowledge,
  negotiations,
  passwordResets,
  profiles,
  properties,
  reminders,
  rentPayments,
  rentPlans,
  risks,
  sessions,
} from '../db/schema.ts';
import {
  ADMIN_EMAILS,
  type AuthedRequest,
  createSession,
  ensureLegalKnowledgeSeeded,
  generateId,
  hashPassword,
  requireAuth,
  seedSampleAgreementForUser,
  verifyPassword,
} from './auth.ts';
import {
  extractTextFromDocument,
  runAgent1Extractor,
  runAgent2RiskAnalyst,
  runAgent3NegotiationDrafter,
  runAgent4Chatbot,
  runComplaintReminderDraft,
  runEvidencePhotoComparison,
  semanticSearchCandidates,
} from './geminiAgents.ts';
import {
  EVIDENCE_ROOM_TEMPLATE,
  SAMPLE_AGREEMENT_TEXT,
} from '../lib/sampleData.ts';
import {
  type ExtractedTermInput,
  generatePreSigningChecklist,
  REQUIRED_TERM_KEYS,
  runDeterministicRules,
  splitIntoClauses,
  validateRentPlanInput,
} from '../lib/rulesEngine.ts';

export const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'nele-ai-rent-right' });
});

const DAILY_AI_LIMIT = 20;

async function checkAndIncrementAiQuota(userId: string): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  const rows = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  if (!rows.length) return false;
  const p = rows[0];
  const count = p.dailyAiDate === today ? p.dailyAiCount : 0;
  if (count >= DAILY_AI_LIMIT) return false;
  await db
    .update(profiles)
    .set({ dailyAiCount: count + 1, dailyAiDate: today, updatedAt: new Date() })
    .where(eq(profiles.id, userId));
  return true;
}

function sanitizeProfile(p: typeof profiles.$inferSelect) {
  return {
    id: p.id,
    email: p.email,
    fullName: p.fullName,
    state: p.state,
    city: p.city,
    language: p.language,
    role: p.role,
    onboardingDone: p.onboardingDone,
    firstGoal: p.firstGoal,
    notifyRent3d: p.notifyRent3d,
    notifyRentDue: p.notifyRentDue,
    notifyExpiryDays: p.notifyExpiryDays,
    createdAt: p.createdAt,
  };
}

// ---------- AUTH ROUTES ----------

apiRouter.post('/auth/signup', async (req, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Please enter your full name.'),
      email: z.string().trim().email('Please enter a valid email address.'),
      password: z
        .string()
        .min(8, 'Password must be at least 8 characters long.'),
      consentAccepted: z.literal(true, {
        error: 'Please confirm you understand NELE AI provides legal information, not legal advice.',
      }),
      language: z.enum(['en', 'kn', 'hi']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid registration details.',
      });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'This email is already registered. Log in instead.',
        code: 'EMAIL_EXISTS',
      });
    }

    const userId = generateId('usr');
    const role = ADMIN_EMAILS.has(email) ? 'admin' : 'tenant';
    const inserted = await db
      .insert(profiles)
      .values({
        id: userId,
        email,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
        state: 'Karnataka',
        city: 'Bengaluru',
        language: parsed.data.language ?? 'en',
        role,
        onboardingDone: false,
      })
      .returning();

    await ensureLegalKnowledgeSeeded();
    const token = await createSession(userId);
    return res.status(201).json({
      token,
      profile: sanitizeProfile(inserted[0]),
    });
  } catch (err) {
    console.error('Signup error:', err);
    return res.status(500).json({ error: 'Could not create account. Please try again.' });
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Email or password is incorrect.' });
    }

    const email = parsed.data.email.toLowerCase();
    const rows = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);
    if (!rows.length || !rows[0].passwordHash) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    if (!verifyPassword(parsed.data.password, rows[0].passwordHash)) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    await ensureLegalKnowledgeSeeded();
    const token = await createSession(rows[0].id);
    return res.json({
      token,
      profile: sanitizeProfile(rows[0]),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Could not log in right now. Please try again.' });
  }
});

// Quick Demo / Try Sample Account (demo@clauseguard.test)
apiRouter.post('/auth/demo', async (req, res) => {
  try {
    await ensureLegalKnowledgeSeeded();
    const email = 'demo@clauseguard.test';
    const language = z.enum(['en', 'kn', 'hi']).optional().parse(req.body?.language) ?? 'en';

    let rows = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    let profile = rows[0];
    if (!profile) {
      const inserted = await db
        .insert(profiles)
        .values({
          id: 'usr_demo_tenant',
          email,
          passwordHash: hashPassword('TenantDemo@2026'),
          fullName: 'Aarav Sharma',
          state: 'Karnataka',
          city: 'Bengaluru',
          language,
          role: 'admin',
          onboardingDone: true,
          firstGoal: 'review',
        })
        .onConflictDoNothing()
        .returning();
      profile =
        inserted[0] ??
        (
          await db.select().from(profiles).where(eq(profiles.email, email)).limit(1)
        )[0];
    } else if (language !== profile.language) {
      const updated = await db
        .update(profiles)
        .set({ language, updatedAt: new Date() })
        .where(eq(profiles.id, profile.id))
        .returning();
      profile = updated[0];
    }

    const seeded = await seedSampleAgreementForUser(profile.id, true);
    const token = await createSession(profile.id);
    return res.json({
      token,
      profile: sanitizeProfile(profile),
      sampleAgreementId: seeded.agreementId,
    });
  } catch (err) {
    console.error('Demo login error:', err);
    return res.status(500).json({ error: 'Could not start demo session. Please try again.' });
  }
});

apiRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Please enter your registered email address.' });
    }
    const rows = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);
    if (!rows.length) {
      // Do not leak account existence, but return a calm confirmation
      return res.json({
        message: 'If this email is registered, a password reset code has been generated.',
      });
    }
    const code = String(crypto.randomInt(100000, 999999));
    await db.insert(passwordResets).values({
      id: generateId('rst'),
      userId: rows[0].id,
      code,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      used: false,
    });
    return res.json({
      message: 'Reset code generated (Demo: in-app delivery since real email sending is Planned).',
      demoResetCode: code,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: 'Unable to initiate password reset.' });
  }
});

apiRouter.post('/auth/reset-password', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      code: z.string().trim().min(6),
      newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input.' });
    }
    const userRows = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, parsed.data.email.toLowerCase()))
      .limit(1);
    if (!userRows.length) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }
    const resetRows = await db
      .select()
      .from(passwordResets)
      .where(
        and(
          eq(passwordResets.userId, userRows[0].id),
          eq(passwordResets.code, parsed.data.code),
          eq(passwordResets.used, false),
        ),
      )
      .orderBy(desc(passwordResets.createdAt))
      .limit(1);

    if (!resetRows.length || resetRows[0].expiresAt < new Date()) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }

    await db
      .update(profiles)
      .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
      .where(eq(profiles.id, userRows[0].id));
    await db
      .update(passwordResets)
      .set({ used: true })
      .where(eq(passwordResets.id, resetRows[0].id));

    return res.json({ message: 'Password updated. You can now log in with your new password.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Could not reset password.' });
  }
});

apiRouter.post('/auth/logout', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.headers.authorization?.slice('Bearer '.length).trim();
    if (token) {
      await db.delete(sessions).where(eq(sessions.token, token));
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    return res.status(500).json({ error: 'Could not log out cleanly.' });
  }
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  await ensureLegalKnowledgeSeeded();
  return res.json({ profile: sanitizeProfile(req.userProfile!) });
});

apiRouter.patch('/profile', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(1).optional(),
      state: z.string().trim().min(1).optional(),
      city: z.string().trim().optional(),
      language: z.enum(['en', 'kn', 'hi']).optional(),
      onboardingDone: z.boolean().optional(),
      firstGoal: z.enum(['review', 'evidence', 'rent']).optional(),
      notifyRent3d: z.boolean().optional(),
      notifyRentDue: z.boolean().optional(),
      notifyExpiryDays: z.number().int().min(0).max(90).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile update.' });
    }
    const updated = await db
      .update(profiles)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(profiles.id, req.userId!))
      .returning();
    return res.json({ profile: sanitizeProfile(updated[0]) });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Could not update profile.' });
  }
});

apiRouter.get('/profile/export', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const [
      userProps,
      userAgreements,
      userTerms,
      userRisks,
      userNegs,
      userEvItems,
      userEvPhotos,
      userPlans,
      userPays,
      userComplaints,
      userReminders,
      userChats,
    ] = await Promise.all([
      db.select().from(properties).where(eq(properties.userId, uid)),
      db.select().from(agreements).where(eq(agreements.userId, uid)),
      db.select().from(agreementTerms).where(eq(agreementTerms.userId, uid)),
      db.select().from(risks).where(eq(risks.userId, uid)),
      db.select().from(negotiations).where(eq(negotiations.userId, uid)),
      db.select().from(evidenceItems).where(eq(evidenceItems.userId, uid)),
      db.select().from(evidencePhotos).where(eq(evidencePhotos.userId, uid)),
      db.select().from(rentPlans).where(eq(rentPlans.userId, uid)),
      db.select().from(rentPayments).where(eq(rentPayments.userId, uid)),
      db.select().from(complaints).where(eq(complaints.userId, uid)),
      db.select().from(reminders).where(eq(reminders.userId, uid)),
      db.select().from(chatMessages).where(eq(chatMessages.userId, uid)),
    ]);

    return res.json({
      exportedAt: new Date().toISOString(),
      disclaimer:
        'NELE AI (ClauseGuard) provides legal information, not legal advice. Consult a qualified lawyer for your situation.',
      profile: sanitizeProfile(req.userProfile!),
      properties: userProps,
      agreements: userAgreements,
      terms: userTerms,
      risks: userRisks,
      negotiations: userNegs,
      evidenceItems: userEvItems,
      evidencePhotos: userEvPhotos.map((p) => ({ ...p, dataUrl: '[embedded image omitted from summary or preserved]' })),
      rentPlans: userPlans,
      rentPayments: userPays,
      complaints: userComplaints,
      reminders: userReminders,
      chatMessages: userChats,
    });
  } catch (err) {
    console.error('Export data error:', err);
    return res.status(500).json({ error: 'Could not export your data.' });
  }
});

apiRouter.delete('/profile', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.body?.confirmation !== 'DELETE') {
      return res.status(400).json({ error: 'Please type DELETE to confirm permanent account deletion.' });
    }
    await db.delete(profiles).where(eq(profiles.id, req.userId!));
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete account error:', err);
    return res.status(500).json({ error: 'Could not delete account right now.' });
  }
});

// ---------- DASHBOARD AGGREGATION ----------

apiRouter.get('/dashboard', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const [
      userAgreements,
      userRisks,
      userProps,
      userEvItems,
      userPlans,
      userPayments,
      userComplaints,
      userReminders,
    ] = await Promise.all([
      db
        .select()
        .from(agreements)
        .where(eq(agreements.userId, uid))
        .orderBy(desc(agreements.createdAt)),
      db.select().from(risks).where(eq(risks.userId, uid)),
      db.select().from(properties).where(eq(properties.userId, uid)),
      db.select().from(evidenceItems).where(eq(evidenceItems.userId, uid)),
      db.select().from(rentPlans).where(eq(rentPlans.userId, uid)),
      db
        .select()
        .from(rentPayments)
        .where(eq(rentPayments.userId, uid))
        .orderBy(desc(rentPayments.month)),
      db
        .select()
        .from(complaints)
        .where(eq(complaints.userId, uid))
        .orderBy(desc(complaints.updatedAt)),
      db
        .select()
        .from(reminders)
        .where(eq(reminders.userId, uid))
        .orderBy(desc(reminders.createdAt)),
    ]);

    const latestAgreement = userAgreements[0] ?? null;
    const latestRisks = latestAgreement
      ? userRisks.filter((r) => r.agreementId === latestAgreement.id)
      : [];
    const riskSummary = {
      high: latestRisks.filter((r) => r.severity === 'High').length,
      medium: latestRisks.filter((r) => r.severity === 'Medium').length,
      low: latestRisks.filter((r) => r.severity === 'Low').length,
    };

    const moveInItems = userEvItems.filter((i) => i.phase === 'move_in');
    const moveInDone = moveInItems.filter((i) => i.status !== 'not_done').length;

    const activePlan = userPlans[0] ?? null;
    const lastPayment = userPayments[0] ?? null;
    const openComplaints = userComplaints.filter((c) => c.status !== 'Resolved');

    const nextActions: Array<{ title: string; linkPath: string; severity: 'High' | 'Medium' | 'Low' }> = [];
    if (latestAgreement && riskSummary.high > 0) {
      nextActions.push({
        title: `${riskSummary.high} high-risk clause${riskSummary.high === 1 ? '' : 's'} to review`,
        linkPath: `/agreements/${latestAgreement.id}`,
        severity: 'High',
      });
    }
    if (activePlan) {
      nextActions.push({
        title: `Monthly rent ₹${activePlan.monthlyRent.toLocaleString('en-IN')} due on day ${activePlan.dueDay}`,
        linkPath: '/rent',
        severity: 'Medium',
      });
    }
    if (latestAgreement?.endDate) {
      const diffDays = Math.ceil(
        (Date.parse(latestAgreement.endDate) - Date.now()) / (1000 * 60 * 60 * 24),
      );
      if (Number.isFinite(diffDays) && diffDays > 0 && diffDays <= 180) {
        nextActions.push({
          title: `Agreement ends in ${diffDays} days (${latestAgreement.endDate})`,
          linkPath: `/agreements/${latestAgreement.id}`,
          severity: diffDays <= 30 ? 'High' : 'Low',
        });
      }
    }

    return res.json({
      isFirstTimeEmpty:
        userAgreements.length === 0 &&
        userProps.length === 0 &&
        userComplaints.length === 0,
      nextActions: nextActions.slice(0, 3),
      latestAgreement: latestAgreement
        ? {
            id: latestAgreement.id,
            name: latestAgreement.name,
            state: latestAgreement.state,
            status: latestAgreement.status,
            isSample: latestAgreement.isSample,
            riskSummary,
          }
        : null,
      evidenceProgress: {
        hasProperty: userProps.length > 0,
        propertyName: userProps[0]?.nickname ?? null,
        done: moveInDone,
        total: moveInItems.length,
        finalised: userProps[0]?.moveInFinalised ?? false,
      },
      rentSummary: activePlan
        ? {
            monthlyRent: activePlan.monthlyRent,
            dueDay: activePlan.dueDay,
            landlordName: activePlan.landlordName,
            lastPayment: lastPayment
              ? { month: lastPayment.month, amount: lastPayment.amount, paidOn: lastPayment.paidOn }
              : null,
          }
        : null,
      complaintsSummary: {
        openCount: openComplaints.length,
        latest: openComplaints[0] ?? userComplaints[0] ?? null,
      },
      unreadRemindersCount: userReminders.filter((r) => !r.isRead).length,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    return res.status(500).json({ error: 'Could not load dashboard summary.' });
  }
});

// ---------- AGREEMENTS & ANALYSIS PIPELINE ----------

async function runFullAnalysisOnAgreement(
  agreementRow: typeof agreements.$inferSelect,
  userId: string,
  language: string,
) {
  await ensureLegalKnowledgeSeeded();
  const parsedClauses = splitIntoClauses(agreementRow.extractedText);

  let extractedTerms: ExtractedTermInput[] = REQUIRED_TERM_KEYS.map((key) => ({
    key,
    value: null,
    unit: null,
    sourceQuote: '',
    page: 1,
    confidence: 'not_found',
  }));
  let finalClauses = parsedClauses;
  let modelVersion = 'deterministic-rules';

  const canUseAi = Boolean(process.env.GEMINI_API_KEY) && (await checkAndIncrementAiQuota(userId));

  if (canUseAi) {
    try {
      const agent1 = await runAgent1Extractor(agreementRow.extractedText, parsedClauses);
      extractedTerms = agent1.terms;
      finalClauses = agent1.clauses;
      modelVersion = agent1.modelVersion;
    } catch (err) {
      console.error('Agent 1 fallback to rule-only extraction:', err);
    }
  }

  // Clear previous derived data on re-analysis
  await db.delete(agreementTerms).where(eq(agreementTerms.agreementId, agreementRow.id));
  await db.delete(risks).where(eq(risks.agreementId, agreementRow.id));
  await db.delete(clauses).where(eq(clauses.agreementId, agreementRow.id));

  // Save terms
  for (const term of extractedTerms) {
    await db.insert(agreementTerms).values({
      id: generateId('term'),
      agreementId: agreementRow.id,
      userId,
      key: term.key,
      value: term.value,
      unit: term.unit ?? null,
      sourceQuote: term.sourceQuote ?? '',
      page: term.page ?? 1,
      confidence: term.confidence,
      userEdited: false,
    });
  }

  // Save clauses
  const clauseIdByNo = new Map<string, string>();
  for (const c of finalClauses) {
    const cId = generateId('cls');
    clauseIdByNo.set(c.clauseNo, cId);
    await db.insert(clauses).values({
      id: cId,
      agreementId: agreementRow.id,
      userId,
      clauseNo: c.clauseNo,
      heading: c.heading,
      text: c.text,
      page: c.page,
    });
  }

  // Deterministic rules FIRST (Part 9)
  const ruleFindings = runDeterministicRules(
    finalClauses,
    extractedTerms,
    agreementRow.extractedText,
  );

  // Fetch verified legal knowledge for state + general
  const verifiedRows = await db
    .select()
    .from(legalKnowledge)
    .where(eq(legalKnowledge.verificationStatus, 'verified'));
  const matchingVerified = verifiedRows.filter(
    (e) =>
      e.jurisdiction.toLowerCase() === agreementRow.state.toLowerCase() ||
      e.jurisdiction === 'General (non-state-specific)',
  );

  let finalRisks: Array<{
    ruleId: string;
    clauseNo: string | null;
    category: string;
    title: string;
    severity: 'High' | 'Medium' | 'Low';
    why: string;
    quotedText: string;
    legalEntryId: string | null;
    legalStatus: 'verified_source' | 'no_verified_source' | 'not_applicable';
    confidence: 'high' | 'medium' | 'low';
  }> = ruleFindings.map((rf) => {
    const matchedLegal = matchingVerified.find((e) => e.topic === rf.topic);
    return {
      ruleId: rf.ruleId,
      clauseNo: rf.clauseNo,
      category: rf.category,
      title: rf.title,
      severity: rf.severity,
      why: rf.why,
      quotedText: rf.quotedText,
      legalEntryId: matchedLegal?.id ?? null,
      legalStatus: matchedLegal ? 'verified_source' : 'no_verified_source',
      confidence: rf.confidence,
    };
  });

  if (canUseAi) {
    try {
      const aiRisks = await runAgent2RiskAnalyst({
        clauses: finalClauses,
        terms: extractedTerms,
        ruleRisks: ruleFindings,
        verifiedEntries: matchingVerified,
        state: agreementRow.state,
        language,
      });
      if (aiRisks.length > 0) {
        finalRisks = aiRisks;
      }
    } catch (err) {
      console.error('Agent 2 fallback to deterministic rule risks:', err);
    }
  }

  for (const r of finalRisks) {
    await db.insert(risks).values({
      id: generateId('rsk'),
      agreementId: agreementRow.id,
      userId,
      clauseId: r.clauseNo ? (clauseIdByNo.get(r.clauseNo) ?? null) : null,
      ruleId: r.ruleId,
      category: r.category,
      title: r.title,
      severity: r.severity,
      why: r.why,
      quotedText: r.quotedText,
      legalEntryId: r.legalEntryId,
      legalStatus: r.legalStatus,
      confidence: r.confidence,
      negotiateFlag: false,
    });
  }

  const startTerm = extractedTerms.find((t) => t.key === 'start_date')?.value || '';
  const endTerm = extractedTerms.find((t) => t.key === 'end_date')?.value || '';

  await db
    .update(agreements)
    .set({
      status: 'ready',
      startDate: startTerm || agreementRow.startDate,
      endDate: endTerm || agreementRow.endDate,
      analysedAt: new Date(),
      modelVersion,
      updatedAt: new Date(),
    })
    .where(eq(agreements.id, agreementRow.id));

  // Notify high risks in bell
  const highCount = finalRisks.filter((r) => r.severity === 'High').length;
  if (highCount > 0) {
    await db.insert(reminders).values({
      id: generateId('rem'),
      userId,
      type: 'risk',
      title: `${highCount} high-risk clause${highCount === 1 ? '' : 's'} found in ${agreementRow.name}`,
      body: 'Open your report to review flagged clauses and draft fairer alternatives.',
      linkPath: `/agreements/${agreementRow.id}`,
      relatedId: agreementRow.id,
      remindOn: new Date().toISOString().slice(0, 10),
      deliveredInApp: true,
      isRead: false,
      isDemo: false,
    });
  }
}

apiRouter.get('/agreements', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const [rows, allRisks, userProps] = await Promise.all([
      db
        .select()
        .from(agreements)
        .where(eq(agreements.userId, uid))
        .orderBy(desc(agreements.createdAt)),
      db.select().from(risks).where(eq(risks.userId, uid)),
      db.select().from(properties).where(eq(properties.userId, uid)),
    ]);

    const propMap = new Map(userProps.map((p) => [p.id, p.nickname]));
    const enriched = rows.map((a) => {
      const aRisks = allRisks.filter((r) => r.agreementId === a.id);
      return {
        ...a,
        propertyName: a.propertyId ? propMap.get(a.propertyId) || 'Unassigned' : 'Unassigned',
        riskCounts: {
          high: aRisks.filter((r) => r.severity === 'High').length,
          medium: aRisks.filter((r) => r.severity === 'Medium').length,
          low: aRisks.filter((r) => r.severity === 'Low').length,
        },
      };
    });
    return res.json({ agreements: enriched });
  } catch (err) {
    console.error('List agreements error:', err);
    return res.status(500).json({ error: 'Could not load your agreements.' });
  }
});

apiRouter.post('/agreements/sample', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const seeded = await seedSampleAgreementForUser(req.userId!, true);
    return res.status(201).json(seeded);
  } catch (err) {
    console.error('Create sample agreement error:', err);
    return res.status(500).json({ error: 'Could not load sample agreement.' });
  }
});

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

apiRouter.post('/agreements/upload', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const {
      name,
      state,
      landlordName,
      fileName,
      mimeType,
      fileSize,
      fileBase64,
      pastedText,
      propertyId,
    } = req.body ?? {};

    let extractedText = typeof pastedText === 'string' ? pastedText.trim() : '';
    let ocrConfidence = 1.0;
    const safeMime = typeof mimeType === 'string' ? mimeType : 'text/plain';
    const safeSize = Number(fileSize || 0);

    if (fileBase64) {
      if (!ALLOWED_MIME_TYPES.has(safeMime)) {
        return res.status(400).json({
          error: 'Please upload a PDF, JPG, PNG, DOCX, XLSX, or PPTX file.',
        });
      }
      if (safeSize > 10 * 1024 * 1024) {
        return res.status(400).json({ error: 'File exceeds the 10 MB size limit.' });
      }
      if (safeMime === 'text/plain') {
        extractedText = Buffer.from(fileBase64, 'base64').toString('utf8');
      } else {
        try {
          const ocr = await extractTextFromDocument(
            fileBase64,
            safeMime,
            fileName || name || 'agreement',
          );
          extractedText = ocr.text;
          ocrConfidence = ocr.confidence;
        } catch (err) {
          console.error('Document extraction error:', err);
          return res.status(422).json({
            error:
              'We could not read text from this file automatically. Try another clearer image/PDF or paste the text manually.',
            failedStep: 'Reading text',
          });
        }
      }
    }

    if (!extractedText) {
      return res.status(400).json({
        error: 'Please upload a rental agreement file or paste the agreement text.',
      });
    }

    const agreementId = generateId('agr');
    const needsReview = extractedText.length < 200 || ocrConfidence < 0.65;
    const agreementState = state || req.userProfile?.state || 'Karnataka';
    const agreementName =
      (typeof name === 'string' && name.trim()) ||
      (typeof fileName === 'string' && fileName.replace(/\.[^.]+$/, '')) ||
      'Rental Agreement';

    const inserted = await db
      .insert(agreements)
      .values({
        id: agreementId,
        userId: uid,
        propertyId: propertyId || null,
        name: agreementName,
        filePath: `agreements/${uid}/${agreementId}/original`,
        fileType: safeMime,
        fileSize: safeSize || extractedText.length,
        extractedText,
        status: needsReview ? 'needs_review' : 'processing',
        ocrConfidence,
        state: agreementState,
        landlordName: typeof landlordName === 'string' ? landlordName.trim() : '',
        isSample: false,
      })
      .returning();

    if (needsReview) {
      return res.status(201).json({
        agreement: inserted[0],
        needsReview: true,
      });
    }

    await runFullAnalysisOnAgreement(
      inserted[0],
      uid,
      req.userProfile?.language || 'en',
    );

    const ready = await db
      .select()
      .from(agreements)
      .where(eq(agreements.id, agreementId))
      .limit(1);

    return res.status(201).json({
      agreement: ready[0],
      needsReview: false,
    });
  } catch (err) {
    console.error('Upload agreement error:', err);
    return res.status(500).json({
      error: 'We could not analyse this agreement right now. Please try again.',
    });
  }
});

apiRouter.get('/agreements/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const id = req.params.id;
    const rows = await db
      .select()
      .from(agreements)
      .where(and(eq(agreements.id, id), eq(agreements.userId, uid)))
      .limit(1);
    if (!rows.length) {
      return res.status(404).json({ error: 'Agreement not found.' });
    }
    const agreement = rows[0];

    const [termsRows, clausesRows, risksRows, legalRows] = await Promise.all([
      db.select().from(agreementTerms).where(eq(agreementTerms.agreementId, id)),
      db.select().from(clauses).where(eq(clauses.agreementId, id)),
      db.select().from(risks).where(eq(risks.agreementId, id)),
      db.select().from(legalKnowledge),
    ]);

    const legalMap = new Map(legalRows.map((l) => [l.id, l]));
    const verifiedForState = legalRows.filter(
      (l) =>
        l.verificationStatus === 'verified' &&
        l.jurisdiction.toLowerCase() === agreement.state.toLowerCase() &&
        l.topic !== 'statutory_penalties',
    );

    const severityRank: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
    const enrichedRisks = risksRows
      .map((r) => {
        const entry = r.legalEntryId ? legalMap.get(r.legalEntryId) ?? null : null;
        const verifiedEntry =
          entry && entry.verificationStatus === 'verified' ? entry : null;
        return {
          ...r,
          legalStatus: verifiedEntry ? 'verified_source' : 'no_verified_source',
          legalEntry: verifiedEntry,
        };
      })
      .sort((a, b) => (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9));

    const checklist = generatePreSigningChecklist(termsRows, enrichedRisks);

    return res.json({
      agreement,
      terms: termsRows,
      clauses: clausesRows,
      risks: enrichedRisks,
      checklist,
      stateHasVerifiedEntries: verifiedForState.length > 0,
      verifiedGazetteReferences: legalRows.filter(
        (l) =>
          l.verificationStatus === 'verified' &&
          l.jurisdiction.toLowerCase() === agreement.state.toLowerCase(),
      ),
    });
  } catch (err) {
    console.error('Get agreement report error:', err);
    return res.status(500).json({ error: 'Could not load agreement report.' });
  }
});

apiRouter.patch('/agreements/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const id = req.params.id;
    const { name, state, landlordName, extractedText } = req.body ?? {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof state === 'string' && state.trim()) updates.state = state.trim();
    if (typeof landlordName === 'string') updates.landlordName = landlordName.trim();
    if (typeof extractedText === 'string') updates.extractedText = extractedText;

    const updated = await db
      .update(agreements)
      .set(updates)
      .where(and(eq(agreements.id, id), eq(agreements.userId, uid)))
      .returning();

    if (!updated.length) {
      return res.status(404).json({ error: 'Agreement not found.' });
    }
    return res.json({ agreement: updated[0] });
  } catch (err) {
    console.error('Update agreement error:', err);
    return res.status(500).json({ error: 'Could not update agreement.' });
  }
});

apiRouter.post('/agreements/:id/reanalyse', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const id = req.params.id;
    const rows = await db
      .select()
      .from(agreements)
      .where(and(eq(agreements.id, id), eq(agreements.userId, uid)))
      .limit(1);
    if (!rows.length) return res.status(404).json({ error: 'Agreement not found.' });

    let current = rows[0];
    if (typeof req.body?.extractedText === 'string' && req.body.extractedText.trim()) {
      const updated = await db
        .update(agreements)
        .set({
          extractedText: req.body.extractedText.trim(),
          status: 'processing',
          updatedAt: new Date(),
        })
        .where(eq(agreements.id, id))
        .returning();
      current = updated[0];
    }

    await runFullAnalysisOnAgreement(current, uid, req.userProfile?.language || 'en');
    return res.json({ ok: true });
  } catch (err) {
    console.error('Reanalyse agreement error:', err);
    return res.status(500).json({ error: 'Could not re-analyse this agreement.' });
  }
});

apiRouter.patch('/agreements/:id/terms/:termId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const { id, termId } = req.params;
    const { value, unit } = req.body ?? {};
    const updated = await db
      .update(agreementTerms)
      .set({
        value: value ?? null,
        unit: unit ?? null,
        confidence: value ? 'high' : 'not_found',
        userEdited: true,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(agreementTerms.id, termId),
          eq(agreementTerms.agreementId, id),
          eq(agreementTerms.userId, uid),
        ),
      )
      .returning();

    if (!updated.length) return res.status(404).json({ error: 'Term not found.' });
    return res.json({ term: updated[0] });
  } catch (err) {
    console.error('Edit term error:', err);
    return res.status(500).json({ error: 'Could not save term edit.' });
  }
});

// Smart semantic clause search using gemini-embedding-2
apiRouter.post('/agreements/:id/semantic-search', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const id = req.params.id;
    const query = String(req.body?.query ?? '').trim();
    if (!query) return res.json({ matches: [] });

    const [agreementRows, clauseRows] = await Promise.all([
      db
        .select()
        .from(agreements)
        .where(and(eq(agreements.id, id), eq(agreements.userId, uid)))
        .limit(1),
      db
        .select()
        .from(clauses)
        .where(and(eq(clauses.agreementId, id), eq(clauses.userId, uid))),
    ]);
    if (!agreementRows.length) return res.status(404).json({ error: 'Agreement not found.' });

    const matches = await semanticSearchCandidates(
      query,
      clauseRows.map((c) => ({
        id: c.id,
        clauseNo: c.clauseNo,
        heading: c.heading,
        page: c.page,
        text: c.text,
      })),
      5,
    );

    return res.json({ matches });
  } catch (err) {
    console.error('Semantic search error:', err);
    return res.status(500).json({ error: 'Could not complete semantic search.' });
  }
});

apiRouter.delete('/agreements/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    await db
      .delete(agreements)
      .where(and(eq(agreements.id, req.params.id), eq(agreements.userId, uid)));
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete agreement error:', err);
    return res.status(500).json({ error: 'Could not delete agreement.' });
  }
});

// ---------- NEGOTIATION ASSISTANT ----------

apiRouter.post('/risks/:id/negotiate', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const riskId = req.params.id;
    const riskRows = await db
      .select()
      .from(risks)
      .where(and(eq(risks.id, riskId), eq(risks.userId, uid)))
      .limit(1);
    if (!riskRows.length) return res.status(404).json({ error: 'Risk item not found.' });

    await db
      .update(risks)
      .set({ negotiateFlag: true, updatedAt: new Date() })
      .where(eq(risks.id, riskId));

    const existingNeg = await db
      .select()
      .from(negotiations)
      .where(and(eq(negotiations.riskId, riskId), eq(negotiations.userId, uid)))
      .limit(1);

    if (existingNeg.length > 0) {
      return res.json({ negotiation: existingNeg[0] });
    }

    const r = riskRows[0];
    const agrRows = await db
      .select()
      .from(agreements)
      .where(eq(agreements.id, r.agreementId))
      .limit(1);
    const clauseRows = r.clauseId
      ? await db.select().from(clauses).where(eq(clauses.id, r.clauseId)).limit(1)
      : [];

    let draft = {
      alternativeClause: `Both parties agree that ${r.category.toLowerCase()} terms shall be mutual, clearly documented in writing, and capped fairly with actual bills where applicable.`,
      reason: 'Creates predictable, fair expectations for both landlord and tenant.',
      messageText: `Hello ${agrRows[0]?.landlordName || 'Sir/Madam'}, before signing the rental agreement, could we please update the clause regarding ${r.category.toLowerCase()} so it is clear and balanced for both of us? Happy to discuss briefly.`,
    };

    if (process.env.GEMINI_API_KEY && (await checkAndIncrementAiQuota(uid))) {
      try {
        draft = await runAgent3NegotiationDrafter({
          riskTitle: r.title,
          riskWhy: r.why,
          quotedText: r.quotedText,
          clauseNo: clauseRows[0]?.clauseNo ?? null,
          tone: 'Polite',
          channel: 'WhatsApp',
          landlordName: agrRows[0]?.landlordName || '',
          verifiedEntry: null,
          language: req.userProfile?.language || 'en',
        });
      } catch (err) {
        console.error('Agent 3 initial draft fallback:', err);
      }
    }

    const inserted = await db
      .insert(negotiations)
      .values({
        id: generateId('neg'),
        riskId,
        userId: uid,
        tone: 'Polite',
        alternativeClause: draft.alternativeClause,
        reason: draft.reason,
        messageText: draft.messageText,
        channel: 'WhatsApp',
        status: 'Not started',
        note: '',
        updatedDate: new Date().toISOString().slice(0, 10),
      })
      .returning();

    return res.status(201).json({ negotiation: inserted[0] });
  } catch (err) {
    console.error('Start negotiation error:', err);
    return res.status(500).json({ error: 'Could not open negotiation workspace.' });
  }
});

apiRouter.get('/negotiations', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const [negRows, riskRows, agrRows, clauseRows] = await Promise.all([
      db
        .select()
        .from(negotiations)
        .where(eq(negotiations.userId, uid))
        .orderBy(desc(negotiations.updatedAt)),
      db.select().from(risks).where(eq(risks.userId, uid)),
      db.select().from(agreements).where(eq(agreements.userId, uid)),
      db.select().from(clauses).where(eq(clauses.userId, uid)),
    ]);

    const riskMap = new Map(riskRows.map((r) => [r.id, r]));
    const agrMap = new Map(agrRows.map((a) => [a.id, a]));
    const clauseMap = new Map(clauseRows.map((c) => [c.id, c]));

    const items = negRows
      .map((n) => {
        const risk = riskMap.get(n.riskId);
        if (!risk) return null;
        const agreement = agrMap.get(risk.agreementId);
        const clause = risk.clauseId ? clauseMap.get(risk.clauseId) : null;
        return {
          ...n,
          risk,
          agreementName: agreement?.name ?? 'Agreement',
          landlordName: agreement?.landlordName ?? '',
          clauseNo: clause?.clauseNo ?? null,
        };
      })
      .filter(Boolean);

    return res.json({ negotiations: items });
  } catch (err) {
    console.error('List negotiations error:', err);
    return res.status(500).json({ error: 'Could not load negotiations.' });
  }
});

apiRouter.post('/negotiations/:id/regenerate', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const id = req.params.id;
    const tone = z.enum(['Polite', 'Firm', 'Short']).parse(req.body?.tone ?? 'Polite');
    const channel = z
      .enum(['WhatsApp', 'Email', 'Formal letter'])
      .parse(req.body?.channel ?? 'WhatsApp');

    const negRows = await db
      .select()
      .from(negotiations)
      .where(and(eq(negotiations.id, id), eq(negotiations.userId, uid)))
      .limit(1);
    if (!negRows.length) return res.status(404).json({ error: 'Negotiation item not found.' });

    const riskRows = await db
      .select()
      .from(risks)
      .where(eq(risks.id, negRows[0].riskId))
      .limit(1);
    if (!riskRows.length) return res.status(404).json({ error: 'Risk not found.' });
    const risk = riskRows[0];

    const [agrRows, clauseRows, legalRows] = await Promise.all([
      db.select().from(agreements).where(eq(agreements.id, risk.agreementId)).limit(1),
      risk.clauseId
        ? db.select().from(clauses).where(eq(clauses.id, risk.clauseId)).limit(1)
        : Promise.resolve([]),
      risk.legalEntryId
        ? db
            .select()
            .from(legalKnowledge)
            .where(
              and(
                eq(legalKnowledge.id, risk.legalEntryId),
                eq(legalKnowledge.verificationStatus, 'verified'),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
    ]);

    const draft = await runAgent3NegotiationDrafter({
      riskTitle: risk.title,
      riskWhy: risk.why,
      quotedText: risk.quotedText,
      clauseNo: clauseRows[0]?.clauseNo ?? null,
      tone,
      channel,
      landlordName: agrRows[0]?.landlordName || '',
      verifiedEntry: legalRows[0] ?? null,
      language: req.userProfile?.language || 'en',
    });

    const updated = await db
      .update(negotiations)
      .set({
        tone,
        channel,
        alternativeClause: draft.alternativeClause,
        reason: draft.reason,
        messageText: draft.messageText,
        updatedAt: new Date(),
      })
      .where(eq(negotiations.id, id))
      .returning();

    return res.json({ negotiation: updated[0] });
  } catch (err) {
    console.error('Regenerate negotiation error:', err);
    return res.status(500).json({ error: 'Could not regenerate draft. Please try again.' });
  }
});

apiRouter.patch('/negotiations/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      tone: z.enum(['Polite', 'Firm', 'Short']).optional(),
      channel: z.enum(['WhatsApp', 'Email', 'Formal letter']).optional(),
      alternativeClause: z.string().optional(),
      messageText: z.string().optional(),
      status: z
        .enum([
          'Not started',
          'Message sent',
          'Landlord agreed',
          'Landlord refused',
          'Compromise',
        ])
        .optional(),
      note: z.string().optional(),
      updatedDate: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid negotiation update.' });

    const updated = await db
      .update(negotiations)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(negotiations.id, req.params.id), eq(negotiations.userId, uid)))
      .returning();
    if (!updated.length) return res.status(404).json({ error: 'Negotiation not found.' });
    return res.json({ negotiation: updated[0] });
  } catch (err) {
    console.error('Update negotiation error:', err);
    return res.status(500).json({ error: 'Could not save negotiation status.' });
  }
});

// ---------- PROPERTIES & EVIDENCE MANAGER ----------

apiRouter.get('/properties', requireAuth, async (req: AuthedRequest, res) => {
  const rows = await db
    .select()
    .from(properties)
    .where(eq(properties.userId, req.userId!))
    .orderBy(desc(properties.createdAt));
  return res.json({ properties: rows });
});

apiRouter.post('/properties', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      nickname: z.string().trim().min(2, 'Please give your rented home a short name.'),
      address: z.string().trim().min(4, 'Please enter the property address.'),
      state: z.string().trim().default('Karnataka'),
      city: z.string().trim().default('Bengaluru'),
      landlordName: z.string().trim().optional(),
      moveInDate: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid property details.' });
    }

    const propId = generateId('prop');
    const inserted = await db
      .insert(properties)
      .values({
        id: propId,
        userId: uid,
        nickname: parsed.data.nickname,
        address: parsed.data.address,
        state: parsed.data.state,
        city: parsed.data.city,
        landlordName: parsed.data.landlordName ?? '',
        moveInDate: parsed.data.moveInDate ?? '',
      })
      .returning();

    // Generate default Move-in and Move-out checklist items
    for (const tpl of EVIDENCE_ROOM_TEMPLATE) {
      await db.insert(evidenceItems).values([
        {
          id: generateId('evi'),
          propertyId: propId,
          userId: uid,
          phase: 'move_in',
          room: tpl.room,
          item: tpl.item,
          status: 'not_done',
          notes: '',
          finalised: false,
        },
        {
          id: generateId('evo'),
          propertyId: propId,
          userId: uid,
          phase: 'move_out',
          room: tpl.room,
          item: tpl.item,
          status: 'not_done',
          notes: '',
          finalised: false,
        },
      ]);
    }

    return res.status(201).json({ property: inserted[0] });
  } catch (err) {
    console.error('Create property error:', err);
    return res.status(500).json({ error: 'Could not save property.' });
  }
});

apiRouter.get('/evidence', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const userProps = await db
      .select()
      .from(properties)
      .where(eq(properties.userId, uid))
      .orderBy(desc(properties.createdAt));

    if (!userProps.length) {
      return res.json({ property: null, properties: [], items: [] });
    }

    const selectedPropId =
      typeof req.query.propertyId === 'string' &&
      userProps.some((p) => p.id === req.query.propertyId)
        ? req.query.propertyId
        : userProps[0].id;
    const property = userProps.find((p) => p.id === selectedPropId)!;

    const items = await db
      .select()
      .from(evidenceItems)
      .where(
        and(eq(evidenceItems.propertyId, property.id), eq(evidenceItems.userId, uid)),
      );

    const itemIds = items.map((i) => i.id);
    const photos =
      itemIds.length > 0
        ? await db
            .select()
            .from(evidencePhotos)
            .where(
              and(
                inArray(evidencePhotos.evidenceItemId, itemIds),
                eq(evidencePhotos.userId, uid),
              ),
            )
            .orderBy(desc(evidencePhotos.serverTimestamp))
        : [];

    const photosByItem = new Map<string, typeof photos>();
    for (const ph of photos) {
      const list = photosByItem.get(ph.evidenceItemId) ?? [];
      list.push(ph);
      photosByItem.set(ph.evidenceItemId, list);
    }

    return res.json({
      property,
      properties: userProps,
      items: items.map((item) => ({
        ...item,
        photos: photosByItem.get(item.id) ?? [],
      })),
    });
  } catch (err) {
    console.error('Load evidence error:', err);
    return res.status(500).json({ error: 'Could not load evidence checklist.' });
  }
});

apiRouter.patch('/evidence/items/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      status: z.enum(['not_done', 'done', 'issue_found']).optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid checklist update.' });

    const updated = await db
      .update(evidenceItems)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(evidenceItems.id, req.params.id), eq(evidenceItems.userId, uid)))
      .returning();

    if (!updated.length) return res.status(404).json({ error: 'Checklist item not found.' });
    return res.json({ item: updated[0] });
  } catch (err) {
    console.error('Update evidence item error:', err);
    return res.status(500).json({ error: 'Could not update checklist item.' });
  }
});

apiRouter.post('/evidence/items/:id/photos', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const itemRows = await db
      .select()
      .from(evidenceItems)
      .where(and(eq(evidenceItems.id, req.params.id), eq(evidenceItems.userId, uid)))
      .limit(1);
    if (!itemRows.length) return res.status(404).json({ error: 'Checklist item not found.' });

    const { fileName, mimeType, dataUrl, deviceTimestamp, caption } = req.body ?? {};
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Please upload a valid JPG or PNG photo.' });
    }
    if (dataUrl.length > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'Photo exceeds size limit.' });
    }

    const sha256Hash = crypto.createHash('sha256').update(dataUrl).digest('hex');
    const inserted = await db
      .insert(evidencePhotos)
      .values({
        id: generateId('eph'),
        evidenceItemId: req.params.id,
        userId: uid,
        fileName: String(fileName || 'evidence_photo.jpg'),
        mimeType: String(mimeType || 'image/jpeg'),
        dataUrl,
        // serverTimestamp is strictly set by database defaultNow(), never user-editable
        deviceTimestamp: String(deviceTimestamp || new Date().toISOString()),
        sha256Hash,
        caption: String(caption || ''),
      })
      .returning();

    // Auto mark item done if it was not_done
    if (itemRows[0].status === 'not_done') {
      await db
        .update(evidenceItems)
        .set({ status: 'done', updatedAt: new Date() })
        .where(eq(evidenceItems.id, req.params.id));
    }

    return res.status(201).json({ photo: inserted[0] });
  } catch (err) {
    console.error('Upload evidence photo error:', err);
    return res.status(500).json({ error: 'Could not upload photo.' });
  }
});

apiRouter.delete('/evidence/photos/:photoId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const photoRows = await db
      .select()
      .from(evidencePhotos)
      .where(and(eq(evidencePhotos.id, req.params.photoId), eq(evidencePhotos.userId, uid)))
      .limit(1);
    if (!photoRows.length) return res.status(404).json({ error: 'Photo not found.' });

    const itemRows = await db
      .select()
      .from(evidenceItems)
      .where(eq(evidenceItems.id, photoRows[0].evidenceItemId))
      .limit(1);
    if (itemRows[0]?.phase === 'move_in' && itemRows[0]?.finalised) {
      return res.status(403).json({
        error: 'Move-in evidence is finalised. Locked photos cannot be deleted (you may still add new photos).',
      });
    }

    await db.delete(evidencePhotos).where(eq(evidencePhotos.id, req.params.photoId));
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete photo error:', err);
    return res.status(500).json({ error: 'Could not delete photo.' });
  }
});

apiRouter.post('/evidence/finalise', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const propertyId = String(req.body?.propertyId || '');
    const propRows = await db
      .select()
      .from(properties)
      .where(and(eq(properties.id, propertyId), eq(properties.userId, uid)))
      .limit(1);
    if (!propRows.length) return res.status(404).json({ error: 'Property not found.' });

    const now = new Date();
    await db
      .update(properties)
      .set({ moveInFinalised: true, moveInFinalisedAt: now, updatedAt: now })
      .where(eq(properties.id, propertyId));
    await db
      .update(evidenceItems)
      .set({ finalised: true, updatedAt: now })
      .where(
        and(
          eq(evidenceItems.propertyId, propertyId),
          eq(evidenceItems.userId, uid),
          eq(evidenceItems.phase, 'move_in'),
        ),
      );

    return res.json({ finalised: true, finalisedAt: now.toISOString() });
  } catch (err) {
    console.error('Finalise move-in error:', err);
    return res.status(500).json({ error: 'Could not finalise move-in evidence.' });
  }
});

apiRouter.patch('/evidence/deductions', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const { propertyId, landlordDeductionsNote } = req.body ?? {};
    const updated = await db
      .update(properties)
      .set({
        landlordDeductionsNote: String(landlordDeductionsNote ?? ''),
        updatedAt: new Date(),
      })
      .where(and(eq(properties.id, String(propertyId)), eq(properties.userId, uid)))
      .returning();
    if (!updated.length) return res.status(404).json({ error: 'Property not found.' });
    return res.json({ property: updated[0] });
  } catch (err) {
    console.error('Save deductions note error:', err);
    return res.status(500).json({ error: 'Could not save deductions note.' });
  }
});

apiRouter.post('/evidence/compare', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      moveInItemId: z.string().min(1),
      moveOutItemId: z.string().min(1),
      moveInPhotoId: z.string().optional(),
      moveOutPhotoId: z.string().optional(),
      language: z.enum(['en', 'kn', 'hi']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please select both Move-in and Move-out items to compare.' });
    }

    const { moveInItemId, moveOutItemId, moveInPhotoId, moveOutPhotoId } = parsed.data;
    const lang = parsed.data.language || req.userProfile?.language || 'en';

    const [miItems, moItems] = await Promise.all([
      db
        .select()
        .from(evidenceItems)
        .where(and(eq(evidenceItems.id, moveInItemId), eq(evidenceItems.userId, uid)))
        .limit(1),
      db
        .select()
        .from(evidenceItems)
        .where(and(eq(evidenceItems.id, moveOutItemId), eq(evidenceItems.userId, uid)))
        .limit(1),
    ]);
    if (!miItems.length || !moItems.length) {
      return res.status(404).json({ error: 'Checklist item not found.' });
    }

    const [miPhotos, moPhotos] = await Promise.all([
      db
        .select()
        .from(evidencePhotos)
        .where(and(eq(evidencePhotos.evidenceItemId, moveInItemId), eq(evidencePhotos.userId, uid)))
        .orderBy(desc(evidencePhotos.serverTimestamp)),
      db
        .select()
        .from(evidencePhotos)
        .where(and(eq(evidencePhotos.evidenceItemId, moveOutItemId), eq(evidencePhotos.userId, uid)))
        .orderBy(desc(evidencePhotos.serverTimestamp)),
    ]);

    const miPhoto = moveInPhotoId
      ? miPhotos.find((p) => p.id === moveInPhotoId) ?? miPhotos[0]
      : miPhotos[0];
    const moPhoto = moveOutPhotoId
      ? moPhotos.find((p) => p.id === moveOutPhotoId) ?? moPhotos[0]
      : moPhotos[0];

    if (!miPhoto || !moPhoto) {
      return res.status(400).json({
        error: 'Upload at least one Move-in photo and one Move-out photo for this room before comparing.',
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI comparison service is not configured.' });
    }

    const allowed = await checkAndIncrementAiQuota(uid);
    if (!allowed) {
      return res.status(429).json({
        error: 'Daily AI analysis limit reached (20 requests/day). You can still compare photos visually side-by-side.',
      });
    }

    const comparison = await runEvidencePhotoComparison({
      room: miItems[0].room,
      item: miItems[0].item,
      moveInDataUrl: miPhoto.dataUrl,
      moveOutDataUrl: moPhoto.dataUrl,
      moveInNotes: miItems[0].notes,
      moveOutNotes: moItems[0].notes,
      language: lang,
    });

    return res.json({ comparison });
  } catch (err) {
    console.error('Evidence compare error:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Could not compare move-in and move-out photos.',
    });
  }
});

// ---------- RENT PLAN, PAYMENTS & REMINDERS ----------

apiRouter.get('/rent', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const [plans, payments, userProps] = await Promise.all([
      db.select().from(rentPlans).where(eq(rentPlans.userId, uid)),
      db
        .select()
        .from(rentPayments)
        .where(eq(rentPayments.userId, uid))
        .orderBy(desc(rentPayments.month)),
      db.select().from(properties).where(eq(properties.userId, uid)),
    ]);

    return res.json({
      plan: plans[0] ?? null,
      payments,
      property: userProps[0] ?? null,
      preferences: {
        notifyRent3d: req.userProfile?.notifyRent3d ?? false,
        notifyRentDue: req.userProfile?.notifyRentDue ?? false,
        notifyExpiryDays: req.userProfile?.notifyExpiryDays ?? 30,
      },
    });
  } catch (err) {
    console.error('Load rent error:', err);
    return res.status(500).json({ error: 'Could not load rent plan.' });
  }
});

apiRouter.post('/rent/plan', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const monthlyRent = Number(req.body?.monthlyRent);
    const dueDay = Number(req.body?.dueDay ?? 5);
    const startDate = String(req.body?.startDate ?? '');
    const endDate = String(req.body?.endDate ?? '');
    const landlordName = String(req.body?.landlordName ?? '').trim();
    const landlordPan = String(req.body?.landlordPan ?? '').trim().toUpperCase();

    const validation = validateRentPlanInput({
      monthlyRent,
      dueDay,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.errors[0] });
    }

    let userProps = await db
      .select()
      .from(properties)
      .where(eq(properties.userId, uid))
      .limit(1);
    let propertyId = userProps[0]?.id;
    if (!propertyId) {
      propertyId = generateId('prop');
      await db.insert(properties).values({
        id: propertyId,
        userId: uid,
        nickname: 'My Rented Home',
        address: req.userProfile?.city || 'Bengaluru',
        state: req.userProfile?.state || 'Karnataka',
        city: req.userProfile?.city || 'Bengaluru',
        landlordName,
      });
    }

    const existing = await db
      .select()
      .from(rentPlans)
      .where(eq(rentPlans.userId, uid))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(rentPlans)
        .set({
          monthlyRent,
          dueDay,
          landlordName,
          landlordPan,
          startDate,
          endDate,
          updatedAt: new Date(),
        })
        .where(eq(rentPlans.id, existing[0].id))
        .returning();
      return res.json({ plan: updated[0] });
    }

    const inserted = await db
      .insert(rentPlans)
      .values({
        id: generateId('rpl'),
        propertyId,
        userId: uid,
        monthlyRent,
        dueDay,
        landlordName,
        landlordPan,
        startDate,
        endDate,
      })
      .returning();

    return res.status(201).json({ plan: inserted[0] });
  } catch (err) {
    console.error('Save rent plan error:', err);
    return res.status(500).json({ error: 'Could not save rent plan.' });
  }
});

apiRouter.post('/rent/payments', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      rentPlanId: z.string().min(1),
      month: z.string().min(4),
      amount: z.number().positive('Rent amount must be a positive number.'),
      paidOn: z.string().min(4),
      method: z.enum(['UPI', 'Cash', 'Bank transfer', 'Other']),
      reference: z.string().optional(),
      status: z.enum(['paid', 'due', 'overdue']).default('paid'),
    });
    const parsed = schema.safeParse({
      ...req.body,
      amount: Number(req.body?.amount),
    });
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment details.' });
    }

    const planRows = await db
      .select()
      .from(rentPlans)
      .where(and(eq(rentPlans.id, parsed.data.rentPlanId), eq(rentPlans.userId, uid)))
      .limit(1);
    if (!planRows.length) return res.status(404).json({ error: 'Rent plan not found.' });

    const existingCount = (
      await db.select().from(rentPayments).where(eq(rentPayments.userId, uid))
    ).length;
    const receiptNo = `NELE-${new Date().getFullYear()}-${String(existingCount + 1).padStart(3, '0')}`;

    const inserted = await db
      .insert(rentPayments)
      .values({
        id: generateId('pay'),
        rentPlanId: parsed.data.rentPlanId,
        userId: uid,
        month: parsed.data.month,
        amount: Math.round(parsed.data.amount),
        paidOn: parsed.data.paidOn,
        method: parsed.data.method,
        reference: parsed.data.reference ?? '',
        receiptNo,
        status: parsed.data.status,
      })
      .returning();

    return res.status(201).json({ payment: inserted[0] });
  } catch (err) {
    console.error('Log rent payment error:', err);
    return res.status(500).json({ error: 'Could not record payment.' });
  }
});

apiRouter.post('/rent/reminders', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const { notifyRent3d, notifyRentDue, notifyExpiryDays } = req.body ?? {};

    await db
      .update(profiles)
      .set({
        notifyRent3d: Boolean(notifyRent3d),
        notifyRentDue: Boolean(notifyRentDue),
        notifyExpiryDays: Number(notifyExpiryDays ?? 30),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, uid));

    const plans = await db.select().from(rentPlans).where(eq(rentPlans.userId, uid)).limit(1);
    const plan = plans[0];

    const created: Array<typeof reminders.$inferSelect> = [];
    if (notifyRent3d) {
      const r = await db
        .insert(reminders)
        .values({
          id: generateId('rem'),
          userId: uid,
          type: 'rent',
          title: 'Rent due in 3 days (Demo: in-app only)',
          body: `Reminder scheduled for monthly rent ₹${(plan?.monthlyRent || 12000).toLocaleString('en-IN')} due on day ${plan?.dueDay || 5}.`,
          linkPath: '/rent',
          relatedId: plan?.id ?? null,
          remindOn: new Date().toISOString().slice(0, 10),
          deliveredInApp: true,
          isRead: false,
          isDemo: true,
        })
        .returning();
      created.push(r[0]);
    }
    if (notifyRentDue) {
      const r = await db
        .insert(reminders)
        .values({
          id: generateId('rem'),
          userId: uid,
          type: 'rent',
          title: 'Rent due today (Demo: in-app only)',
          body: `Reminder scheduled on day ${plan?.dueDay || 5} to pay rent and download your PDF receipt.`,
          linkPath: '/rent',
          relatedId: plan?.id ?? null,
          remindOn: new Date().toISOString().slice(0, 10),
          deliveredInApp: true,
          isRead: false,
          isDemo: true,
        })
        .returning();
      created.push(r[0]);
    }
    if (Number(notifyExpiryDays) > 0) {
      const r = await db
        .insert(reminders)
        .values({
          id: generateId('rem'),
          userId: uid,
          type: 'expiry',
          title: `Agreement expiry alert set: ${Number(notifyExpiryDays)} days before end date (Demo: in-app only)`,
          body: plan?.endDate
            ? `Scheduled alert before your lease ends on ${plan.endDate}.`
            : 'Scheduled alert before your agreement end date.',
          linkPath: '/rent',
          relatedId: plan?.id ?? null,
          remindOn: plan?.endDate || new Date().toISOString().slice(0, 10),
          deliveredInApp: true,
          isRead: false,
          isDemo: true,
        })
        .returning();
      created.push(r[0]);
    }

    return res.json({
      message: 'Reminder scheduled (Demo: in-app only)',
      reminders: created,
    });
  } catch (err) {
    console.error('Schedule reminder error:', err);
    return res.status(500).json({ error: 'Could not schedule reminder.' });
  }
});

// ---------- COMPLAINTS TRACKER ----------

apiRouter.get('/complaints', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const rows = await db
      .select()
      .from(complaints)
      .where(eq(complaints.userId, uid))
      .orderBy(desc(complaints.createdAt));

    const ids = rows.map((c) => c.id);
    const updates =
      ids.length > 0
        ? await db
            .select()
            .from(complaintUpdates)
            .where(inArray(complaintUpdates.complaintId, ids))
            .orderBy(complaintUpdates.createdAt)
        : [];

    const byComp = new Map<string, typeof updates>();
    for (const u of updates) {
      const list = byComp.get(u.complaintId) ?? [];
      list.push(u);
      byComp.set(u.complaintId, list);
    }

    return res.json({
      complaints: rows.map((c) => ({ ...c, updates: byComp.get(c.id) ?? [] })),
    });
  } catch (err) {
    console.error('Load complaints error:', err);
    return res.status(500).json({ error: 'Could not load complaints.' });
  }
});

apiRouter.post('/complaints', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      title: z.string().trim().min(3, 'Please enter a short issue title.'),
      category: z.enum(['Plumbing', 'Electrical', 'Structural', 'Appliance', 'Other']),
      description: z.string().trim().min(5, 'Please describe the issue briefly.'),
      priority: z.enum(['Low', 'Medium', 'High']).default('Medium'),
      photoDataUrls: z.array(z.string()).max(5).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid complaint.' });
    }

    let userProps = await db
      .select()
      .from(properties)
      .where(eq(properties.userId, uid))
      .limit(1);
    let propertyId = userProps[0]?.id;
    if (!propertyId) {
      propertyId = generateId('prop');
      await db.insert(properties).values({
        id: propertyId,
        userId: uid,
        nickname: 'My Rented Home',
        address: req.userProfile?.city || 'Bengaluru',
        state: req.userProfile?.state || 'Karnataka',
        city: req.userProfile?.city || 'Bengaluru',
      });
    }

    const complaintId = generateId('cmp');
    const inserted = await db
      .insert(complaints)
      .values({
        id: complaintId,
        propertyId,
        userId: uid,
        title: parsed.data.title,
        category: parsed.data.category,
        description: parsed.data.description,
        priority: parsed.data.priority,
        status: 'Open',
        photoDataUrls: parsed.data.photoDataUrls,
      })
      .returning();

    const firstUpdate = await db
      .insert(complaintUpdates)
      .values({
        id: generateId('cup'),
        complaintId,
        userId: uid,
        note: 'Complaint logged with server timestamp.',
        status: 'Open',
        photoPaths: [],
      })
      .returning();

    return res.status(201).json({
      complaint: { ...inserted[0], updates: firstUpdate },
    });
  } catch (err) {
    console.error('Create complaint error:', err);
    return res.status(500).json({ error: 'Could not log complaint.' });
  }
});

apiRouter.post('/complaints/:id/updates', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const schema = z.object({
      note: z.string().trim().min(2, 'Please write a brief update note.'),
      status: z.enum(['Open', 'Landlord notified', 'In progress', 'Resolved', 'Escalated']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
    }

    const existing = await db
      .select()
      .from(complaints)
      .where(and(eq(complaints.id, req.params.id), eq(complaints.userId, uid)))
      .limit(1);
    if (!existing.length) return res.status(404).json({ error: 'Complaint not found.' });

    await db
      .update(complaints)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(complaints.id, req.params.id));

    const inserted = await db
      .insert(complaintUpdates)
      .values({
        id: generateId('cup'),
        complaintId: req.params.id,
        userId: uid,
        note: parsed.data.note,
        status: parsed.data.status,
        photoPaths: [],
      })
      .returning();

    return res.status(201).json({ update: inserted[0] });
  } catch (err) {
    console.error('Complaint update error:', err);
    return res.status(500).json({ error: 'Could not add timeline update.' });
  }
});

apiRouter.post('/complaints/:id/draft-reminder', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const rows = await db
      .select()
      .from(complaints)
      .where(and(eq(complaints.id, req.params.id), eq(complaints.userId, uid)))
      .limit(1);
    if (!rows.length) return res.status(404).json({ error: 'Complaint not found.' });
    const prop = await db
      .select()
      .from(properties)
      .where(eq(properties.id, rows[0].propertyId))
      .limit(1);

    const draft = await runComplaintReminderDraft({
      title: rows[0].title,
      category: rows[0].category,
      description: rows[0].description,
      status: rows[0].status,
      landlordName: prop[0]?.landlordName || '',
      language: req.userProfile?.language || 'en',
    });

    return res.json({ draft });
  } catch (err) {
    console.error('Draft complaint reminder error:', err);
    return res.status(500).json({ error: 'Could not draft reminder message.' });
  }
});

// ---------- ASK AI CHATBOT ----------

apiRouter.get('/chat', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.userId!;
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.userId, uid))
    .orderBy(chatMessages.createdAt);
  return res.json({ messages: rows });
});

apiRouter.post('/chat', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const message = String(req.body?.message ?? '').trim();
    const agreementId = req.body?.agreementId ? String(req.body.agreementId) : null;
    if (!message) return res.status(400).json({ error: 'Please type a question.' });

    const userMsg = await db
      .insert(chatMessages)
      .values({
        id: generateId('msg'),
        userId: uid,
        agreementId,
        role: 'user',
        content: message,
      })
      .returning();

    const history = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.userId, uid))
      .orderBy(chatMessages.createdAt);

    let agreementName: string | null = null;
    let matchedClauses: Array<{ clauseNo: string; heading: string; text: string; page: number }> = [];
    let state = req.userProfile?.state || 'Karnataka';

    if (agreementId) {
      const agrRows = await db
        .select()
        .from(agreements)
        .where(and(eq(agreements.id, agreementId), eq(agreements.userId, uid)))
        .limit(1);
      if (agrRows.length) {
        agreementName = agrRows[0].name;
        state = agrRows[0].state;
        const clauseRows = await db
          .select()
          .from(clauses)
          .where(eq(clauses.agreementId, agreementId));
        if (clauseRows.length > 0) {
          const ranked = await semanticSearchCandidates(
            message,
            clauseRows.map((c) => ({
              id: c.id,
              clauseNo: c.clauseNo,
              heading: c.heading,
              text: c.text,
              page: c.page,
            })),
            4,
          );
          matchedClauses = ranked.map(({ clauseNo, heading, text, page }) => ({
            clauseNo,
            heading,
            text,
            page,
          }));
        }
      }
    }

    const verifiedRows = await db
      .select()
      .from(legalKnowledge)
      .where(eq(legalKnowledge.verificationStatus, 'verified'));
    const stateVerified = verifiedRows.filter(
      (e) =>
        e.jurisdiction.toLowerCase() === state.toLowerCase() ||
        e.jurisdiction === 'General (non-state-specific)',
    );

    const replyText = await runAgent4Chatbot({
      question: message,
      history: history.slice(0, -1),
      agreementName,
      matchedClauses,
      verifiedLegalEntries: stateVerified,
      state,
      language: req.userProfile?.language || 'en',
    });

    const assistantMsg = await db
      .insert(chatMessages)
      .values({
        id: generateId('msg'),
        userId: uid,
        agreementId,
        role: 'assistant',
        content: replyText,
      })
      .returning();

    return res.json({
      userMessage: userMsg[0],
      assistantMessage: assistantMsg[0],
    });
  } catch (err) {
    console.error('Ask AI error:', err);
    return res.status(500).json({
      error: 'Could not get an answer right now. Please try again in a moment.',
    });
  }
});

apiRouter.delete('/chat', requireAuth, async (req: AuthedRequest, res) => {
  await db.delete(chatMessages).where(eq(chatMessages.userId, req.userId!));
  return res.json({ cleared: true });
});

// ---------- REMINDERS / NOTIFICATION BELL ----------

apiRouter.get('/reminders', requireAuth, async (req: AuthedRequest, res) => {
  const rows = await db
    .select()
    .from(reminders)
    .where(eq(reminders.userId, req.userId!))
    .orderBy(desc(reminders.createdAt));
  return res.json({ reminders: rows });
});

apiRouter.patch('/reminders/:id/read', requireAuth, async (req: AuthedRequest, res) => {
  await db
    .update(reminders)
    .set({ isRead: true })
    .where(and(eq(reminders.id, req.params.id), eq(reminders.userId, req.userId!)));
  return res.json({ ok: true });
});

apiRouter.post('/reminders/read-all', requireAuth, async (req: AuthedRequest, res) => {
  await db
    .update(reminders)
    .set({ isRead: true })
    .where(eq(reminders.userId, req.userId!));
  return res.json({ ok: true });
});

// ---------- LEGAL KNOWLEDGE & ADMIN (/admin/legal) ----------

apiRouter.get('/legal-knowledge', requireAuth, async (_req, res) => {
  await ensureLegalKnowledgeSeeded();
  const rows = await db.select().from(legalKnowledge).orderBy(legalKnowledge.jurisdiction, legalKnowledge.topic);
  return res.json({ entries: rows });
});

apiRouter.patch('/legal-knowledge/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.userProfile?.role !== 'admin') {
      return res.status(403).json({ error: 'Only admin accounts can verify legal knowledge entries.' });
    }
    const schema = z.object({
      title: z.string().trim().min(2).optional(),
      summary: z.string().optional(),
      sourceName: z.string().optional(),
      sourceUrl: z.string().nullable().optional(),
      retrievedOn: z.string().nullable().optional(),
      verificationStatus: z.enum(['needs_verification', 'verified']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid legal knowledge update.' });

    const updated = await db
      .update(legalKnowledge)
      .set({
        ...parsed.data,
        reviewedBy: req.userProfile.email,
        updatedAt: new Date(),
      })
      .where(eq(legalKnowledge.id, req.params.id))
      .returning();

    if (!updated.length) return res.status(404).json({ error: 'Entry not found.' });
    return res.json({ entry: updated[0] });
  } catch (err) {
    console.error('Update legal knowledge error:', err);
    return res.status(500).json({ error: 'Could not update legal entry.' });
  }
});

// ---------- GOOGLE DRIVE INTEGRATION (Client Bearer Token -> Drive v3) ----------

apiRouter.get('/drive/files', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const driveToken = String(req.headers['x-drive-access-token'] ?? '').trim();
    if (!driveToken) {
      return res.status(401).json({
        error: 'Please sign in with Google to browse your Google Drive files.',
        needsDriveAuth: true,
      });
    }

    const q = encodeURIComponent(
      "(mimeType='application/pdf' or mimeType='image/jpeg' or mimeType='image/png' or mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document') and trashed=false",
    );
    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=20&fields=files(id,name,mimeType,size,modifiedTime)`,
      {
        headers: { Authorization: `Bearer ${driveToken}` },
      },
    );
    if (!driveRes.ok) {
      return res.status(driveRes.status).json({
        error: 'Could not list Google Drive files. Please reconnect Google Drive.',
        needsDriveAuth: driveRes.status === 401,
      });
    }
    const data = (await driveRes.json()) as { files?: unknown[] };
    return res.json({ files: data.files ?? [] });
  } catch (err) {
    console.error('Drive list error:', err);
    return res.status(500).json({ error: 'Failed to contact Google Drive.' });
  }
});

apiRouter.post('/drive/import', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.userId!;
    const driveToken = String(req.headers['x-drive-access-token'] ?? '').trim();
    const { fileId, fileName, mimeType, state, landlordName } = req.body ?? {};
    if (!driveToken || !fileId) {
      return res.status(400).json({ error: 'Google Drive authorization and file ID are required.' });
    }
    // Validate fileId format strictly (alphanumeric, hyphen, underscore)
    if (!/^[a-zA-Z0-9_-]{5,120}$/.test(String(fileId))) {
      return res.status(400).json({ error: 'Invalid Google Drive file identifier.' });
    }

    const fileRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(fileId))}?alt=media`,
      { headers: { Authorization: `Bearer ${driveToken}` } },
    );
    if (!fileRes.ok) {
      return res.status(400).json({ error: 'Could not download file from Google Drive.' });
    }
    const arrayBuf = await fileRes.arrayBuffer();
    if (arrayBuf.byteLength > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'Google Drive file exceeds 10 MB limit.' });
    }
    const base64Data = Buffer.from(arrayBuf).toString('base64');
    const ocr = await extractTextFromDocument(
      base64Data,
      String(mimeType || 'application/pdf'),
      String(fileName || 'Drive Agreement'),
    );

    const agreementId = generateId('agr');
    const needsReview = ocr.text.length < 200 || ocr.confidence < 0.65;
    const inserted = await db
      .insert(agreements)
      .values({
        id: agreementId,
        userId: uid,
        name: String(fileName || 'Google Drive Agreement').replace(/\.[^.]+$/, ''),
        filePath: `gdrive://${fileId}`,
        fileType: String(mimeType || 'application/pdf'),
        fileSize: arrayBuf.byteLength,
        extractedText: ocr.text,
        status: needsReview ? 'needs_review' : 'processing',
        ocrConfidence: ocr.confidence,
        state: String(state || req.userProfile?.state || 'Karnataka'),
        landlordName: String(landlordName || ''),
        isSample: false,
      })
      .returning();

    if (!needsReview) {
      await runFullAnalysisOnAgreement(inserted[0], uid, req.userProfile?.language || 'en');
    }

    return res.status(201).json({
      agreement: inserted[0],
      needsReview,
    });
  } catch (err) {
    console.error('Drive import error:', err);
    return res.status(500).json({ error: 'Could not import agreement from Google Drive.' });
  }
});

apiRouter.post('/drive/export', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const driveToken = String(req.headers['x-drive-access-token'] ?? '').trim();
    const { fileName, mimeType, base64Content } = req.body ?? {};
    if (!driveToken || !fileName || !base64Content) {
      return res.status(400).json({ error: 'Google Drive token, file name, and file content are required.' });
    }

    const boundary = `nele_boundary_${Date.now()}`;
    const metadata = JSON.stringify({
      name: String(fileName),
      mimeType: String(mimeType || 'application/pdf'),
    });
    const fileBuf = Buffer.from(String(base64Content), 'base64');
    const multipartBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${String(mimeType || 'application/pdf')}\r\n\r\n`,
      ),
      fileBuf,
      Buffer.from(`\r\n--${boundary}--`),
    ]);

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${driveToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      },
    );
    if (!uploadRes.ok) {
      return res.status(uploadRes.status).json({
        error: 'Could not save file to Google Drive. Please reconnect Google Drive.',
      });
    }
    const created = await uploadRes.json();
    return res.status(201).json({ file: created });
  } catch (err) {
    console.error('Drive export error:', err);
    return res.status(500).json({ error: 'Failed to export report to Google Drive.' });
  }
});

// Public sample preview endpoint for the Landing Page ("What you get" static preview)
apiRouter.get('/public/sample-preview', (_req, res) => {
  return res.json({
    agreementName: 'Koramangala 1BHK Rental Agreement (Sample)',
    state: 'Karnataka',
    counts: { high: 3, medium: 6, low: 1 },
    sampleSnippet: SAMPLE_AGREEMENT_TEXT.slice(0, 360),
  });
});
