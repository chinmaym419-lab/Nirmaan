import { jsPDF } from 'jspdf';
import { DISCLAIMER_TEXT } from './i18n.ts';

function addFooter(doc: jsPDF, extraNote?: string) {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(217, 226, 236);
    doc.line(15, pageHeight - 20, 195, pageHeight - 20);
    doc.setFontSize(8.5);
    doc.setTextColor(82, 99, 122);
    if (extraNote) {
      doc.text(extraNote, 15, pageHeight - 15, { maxWidth: 180 });
    }
    doc.text(DISCLAIMER_TEXT.en, 15, pageHeight - 9, { maxWidth: 160 });
    doc.text(`Page ${i} of ${pageCount}`, 195, pageHeight - 9, { align: 'right' });
  }
}

export function buildAgreementReportPdf(params: {
  agreementName: string;
  state: string;
  landlordName: string;
  terms: Array<{ key: string; value: string | null; page: number; confidence: string }>;
  risks: Array<{
    title: string;
    severity: string;
    why: string;
    quotedText: string;
    legalStatus: string;
  }>;
}): { blobUrl: string; base64: string; fileName: string } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 18;

  doc.setFillColor(11, 37, 69);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('NELE AI — Rental Agreement Risk Report', 15, 13);
  doc.setFontSize(10);
  doc.text(`${params.agreementName}  |  State: ${params.state}`, 15, 21);

  y = 35;
  doc.setTextColor(11, 37, 69);
  doc.setFontSize(13);
  doc.text('1. Extracted Key Terms', 15, y);
  y += 7;

  doc.setFontSize(9.5);
  for (const term of params.terms) {
    if (y > 265) {
      doc.addPage();
      y = 20;
    }
    const label = term.key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const val = term.value || 'Not mentioned in the agreement';
    doc.setTextColor(11, 37, 69);
    doc.text(`${label}:`, 15, y);
    doc.setTextColor(82, 99, 122);
    const lines = doc.splitTextToSize(`${val} (Page ${term.page}, confidence: ${term.confidence})`, 125);
    doc.text(lines, 70, y);
    y += Math.max(6, lines.length * 4.8);
  }

  y += 6;
  if (y > 245) {
    doc.addPage();
    y = 20;
  }
  doc.setTextColor(11, 37, 69);
  doc.setFontSize(13);
  doc.text(`2. Flagged Fairness Risks (${params.risks.length})`, 15, y);
  y += 8;

  for (const r of params.risks) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(10.5);
    if (r.severity === 'High') doc.setTextColor(192, 57, 43);
    else if (r.severity === 'Medium') doc.setTextColor(230, 126, 34);
    else doc.setTextColor(91, 107, 123);
    doc.text(`[${r.severity.toUpperCase()}] ${r.title}`, 15, y);
    y += 5;

    doc.setFontSize(9);
    doc.setTextColor(11, 37, 69);
    const whyLines = doc.splitTextToSize(`Why this may be risky: ${r.why}`, 180);
    doc.text(whyLines, 15, y);
    y += whyLines.length * 4.5 + 1;

    doc.setTextColor(82, 99, 122);
    const quoteLines = doc.splitTextToSize(`Source clause: "${r.quotedText}"`, 180);
    doc.text(quoteLines, 15, y);
    y += quoteLines.length * 4.2 + 1;

    const legalNote =
      r.legalStatus === 'verified_source'
        ? 'Legal check: Verified reference matched in NELE AI Legal Knowledge.'
        : `Legal check: No verified legal source for ${params.state} on this topic. Treat as a fairness concern, not a legal conclusion.`;
    const legalLines = doc.splitTextToSize(legalNote, 180);
    doc.text(legalLines, 15, y);
    y += legalLines.length * 4.2 + 5;
  }

  addFooter(doc);
  const fileName = `${params.agreementName.replace(/[^a-zA-Z0-9]+/g, '_')}_Report.pdf`;
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, base64, fileName };
}

