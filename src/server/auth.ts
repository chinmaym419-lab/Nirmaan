import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq, and, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agreements,
  agreementTerms,
  clauses,
  complaints,
  complaintUpdates,
  evidenceItems,
  evidencePhotos,
  legalKnowledge,
  negotiations,
  profiles,
  properties,
  reminders,
  rentPayments,
  rentPlans,
  risks,
  sessions,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  EVIDENCE_ROOM_TEMPLATE,
  LEGAL_KNOWLEDGE_SEEDS,
  makeSvgSamplePhotoDataUrl,
  SAMPLE_AGREEMENT_NAME,
  SAMPLE_AGREEMENT_TEXT,
  SAMPLE_EXTRACTED_TERMS,
} from '../lib/sampleData.ts';
import {
  runDeterministicRules,
  splitIntoClauses,
} from '../lib/rulesEngine.ts';

export const ADMIN_EMAILS = new Set([
  'kcetguru@gmail.com',
  'admin@clauseguard.test',
  'demo@clauseguard.test',
]);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    token,
    userId,
    expiresAt,
  });
  return token;
}

export interface AuthedRequest extends Request {
  userId?: string;
  userProfile?: typeof profiles.$inferSelect;
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }

  try {
    // 1. Check server session table first (fast path for email/password & demo sessions)
    const now = new Date();
    const sessionRows = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.token, token), gt(sessions.expiresAt, now)))
      .limit(1);

    if (sessionRows.length > 0) {
      const profileRows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, sessionRows[0].userId))
        .limit(1);
      if (profileRows.length > 0) {
        req.userId = profileRows[0].id;
        req.userProfile = profileRows[0];
        return next();
      }
    }

    // 2. Fall back to verifying Firebase Auth ID Token (Google Sign-In)
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || `${decoded.uid}@google.user`).toLowerCase();
    const fullName = decoded.name || email.split('@')[0];
    const role = ADMIN_EMAILS.has(email) ? 'admin' : 'tenant';

    // Check if an account already exists with this email or uid
    const existingByUid = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, decoded.uid))
      .limit(1);

    if (existingByUid.length > 0) {
      req.userId = existingByUid[0].id;
      req.userProfile = existingByUid[0];
      return next();
    }

    const existingByEmail = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);

    if (existingByEmail.length > 0) {
      req.userId = existingByEmail[0].id;
      req.userProfile = existingByEmail[0];
      return next();
    }

    const inserted = await db
      .insert(profiles)
      .values({
        id: decoded.uid,
        email,
        fullName,
        role,
        state: 'Karnataka',
        city: 'Bengaluru',
        language: 'en',
        onboardingDone: false,
      })
      .onConflictDoUpdate({
        target: profiles.email,
        set: { fullName, updatedAt: new Date() },
      })
      .returning();

    req.userId = inserted[0].id;
    req.userProfile = inserted[0];
    return next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
}

export async function ensureLegalKnowledgeSeeded(): Promise<void> {
  try {
    const existing = await db.select({ id: legalKnowledge.id }).from(legalKnowledge).limit(1);
    if (existing.length > 0) return;

    for (const seed of LEGAL_KNOWLEDGE_SEEDS) {
      await db
        .insert(legalKnowledge)
        .values({
          id: seed.id,
          jurisdiction: seed.jurisdiction,
          topic: seed.topic,
          title: seed.title,
          summary: seed.summary,
          sourceName: seed.sourceName,
          sourceUrl: seed.sourceUrl,
          retrievedOn: seed.retrievedOn,
          verificationStatus: seed.verificationStatus,
          reviewedBy: seed.reviewedBy,
        })
        .onConflictDoNothing();
    }
  } catch (err) {
    console.error('Failed to seed legal knowledge:', err);
  }
}

/**
 * Seeds a complete, realistic sample agreement (with deterministic risks, clauses, terms,
 * property, 6-month rent history, 2 complaints, and half-finished move-in checklist with 4 sample photos)
 * for a given userId. Used by "Try with sample agreement" and demo login.
 */
