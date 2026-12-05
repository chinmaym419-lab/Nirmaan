import type { ExtractedTermInput } from './rulesEngine.ts';

export const INDIAN_STATES = [
  'Karnataka',
  'Maharashtra',
  'Delhi (NCT)',
  'Tamil Nadu',
  'Telangana',
  'Kerala',
  'Gujarat',
  'Uttar Pradesh',
  'West Bengal',
  'Haryana',
  'Rajasthan',
  'Punjab',
  'Madhya Pradesh',
  'Andhra Pradesh',
  'Odisha',
  'Bihar',
  'Assam',
  'Goa',
  'Chandigarh',
  'Other State / UT',
];

export const SAMPLE_AGREEMENT_NAME = 'Koramangala 1BHK Rental Agreement (Sample)';

export const SAMPLE_AGREEMENT_TEXT = `--- Page 1 ---
RESIDENTIAL RENTAL AGREEMENT (DRAFT)

This Rental Agreement is made on 01 June 2026 between Mr. Ramesh Rao ("Landlord") and the Tenant for Flat 204, Sri Sai Residency, 4th Block Koramangala, Bengaluru, Karnataka.

1. Term of Tenancy: This tenancy commences on 01 June 2026 and shall remain in effect for 11 months ending on 30 April 2027.

2. Monthly Rent: The Tenant agrees to pay a monthly rent of Rs. 12,000 (Rupees Twelve Thousand only) on or before the 5th day of every English calendar month via UPI or bank transfer.

3. Security Deposit: The Tenant shall deposit an interest-free security deposit of Rs. 50,000 (Rupees Fifty Thousand only) with the Landlord prior to taking possession of the flat.

4. Lock-in Period and Early Exit: There shall be a mandatory lock-in period of 12 months for the Tenant. Early termination will result in forfeiture of the entire security deposit without exception.

5. Maintenance Charges: Monthly maintenance, water, and building upkeep charges shall be paid by the Tenant as specified by the Landlord from time to time.

--- Page 2 ---
6. Notice Period: Either party may terminate after the lock-in period; the Tenant must give 3 months prior written notice, whereas the Landlord may terminate the agreement by giving 15 days notice.

7. Rent Revision: The Landlord may revise rent at any time during the tenancy based on prevailing neighbourhood rates.

8. Inspection and Entry: The Landlord or their representative may enter the premises at any time to inspect the condition of the flat or show it to prospective tenants.

9. Repairs and Penalties: The Tenant shall bear the cost of minor and major structural repairs during occupancy. Any breach of house rules shall attract a penalty as decided by the Landlord.

10. Deposit Refund: The security deposit shall be refunded after vacating, when the Landlord is satisfied with the flat condition, after deducting painting charges of one month rent and any amount deemed fit by the Landlord without providing bills.

IN WITNESS WHEREOF, the parties have not yet signed this draft copy.
Landlord Signature: _______________   Tenant Signature: _______________`;

export const SAMPLE_EXTRACTED_TERMS: ExtractedTermInput[] = [
  {
    key: 'monthly_rent',
    value: '12000',
    unit: 'INR/month (due by 5th)',
    sourceQuote: 'pay a monthly rent of Rs. 12,000 (Rupees Twelve Thousand only) on or before the 5th day of every English calendar month',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'security_deposit',
    value: '50000',
    unit: 'INR',
    sourceQuote: 'interest-free security deposit of Rs. 50,000 (Rupees Fifty Thousand only)',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'lock_in_period',
    value: '12 months (Tenant only)',
    unit: 'months',
    sourceQuote: 'mandatory lock-in period of 12 months for the Tenant.',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'maintenance_charges',
    value: 'As specified by Landlord from time to time',
    unit: 'unspecified',
    sourceQuote: 'Monthly maintenance, water, and building upkeep charges shall be paid by the Tenant as specified by the Landlord from time to time.',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'notice_period_tenant',
    value: '3 months',
    unit: 'months',
    sourceQuote: 'the Tenant must give 3 months prior written notice',
    page: 2,
    confidence: 'high',
  },
  {
    key: 'notice_period_landlord',
    value: '15 days',
    unit: 'days',
    sourceQuote: 'whereas the Landlord may terminate the agreement by giving 15 days notice.',
    page: 2,
    confidence: 'high',
  },
  {
    key: 'early_exit_terms',
    value: 'Full security deposit forfeited',
    unit: null,
    sourceQuote: 'Early termination will result in forfeiture of the entire security deposit without exception.',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'rent_increase',
    value: 'Landlord may revise at any time',
    unit: 'uncapped',
    sourceQuote: 'The Landlord may revise rent at any time during the tenancy based on prevailing neighbourhood rates.',
    page: 2,
    confidence: 'high',
  },
  {
    key: 'start_date',
    value: '2026-06-01',
    unit: null,
    sourceQuote: 'This tenancy commences on 01 June 2026',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'end_date',
    value: '2027-04-30',
    unit: null,
    sourceQuote: 'remain in effect for 11 months ending on 30 April 2027.',
    page: 1,
    confidence: 'high',
  },
  {
    key: 'deposit_refund_terms',
    value: 'After vacating, when Landlord is satisfied (1 month painting deduction)',
    unit: null,
    sourceQuote: 'refunded after vacating, when the Landlord is satisfied with the flat condition, after deducting painting charges of one month rent',
    page: 2,
    confidence: 'high',
  },
];