export function buildNegotiationPdf(params: {
  agreementName: string;
  clauseNo: string | null;
  riskTitle: string;
  originalClause: string;
  alternativeClause: string;
  reason: string;
  messageText: string;
}): { blobUrl: string; base64: string; fileName: string } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(11, 37, 69);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('NELE AI — Proposed Clause Amendment Draft', 15, 15);

  let y = 34;
  doc.setTextColor(11, 37, 69);
  doc.setFontSize(11);
  doc.text(`Agreement: ${params.agreementName}`, 15, y);
  y += 6;
  doc.text(`Clause: ${params.clauseNo || 'Referenced clause'} — ${params.riskTitle}`, 15, y);
  y += 10;

  const sections = [
    { heading: 'Original Clause', body: params.originalClause },
    { heading: 'Suggested Fairer Alternative Clause', body: params.alternativeClause },
    { heading: 'Reason for Proposed Change', body: params.reason },
    { heading: 'Message to Landlord', body: params.messageText },
  ];

  for (const s of sections) {
    doc.setFontSize(11);
    doc.setTextColor(11, 37, 69);
    doc.text(s.heading, 15, y);
    y += 5;
    doc.setFontSize(9.5);
    doc.setTextColor(82, 99, 122);
    const lines = doc.splitTextToSize(s.body || '-', 180);
    doc.text(lines, 15, y);
    y += lines.length * 4.8 + 7;
  }

  addFooter(doc, 'Drafted by tenant using NELE AI. Review carefully before sending.');
  const fileName = `NELE_Negotiation_Clause_${params.clauseNo || 'Draft'}.pdf`;
  const base64 = (doc.output('datauristring').split(',')[1] || '');
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, base64, fileName };
}

export function buildEvidenceReportPdf(params: {
  property: {
    nickname: string;
    address: string;
    city: string;
    state: string;
    landlordName: string;
    moveInDate: string;
    moveInFinalised: boolean;
    landlordDeductionsNote?: string;
  };
  items: Array<{
    phase: string;
    room: string;
    item: string;
    status: string;
    notes: string;
    photos: Array<{
      fileName: string;
      serverTimestamp: string;
      deviceTimestamp: string;
      sha256Hash: string;
      caption: string;
      dataUrl: string;
    }>;
  }>;
}): { blobUrl: string; base64: string; fileName: string } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(11, 37, 69);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('NELE AI — Timestamped Move-in / Move-out Evidence Report', 15, 13);
  doc.setFontSize(9.5);
  doc.text(
    `${params.property.nickname} | ${params.property.city}, ${params.property.state} | Generated ${new Date().toISOString()}`,
    15,
    21,
  );

  let y = 34;
  doc.setTextColor(11, 37, 69);
  doc.setFontSize(10);
  doc.text(`Address: ${params.property.address}`, 15, y);
  y += 5;
  doc.text(
    `Landlord: ${params.property.landlordName || 'Not specified'}  |  Move-in Date: ${params.property.moveInDate || 'Not specified'}  |  Move-in Locked: ${params.property.moveInFinalised ? 'Yes' : 'No'}`,
    15,
    y,
  );
  y += 8;

  if (params.property.landlordDeductionsNote) {
    const dedLines = doc.splitTextToSize(
      `Landlord-claimed deductions note: ${params.property.landlordDeductionsNote}`,
      180,
    );
    doc.text(dedLines, 15, y);
    y += dedLines.length * 4.5 + 5;
  }

  for (const item of params.items) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(10.5);
    doc.setTextColor(11, 37, 69);
    doc.text(
      `[${item.phase.toUpperCase()}] ${item.room} — ${item.item}`,
      15,
      y,
    );
    y += 5;
    doc.setFontSize(9);
    doc.setTextColor(82, 99, 122);
    doc.text(`Status: ${item.status}   |   Notes: ${item.notes || 'None'}`, 15, y);
    y += 5;

    for (const ph of item.photos) {
      if (y > 240) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(8.5);
      doc.setTextColor(15, 163, 163);
      doc.text(
        `Photo: ${ph.fileName}  |  Server Time: ${new Date(ph.serverTimestamp).toISOString()}`,
        18,
        y,
      );
      y += 4;
      doc.setTextColor(82, 99, 122);
      doc.text(
        `Device Time: ${ph.deviceTimestamp || 'N/A'}  |  SHA-256: ${ph.sha256Hash.slice(0, 24)}...`,
        18,
        y,
      );
      y += 4;
      if (ph.dataUrl.startsWith('data:image/jpeg') || ph.dataUrl.startsWith('data:image/png')) {
        try {
          const fmt = ph.dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
          doc.addImage(ph.dataUrl, fmt, 18, y, 48, 32);
          y += 35;
        } catch {
          y += 2;
        }
      } else {
        y += 2;
      }
    }
    y += 3;
  }

  addFooter(
    doc,
    'Timestamps are recorded by ClauseGuard / NELE AI servers. This report is supporting documentation; its legal weight depends on the situation.',
  );

  const fileName = `NELE_Evidence_Report_${params.property.nickname.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`;
  const base64 = (doc.output('datauristring').split(',')[1] || '');
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, base64, fileName };
}