export async function seedSampleAgreementForUser(
  userId: string,
  includeFullDemoWorkspace = false,
): Promise<{ agreementId: string; propertyId: string }> {
  await ensureLegalKnowledgeSeeded();

  // Check if user already has a sample agreement
  const existingSample = await db
    .select()
    .from(agreements)
    .where(and(eq(agreements.userId, userId), eq(agreements.isSample, true)))
    .limit(1);

  if (existingSample.length > 0) {
    const existingProps = await db
      .select()
      .from(properties)
      .where(eq(properties.userId, userId))
      .limit(1);
    return {
      agreementId: existingSample[0].id,
      propertyId: existingProps[0]?.id ?? '',
    };
  }

  // Ensure a property exists
  let existingProps = await db
    .select()
    .from(properties)
    .where(eq(properties.userId, userId))
    .limit(1);

  let propertyId = existingProps[0]?.id;
  if (!propertyId) {
    propertyId = generateId('prop');
    await db.insert(properties).values({
      id: propertyId,
      userId,
      nickname: 'Koramangala 1BHK — Flat 204',
      address: 'Flat 204, Sri Sai Residency, 4th Block Koramangala, Bengaluru 560034',
      state: 'Karnataka',
      city: 'Bengaluru',
      landlordName: 'Mr. Ramesh Rao',
      landlordContact: 'landlord.sample@example.test',
      moveInDate: '2026-06-01',
    });
  }

  // Create sample agreement
  const agreementId = generateId('agr');
  await db.insert(agreements).values({
    id: agreementId,
    userId,
    propertyId,
    name: SAMPLE_AGREEMENT_NAME,
    filePath: `agreements/${userId}/${agreementId}/sample_agreement.txt`,
    fileType: 'application/pdf',
    fileSize: SAMPLE_AGREEMENT_TEXT.length,
    extractedText: SAMPLE_AGREEMENT_TEXT,
    status: 'ready',
    ocrConfidence: 0.99,
    state: 'Karnataka',
    landlordName: 'Mr. Ramesh Rao',
    startDate: '2026-06-01',
    endDate: '2027-04-30',
    analysedAt: new Date(),
    modelVersion: 'Sample result (Deterministic rules + Gemini ready)',
    isSample: true,
  });

  // Insert 11 extracted terms
  for (const term of SAMPLE_EXTRACTED_TERMS) {
    await db.insert(agreementTerms).values({
      id: generateId('term'),
      agreementId,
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

  // Split clauses & save
  const parsedClauses = splitIntoClauses(SAMPLE_AGREEMENT_TEXT);
  const clauseIdByNo = new Map<string, string>();
  for (const c of parsedClauses) {
    const cId = generateId('cls');
    clauseIdByNo.set(c.clauseNo, cId);
    await db.insert(clauses).values({
      id: cId,
      agreementId,
      userId,
      clauseNo: c.clauseNo,
      heading: c.heading,
      text: c.text,
      page: c.page,
    });
  }

  // Run deterministic rules and save risks
  const verifiedEntries = await db
    .select()
    .from(legalKnowledge)
    .where(eq(legalKnowledge.verificationStatus, 'verified'));

  const ruleFindings = runDeterministicRules(
    parsedClauses,
    SAMPLE_EXTRACTED_TERMS,
    SAMPLE_AGREEMENT_TEXT,
  );

  let firstHighRiskId: string | null = null;
  for (const rf of ruleFindings) {
    const matchedLegal = verifiedEntries.find(
      (e) =>
        (e.jurisdiction === 'Karnataka' ||
          e.jurisdiction === 'General (non-state-specific)') &&
        e.topic === rf.topic,
    );
    const rId = generateId('rsk');
    const isHigh = rf.severity === 'High';
    if (isHigh && !firstHighRiskId) firstHighRiskId = rId;

    await db.insert(risks).values({
      id: rId,
      agreementId,
      userId,
      clauseId: rf.clauseNo ? (clauseIdByNo.get(rf.clauseNo) ?? null) : null,
      ruleId: rf.ruleId,
      category: rf.category,
      title: rf.title,
      severity: rf.severity,
      why: rf.why,
      quotedText: rf.quotedText,
      legalEntryId: matchedLegal?.id ?? null,
      legalStatus: matchedLegal ? 'verified_source' : 'no_verified_source',
      confidence: rf.confidence,
      negotiateFlag: isHigh,
    });

    if (isHigh) {
      await db.insert(negotiations).values({
        id: generateId('neg'),
        riskId: rId,
        userId,
        tone: 'Polite',
        alternativeClause:
          rf.ruleId === 'RULE_01_DEPOSIT_FORFEITURE'
            ? 'In case of early exit during the lock-in period, the Tenant may vacate by providing 1 month prior written notice or paying 1 month rent in lieu of notice, and the balance security deposit shall be refunded within 15 days after deducting actual unpaid dues.'
            : rf.ruleId === 'RULE_05_ASYMMETRIC_NOTICE'
              ? 'Either party (Tenant or Landlord) may terminate this agreement after the lock-in period by providing a mutual 1-month prior written notice.'
              : 'Deductions from the security deposit shall be limited strictly to unpaid rent, utility dues, and verified repair costs for damages beyond normal wear and tear, supported by actual receipts.',
        reason:
          'Balances protection for both landlord and tenant with clear, predictable terms.',
        messageText: `Hello Mr. Ramesh Rao, thank you for sharing the draft rental agreement for Flat 204. Before signing, could we please review Clause ${rf.clauseNo || ''} regarding ${rf.category.toLowerCase()}? Making this clause mutual and clearly defined will give both of us peace of mind. Happy to discuss over a quick call.`,
        channel: 'WhatsApp',
        status: 'Not started',
        note: '',
        updatedDate: new Date().toISOString().slice(0, 10),
      });
    }
  }

  // Create Rent Plan + 6 months rent history if full demo workspace or none exists
  const existingPlans = await db
    .select()
    .from(rentPlans)
    .where(eq(rentPlans.userId, userId))
    .limit(1);

  if (existingPlans.length === 0) {
    const planId = generateId('rpl');
    await db.insert(rentPlans).values({
      id: planId,
      propertyId,
      userId,
      agreementId,
      monthlyRent: 12000,
      dueDay: 5,
      landlordName: 'Mr. Ramesh Rao',
      landlordPan: '',
      startDate: '2026-06-01',
      endDate: '2027-04-30',
    });

    if (includeFullDemoWorkspace) {
      const months = [
        { month: '2026-06', paidOn: '2026-06-04', ref: 'UPI6048821', status: 'paid' },
        { month: '2026-07', paidOn: '2026-07-03', ref: 'UPI7031942', status: 'paid' },
        { month: '2026-08', paidOn: '2026-08-05', ref: 'UPI8054109', status: 'paid' },
        { month: '2026-09', paidOn: '2026-09-04', ref: 'UPI9047712', status: 'paid' },
        { month: '2026-10', paidOn: '2026-10-05', ref: 'UPI1005921', status: 'paid' },
        { month: '2026-11', paidOn: '2026-11-04', ref: 'UPI1104650', status: 'paid' },
      ];
      for (let i = 0; i < months.length; i++) {
        const m = months[i];
        await db.insert(rentPayments).values({
          id: generateId('pay'),
          rentPlanId: planId,
          userId,
          month: m.month,
          amount: 12000,
          paidOn: m.paidOn,
          method: 'UPI',
          reference: m.ref,
          receiptNo: `NELE-2026-${String(i + 1).padStart(3, '0')}`,
          status: m.status,
        });
      }
    }
  }

  // Create Move-in & Move-out checklist items
  const existingEv = await db
    .select()
    .from(evidenceItems)
    .where(eq(evidenceItems.propertyId, propertyId))
    .limit(1);

  if (existingEv.length === 0) {
    const samplePhotoLabels = [
      { idx: 0, label: 'Living Room East Wall', detail: 'Minor scuff mark near switchboard noted on move-in' },
      { idx: 2, label: 'Bedroom Wardrobe & AC', detail: 'Wardrobe hinge slightly loose; documented before occupancy' },
      { idx: 4, label: 'Kitchen Sink & Counter', detail: 'Clean granite slab, tap functioning normally' },
      { idx: 8, label: 'BESCOM Meter Reading', detail: 'Opening reading: 04821 kWh on 01 June 2026' },
    ];

    for (let i = 0; i < EVIDENCE_ROOM_TEMPLATE.length; i++) {
      const tpl = EVIDENCE_ROOM_TEMPLATE[i];
      const moveInId = generateId('evi');
      const isDone = includeFullDemoWorkspace && i < 6;
      const isIssue = includeFullDemoWorkspace && (i === 0 || i === 2);

      await db.insert(evidenceItems).values({
        id: moveInId,
        propertyId,
        userId,
        phase: 'move_in',
        room: tpl.room,
        item: tpl.item,
        status: isIssue ? 'issue_found' : isDone ? 'done' : 'not_done',
        notes: isIssue
          ? 'Pre-existing minor mark recorded on move-in day to avoid deposit deduction later.'
          : isDone
            ? 'Checked and in good condition.'
            : '',
        finalised: false,
      });

      const samplePhoto = includeFullDemoWorkspace
        ? samplePhotoLabels.find((p) => p.idx === i)
        : undefined;
      if (samplePhoto) {
        const dataUrl = makeSvgSamplePhotoDataUrl(samplePhoto.label, samplePhoto.detail);
        const sha256Hash = crypto.createHash('sha256').update(dataUrl).digest('hex');
        await db.insert(evidencePhotos).values({
          id: generateId('eph'),
          evidenceItemId: moveInId,
          userId,
          fileName: `${tpl.room.toLowerCase().replace(/\s+/g, '_')}_movein.svg`,
          mimeType: 'image/svg+xml',
          dataUrl,
          deviceTimestamp: '2026-06-01T10:15:00+05:30',
          sha256Hash,
          caption: samplePhoto.detail,
        });
      }

      await db.insert(evidenceItems).values({
        id: generateId('evo'),
        propertyId,
        userId,
        phase: 'move_out',
        room: tpl.room,
        item: tpl.item,
        status: 'not_done',
        notes: '',
        finalised: false,
      });
    }
  }

  // Create 2 sample complaints (one resolved, one in progress) for demo workspace
  if (includeFullDemoWorkspace) {
    const existingComp = await db
      .select()
      .from(complaints)
      .where(eq(complaints.userId, userId))
      .limit(1);

    if (existingComp.length === 0) {
      const c1Id = generateId('cmp');
      await db.insert(complaints).values({
        id: c1Id,
        propertyId,
        userId,
        title: 'Bathroom geyser thermostat tripping',
        category: 'Electrical',
        description: 'Geyser MCB trips after 3 minutes of heating. Reported to owner.',
        priority: 'High',
        status: 'Resolved',
        photoDataUrls: [],
      });
      await db.insert(complaintUpdates).values([
        {
          id: generateId('cup'),
          complaintId: c1Id,
          userId,
          note: 'Shared photo of tripped MCB with Mr. Ramesh Rao on WhatsApp.',
          status: 'Landlord notified',
          photoPaths: [],
        },
        {
          id: generateId('cup'),
          complaintId: c1Id,
          userId,
          note: 'Electrician replaced thermostat coil; landlord covered the repair bill.',
          status: 'Resolved',
          photoPaths: [],
        },
      ]);

      const c2Id = generateId('cmp');
      await db.insert(complaints).values({
        id: c2Id,
        propertyId,
        userId,
        title: 'Kitchen sink drainage slow leak under cabinet',
        category: 'Plumbing',
        description: 'Water drips slowly from the PVC trap joint underneath the sink when draining.',
        priority: 'Medium',
        status: 'In progress',
        photoDataUrls: [],
      });
      await db.insert(complaintUpdates).values({
        id: generateId('cup'),
        complaintId: c2Id,
        userId,
        note: 'Reminded landlord on WhatsApp; plumber visit promised for weekend.',
        status: 'In progress',
        photoPaths: [],
      });
    }
  }

  // Create helpful in-app reminders
  const highCount = ruleFindings.filter((r) => r.severity === 'High').length;
  await db.insert(reminders).values([
    {
      id: generateId('rem'),
      userId,
      type: 'risk',
      title: `${highCount} high-risk clauses to review`,
      body: `Sample agreement "${SAMPLE_AGREEMENT_NAME}" has ${highCount} high-risk clauses ready for review.`,
      linkPath: `/agreements/${agreementId}`,
      relatedId: agreementId,
      remindOn: new Date().toISOString().slice(0, 10),
      deliveredInApp: true,
      isRead: false,
      isDemo: false,
    },
    {
      id: generateId('rem'),
      userId,
      type: 'rent',
      title: 'Monthly rent due on the 5th (Demo: in-app only)',
      body: 'Reminder scheduled for Rs. 12,000 monthly rent to Mr. Ramesh Rao.',
      linkPath: '/rent',
      relatedId: propertyId,
      remindOn: '2026-12-05',
      deliveredInApp: true,
      isRead: false,
      isDemo: true,
    },
  ]);

  return { agreementId, propertyId };
}
