import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  state: text('state').notNull().default('Karnataka'),
  city: text('city').notNull().default('Bengaluru'),
  language: text('language').notNull().default('en'), // en | kn | hi
  role: text('role').notNull().default('tenant'), // tenant | admin
  onboardingDone: boolean('onboarding_done').notNull().default(false),
  firstGoal: text('first_goal').notNull().default('review'), // review | evidence | rent
  notifyRent3d: boolean('notify_rent_3d').notNull().default(false),
  notifyRentDue: boolean('notify_rent_due').notNull().default(false),
  notifyExpiryDays: integer('notify_expiry_days').notNull().default(30),
  dailyAiCount: integer('daily_ai_count').notNull().default(0),
  dailyAiDate: text('daily_ai_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  token: text('token').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  used: boolean('used').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const properties = pgTable('properties', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  nickname: text('nickname').notNull(),
  address: text('address').notNull(),
  state: text('state').notNull().default('Karnataka'),
  city: text('city').notNull().default('Bengaluru'),
  landlordName: text('landlord_name').notNull().default(''),
  landlordContact: text('landlord_contact').notNull().default(''),
  moveInDate: text('move_in_date').notNull().default(''),
  moveOutDate: text('move_out_date').notNull().default(''),
  moveInFinalised: boolean('move_in_finalised').notNull().default(false),
  moveInFinalisedAt: timestamp('move_in_finalised_at'),
  landlordDeductionsNote: text('landlord_deductions_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agreements = pgTable('agreements', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  propertyId: text('property_id').references(() => properties.id, {
    onDelete: 'set null',
  }),
  name: text('name').notNull(),
  filePath: text('file_path').notNull().default(''),
  fileType: text('file_type').notNull().default('text/plain'),
  fileSize: integer('file_size').notNull().default(0),
  extractedText: text('extracted_text').notNull().default(''),
  status: text('status').notNull().default('ready'), // processing | ready | needs_review | failed
  ocrConfidence: real('ocr_confidence').notNull().default(1),
  state: text('state').notNull().default('Karnataka'),
  landlordName: text('landlord_name').notNull().default(''),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  analysedAt: timestamp('analysed_at'),
  modelVersion: text('model_version').notNull().default('gemini-4-hydrogen'),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agreementTerms = pgTable('agreement_terms', {
  id: text('id').primaryKey(),
  agreementId: text('agreement_id')
    .notNull()
    .references(() => agreements.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  value: text('value'),
  unit: text('unit'),
  sourceQuote: text('source_quote').notNull().default(''),
  page: integer('page').notNull().default(1),
  confidence: text('confidence').notNull().default('not_found'), // high | medium | low | not_found
  userEdited: boolean('user_edited').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const clauses = pgTable('clauses', {
  id: text('id').primaryKey(),
  agreementId: text('agreement_id')
    .notNull()
    .references(() => agreements.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  clauseNo: text('clause_no').notNull(),
  heading: text('heading').notNull().default(''),
  text: text('text').notNull(),
  page: integer('page').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const legalKnowledge = pgTable('legal_knowledge', {
  id: text('id').primaryKey(),
  jurisdiction: text('jurisdiction').notNull(),
  topic: text('topic').notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  sourceName: text('source_name').notNull().default(''),
  sourceUrl: text('source_url'),
  retrievedOn: text('retrieved_on'),
  verificationStatus: text('verification_status')
    .notNull()
    .default('needs_verification'), // needs_verification | verified
  reviewedBy: text('reviewed_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const risks = pgTable('risks', {
  id: text('id').primaryKey(),
  agreementId: text('agreement_id')
    .notNull()
    .references(() => agreements.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  clauseId: text('clause_id').references(() => clauses.id, {
    onDelete: 'set null',
  }),
  ruleId: text('rule_id').notNull(),
  category: text('category').notNull(),
  title: text('title').notNull().default(''),
  severity: text('severity').notNull().default('Medium'), // High | Medium | Low
  why: text('why').notNull(),
  quotedText: text('quoted_text').notNull().default(''),
  legalEntryId: text('legal_entry_id').references(() => legalKnowledge.id, {
    onDelete: 'set null',
  }),
  legalStatus: text('legal_status').notNull().default('no_verified_source'), // verified_source | no_verified_source | not_applicable
  confidence: text('confidence').notNull().default('medium'), // high | medium | low
  negotiateFlag: boolean('negotiate_flag').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const negotiations = pgTable('negotiations', {
  id: text('id').primaryKey(),
  riskId: text('risk_id')
    .notNull()
    .references(() => risks.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  tone: text('tone').notNull().default('Polite'), // Polite | Firm | Short
  alternativeClause: text('alternative_clause').notNull().default(''),
  reason: text('reason').notNull().default(''),
  messageText: text('message_text').notNull().default(''),
  channel: text('channel').notNull().default('WhatsApp'), // WhatsApp | Email | Formal letter
  status: text('status').notNull().default('Not started'), // Not started | Message sent | Landlord agreed | Landlord refused | Compromise
  note: text('note').notNull().default(''),
  updatedDate: text('updated_date').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const evidenceItems = pgTable('evidence_items', {
  id: text('id').primaryKey(),
  propertyId: text('property_id')
    .notNull()
    .references(() => properties.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  phase: text('phase').notNull().default('move_in'), // move_in | move_out
  room: text('room').notNull(),
  item: text('item').notNull(),
  status: text('status').notNull().default('not_done'), // not_done | done | issue_found
  notes: text('notes').notNull().default(''),
  finalised: boolean('finalised').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const evidencePhotos = pgTable('evidence_photos', {
  id: text('id').primaryKey(),
  evidenceItemId: text('evidence_item_id')
    .notNull()
    .references(() => evidenceItems.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  dataUrl: text('data_url').notNull(),
  serverTimestamp: timestamp('server_timestamp').defaultNow().notNull(),
  deviceTimestamp: text('device_timestamp').notNull().default(''),
  sha256Hash: text('sha256_hash').notNull(),
  caption: text('caption').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rentPlans = pgTable('rent_plans', {
  id: text('id').primaryKey(),
  propertyId: text('property_id')
    .notNull()
    .references(() => properties.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  agreementId: text('agreement_id').references(() => agreements.id, {
    onDelete: 'set null',
  }),
  monthlyRent: integer('monthly_rent').notNull().default(0),
  dueDay: integer('due_day').notNull().default(5),
  landlordName: text('landlord_name').notNull().default(''),
  landlordPan: text('landlord_pan').notNull().default(''),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rentPayments = pgTable('rent_payments', {
  id: text('id').primaryKey(),
  rentPlanId: text('rent_plan_id')
    .notNull()
    .references(() => rentPlans.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  month: text('month').notNull(), // e.g. 2026-11
  amount: integer('amount').notNull(),
  paidOn: text('paid_on').notNull().default(''),
  method: text('method').notNull().default('UPI'), // UPI | Cash | Bank transfer | Other
  reference: text('reference').notNull().default(''),
  receiptNo: text('receipt_no').notNull().default(''),
  status: text('status').notNull().default('paid'), // paid | due | overdue
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const complaints = pgTable('complaints', {
  id: text('id').primaryKey(),
  propertyId: text('property_id')
    .notNull()
    .references(() => properties.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: text('category').notNull().default('Plumbing'), // Plumbing | Electrical | Structural | Appliance | Other
  description: text('description').notNull(),
  priority: text('priority').notNull().default('Medium'), // Low | Medium | High
  status: text('status').notNull().default('Open'), // Open | Landlord notified | In progress | Resolved | Escalated
  photoDataUrls: jsonb('photo_data_urls').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const complaintUpdates = pgTable('complaint_updates', {
  id: text('id').primaryKey(),
  complaintId: text('complaint_id')
    .notNull()
    .references(() => complaints.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  note: text('note').notNull(),
  status: text('status').notNull(),
  photoPaths: jsonb('photo_paths').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reminders = pgTable('reminders', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // rent | expiry | risk
  title: text('title').notNull(),
  body: text('body').notNull(),
  linkPath: text('link_path').notNull().default('/dashboard'),
  relatedId: text('related_id'),
  remindOn: text('remind_on').notNull(),
  deliveredInApp: boolean('delivered_in_app').notNull().default(true),
  isRead: boolean('is_read').notNull().default(false),
  isDemo: boolean('is_demo').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  agreementId: text('agreement_id').references(() => agreements.id, {
    onDelete: 'set null',
  }),
  role: text('role').notNull(), // user | assistant
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const profilesRelations = relations(profiles, ({ many }) => ({
  properties: many(properties),
  agreements: many(agreements),
  reminders: many(reminders),
  chatMessages: many(chatMessages),
}));

export const propertiesRelations = relations(properties, ({ one, many }) => ({
  owner: one(profiles, {
    fields: [properties.userId],
    references: [profiles.id],
  }),
  agreements: many(agreements),
  evidenceItems: many(evidenceItems),
  rentPlans: many(rentPlans),
  complaints: many(complaints),
}));

export const agreementsRelations = relations(agreements, ({ one, many }) => ({
  owner: one(profiles, {
    fields: [agreements.userId],
    references: [profiles.id],
  }),
  property: one(properties, {
    fields: [agreements.propertyId],
    references: [properties.id],
  }),
  terms: many(agreementTerms),
  clauses: many(clauses),
  risks: many(risks),
}));