export function buildRentReceiptPdf(params: {
  receiptNo: string;
  tenantName: string;
  landlordName: string;
  landlordPan?: string;
  propertyAddress: string;
  month: string;
  amount: number;
  paidOn: string;
  method: string;
  reference?: string;
}): { blobUrl: string; base64: string; fileName: string } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setDrawColor(11, 37, 69);
  doc.setLineWidth(0.5);
  doc.rect(14, 14, 182, 138);

  doc.setFillColor(11, 37, 69);
  doc.rect(14, 14, 182, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('RENT RECEIPT', 22, 27);
  doc.setFontSize(10);
  doc.text(`Receipt No: ${params.receiptNo}`, 188, 27, { align: 'right' });

  doc.setTextColor(11, 37, 69);
  doc.setFontSize(11);
  let y = 48;
  const statement = `Received with thanks from ${params.tenantName} a sum of Rs. ${params.amount.toLocaleString('en-IN')} towards residential rent for the month of ${params.month} for the property situated at ${params.propertyAddress}.`;
  const lines = doc.splitTextToSize(statement, 166);
  doc.text(lines, 22, y);
  y += lines.length * 6 + 8;

  doc.setFontSize(10);
  const rows: Array<[string, string]> = [
    ['Payment Date', params.paidOn || '-'],
    ['Payment Mode', params.method || 'UPI'],
    ['Transaction Ref', params.reference || 'N/A'],
    ['Landlord Name', params.landlordName || 'Not specified'],
    ['Landlord PAN (Optional)', params.landlordPan || 'Not provided'],
  ];
  for (const [k, v] of rows) {
    doc.setTextColor(82, 99, 122);
    doc.text(`${k}:`, 22, y);
    doc.setTextColor(11, 37, 69);
    doc.text(v, 76, y);
    y += 7;
  }

  y += 10;
  doc.setDrawColor(217, 226, 236);
  doc.line(130, y, 186, y);
  doc.setFontSize(9);
  doc.setTextColor(82, 99, 122);
  doc.text('Landlord Signature / Acknowledgement', 130, y + 5);

  doc.setFontSize(8.5);
  doc.text('For records only. Check tax rules separately.', 22, 146);

  addFooter(doc);
  const fileName = `Rent_Receipt_${params.receiptNo}_${params.month}.pdf`;
  const base64 = (doc.output('datauristring').split(',')[1] || '');
  const blobUrl = URL.createObjectURL(doc.output('blob'));
  return { blobUrl, base64, fileName };
}

export function triggerDownload(blobUrl: string, fileName: string) {
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