export const LEGAL_KNOWLEDGE_SEEDS = [
  // Karnataka topic placeholders — strictly needs_verification until admin verifies (Part 8)
  {
    id: 'lk_ka_security_deposit',
    jurisdiction: 'Karnataka',
    topic: 'security_deposit',
    title: 'Security Deposit Limits & Deductions (Karnataka)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_ka_notice_period',
    jurisdiction: 'Karnataka',
    topic: 'notice_period',
    title: 'Termination Notice Period Rules (Karnataka)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_ka_rent_increase',
    jurisdiction: 'Karnataka',
    topic: 'rent_increase',
    title: 'Rent Revision & Escalation (Karnataka)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_ka_landlord_entry',
    jurisdiction: 'Karnataka',
    topic: 'landlord_entry',
    title: 'Landlord Entry & Inspection Notice (Karnataka)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_ka_deposit_refund',
    jurisdiction: 'Karnataka',
    topic: 'deposit_refund_timeline',
    title: 'Security Deposit Refund Timeline (Karnataka)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_ka_lock_in',
    jurisdiction: 'Karnataka',
    topic: 'lock_in',
    title: 'Lock-in Period & Early Exit (Karnataka)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  // Verified reference strictly grounded in the user-uploaded Karnataka Gazette PDF (08.01.2026)
  {
    id: 'lk_ka_amendment_2025_penalties',
    jurisdiction: 'Karnataka',
    topic: 'statutory_penalties',
    title: 'Karnataka Rent (Amendment) Act, 2025 — Contraventions & Monetary Penalties',
    summary:
      'Karnataka Act No. 07 of 2026 (published in Karnataka Gazette Extra-ordinary No. 21 on 08 Jan 2026) amends the Karnataka Rent Act, 1999 to decriminalise minor offences into monetary penalties adjudicated by the Controller under Section 24(1-A) and Section 54, omits Section 53, renames Section 55 from Offences to Contraventions, and provides a 10% increase in minimum penalties every three years. This Gazette amendment covers statutory penalties and does not set a deposit cap or lock-in limit.',
    sourceName: 'Karnataka Gazette Extra-ordinary No. 21, Part-IVA (Act No. 07 of 2026)',
    sourceUrl: '/assets/aistudio/media_to_upload1769769041_710fde0a.pdf',
    retrievedOn: '2026-01-08',
    verificationStatus: 'verified',
    reviewedBy: 'User-uploaded Official Gazette PDF',
  },
  // General (non-state-specific) placeholders — needs_verification
  {
    id: 'lk_gen_security_deposit',
    jurisdiction: 'General (non-state-specific)',
    topic: 'security_deposit',
    title: 'Security Deposit Fairness Principles (General)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_gen_notice_period',
    jurisdiction: 'General (non-state-specific)',
    topic: 'notice_period',
    title: 'Notice Period Symmetry (General)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_gen_rent_increase',
    jurisdiction: 'General (non-state-specific)',
    topic: 'rent_increase',
    title: 'Rent Revision Clauses (General)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_gen_landlord_entry',
    jurisdiction: 'General (non-state-specific)',
    topic: 'landlord_entry',
    title: 'Quiet Enjoyment & Prior Notice for Entry (General)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_gen_deposit_refund',
    jurisdiction: 'General (non-state-specific)',
    topic: 'deposit_refund_timeline',
    title: 'Deposit Refund Timelines (General)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
  {
    id: 'lk_gen_lock_in',
    jurisdiction: 'General (non-state-specific)',
    topic: 'lock_in',
    title: 'Lock-in Clauses in Residential Leases (General)',
    summary: '',
    sourceName: '',
    sourceUrl: null,
    retrievedOn: null,
    verificationStatus: 'needs_verification',
    reviewedBy: '',
  },
] as const;

export const EVIDENCE_ROOM_TEMPLATE = [
  { room: 'Living room', item: 'Walls, paint condition, electrical switches & ceiling fan' },
  { room: 'Living room', item: 'Flooring, windows, curtains & main door lock' },
  { room: 'Bedroom', item: 'Walls, paint, wardrobe doors & AC/fan fixtures' },
  { room: 'Bedroom', item: 'Windows, mosquito mesh & electrical sockets' },
  { room: 'Kitchen', item: 'Sink, tap pressure, chimney/exhaust & cabinets' },
  { room: 'Kitchen', item: 'Gas line/cylinder space & countertop tiles' },
  { room: 'Bathroom', item: 'Geyser, taps, shower, drainage & mirror' },
  { room: 'Balcony', item: 'Railing, flooring drainage & outdoor taps' },
  { room: 'Meter readings', item: 'Electricity (BESCOM/utility) & water meter readings on move-in day' },
  { room: 'Keys and fixtures', item: 'All keys handed over, access cards, remotes & intercom' },
];

export function makeSvgSamplePhotoDataUrl(label: string, detail: string): string {
  const safeLabel = label.replace(/[<>&"]/g, '');
  const safeDetail = detail.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
    <rect width="640" height="420" fill="#F3F6F9"/>
    <rect x="24" y="24" width="592" height="372" rx="12" fill="#FFFFFF" stroke="#D9E2EC" stroke-width="2"/>
    <rect x="48" y="56" width="544" height="220" rx="8" fill="#E6EEF5"/>
    <path d="M260 190 L305 138 L348 182 L382 152 L428 190 Z" fill="#0B2545" opacity="0.22"/>
    <circle cx="290" cy="116" r="18" fill="#0FA3A3" opacity="0.35"/>
    <text x="48" y="316" font-family="sans-serif" font-size="22" font-weight="700" fill="#0B2545">${safeLabel}</text>
    <text x="48" y="346" font-family="sans-serif" font-size="15" fill="#52637A">${safeDetail}</text>
    <text x="48" y="374" font-family="monospace" font-size="13" fill="#0FA3A3">NELE AI SAMPLE EVIDENCE PHOTO</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
