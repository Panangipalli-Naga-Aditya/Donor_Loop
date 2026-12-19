import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type {
  BloodRequestItem,
  DonorResponseItem,
  LiveLocationItem,
  SafeUser,
} from '../types';
import {
  buildLiveGoogleMapsLinks,
  computeHaversineKm,
} from './liveLocationService';

export interface AABDFReportPayload {
  request: BloodRequestItem;
  acceptedResponses: DonorResponseItem[];
  liveLocations?: LiveLocationItem[];
  generatedBy?: SafeUser | null;
}

async function computeDigestHex(input: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const enc = new TextEncoder().encode(input);
      const buf = await window.crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
        .slice(0, 32);
    }
  } catch {
    // fallback below
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `FNV-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

function formatReadableTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function ensureSpace(pdf: jsPDF, y: number, needed: number, pageBottom = 274): number {
  if (y + needed <= pageBottom) return y;
  pdf.addPage();
  return 20;
}

function drawSectionHeading(pdf: jsPDF, y: number, title: string, accentHex = '#D7193F'): number {
  pdf.setFillColor(accentHex);
  pdf.rect(14, y, 3, 6, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor('#310817');
  pdf.text(title.toUpperCase(), 20, y + 4.7);
  pdf.setDrawColor('#E9DCE3');
  pdf.setLineWidth(0.3);
  pdf.line(14, y + 8, 196, y + 8);
  return y + 12;
}

/**
 * Generates and downloads an Advanced Automated Blood Donation Facilitation (AABDF)
 * PDF report containing request metadata, requester & accepted donor contact records,
 * live Google Maps URLs, embedded QR code, coordination timeline, and integrity digest.
 */
export async function generateAABDFReportPDF(payload: AABDFReportPayload): Promise<string> {
  const { request, acceptedResponses, liveLocations = [], generatedBy } = payload;
  const generatedIso = new Date().toISOString();
  const reportId = `AABDF-${request.id.replace(/^REQ-/, '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

  const reqLive = liveLocations.find((l) => l.role === 'requester') || null;
  const donorLive = liveLocations.find((l) => l.role === 'donor') || null;

  const requesterCoords = reqLive
    ? { lat: reqLive.lat, lng: reqLive.lng }
    : request.lat != null && request.lng != null
      ? { lat: request.lat, lng: request.lng }
      : null;
  const donorCoords = donorLive ? { lat: donorLive.lat, lng: donorLive.lng } : null;

  const { donorPinUrl, requesterPinUrl, routeUrl } = buildLiveGoogleMapsLinks({
    donorCoords,
    requesterCoords,
    fallbackDestinationText: `${request.hospitalName}, ${request.hospitalLocation}, ${request.hospitalCity}`,
  });

  const liveDistanceKm =
    donorCoords && requesterCoords ? computeHaversineKm(donorCoords, requesterCoords) : null;

  // Compute verification digest
  const digestSeed = JSON.stringify({
    reportId,
    requestId: request.id,
    bloodGroup: request.bloodGroup,
    unitsRequired: request.unitsRequired,
    acceptedDonors: acceptedResponses.map((r) => r.donorId),
    routeUrl,
    generatedIso,
  });
  const digestHash = await computeDigestHex(digestSeed);

  // Build scannable QR code pointing directly to Google Maps live-location / route URL
  let qrDataUrl: string | null = null;
  try {
    qrDataUrl = await QRCode.toDataURL(routeUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: { dark: '#310817', light: '#FFFFFF' },
    });
  } catch {
    qrDataUrl = null;
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;

  // ------------------------------------------------------------------
  // 1. Luxury Clinical Header Band
  // ------------------------------------------------------------------
  pdf.setFillColor('#310817');
  pdf.rect(0, 0, pageWidth, 40, 'F');
  pdf.setFillColor('#D7193F');
  pdf.rect(0, 38.5, pageWidth, 2, 'F');

  // Drop accent badge
  pdf.setFillColor('#D7193F');
  pdf.roundedRect(14, 10, 14, 14, 3, 3, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor('#FFFFFF');
  pdf.text(request.bloodGroup, 21, 19, { align: 'center' });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor('#FFF8F4');
  pdf.text('AABDF FACILITATION REPORT', 32, 16);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor('#F8E8DC');
  pdf.text('Advanced Automated Blood Donation Facilitation  ·  DonorLoop Network', 32, 22);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor('#D8C7F2');
  pdf.text(`Report ID: ${reportId}`, 32, 29);
  pdf.text(`Generated: ${formatReadableTimestamp(generatedIso)}`, 32, 33.5);

  // Right status pill
  pdf.setFillColor(
    request.urgency === 'Emergency' ? '#DC2626' : request.urgency === 'Urgent' ? '#D97706' : '#16A34A',
  );
  pdf.roundedRect(156, 11, 40, 8, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor('#FFFFFF');
  pdf.text(`${request.urgency.toUpperCase()}`, 176, 16.2, { align: 'center' });

  pdf.setFillColor('#FFFFFF');
  pdf.roundedRect(156, 22, 40, 10, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor('#310817');
  pdf.text(request.id, 176, 26.2, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor('#166534');
  pdf.text(`Status: ${request.status}`, 176, 30.2, { align: 'center' });

  let y = 48;

  // ------------------------------------------------------------------
  // 2. Summary KPI Strip
  // ------------------------------------------------------------------
  const kpis = [
    { label: 'BLOOD GROUP', value: request.bloodGroup },
    { label: 'UNITS REQUIRED', value: `${request.unitsRequired} unit${request.unitsRequired === 1 ? '' : 's'}` },
    { label: 'CONFIRMED DONORS', value: `${Math.max(request.acceptedCount, acceptedResponses.length)} / ${request.unitsRequired}` },
    { label: 'REQUIRED BY', value: request.requiredDate || 'Immediate' },
  ];
  const cardW = 43.5;
  kpis.forEach((k, idx) => {
    const x = 14 + idx * (cardW + 2.66);
    pdf.setFillColor('#FFF8F4');
    pdf.setDrawColor('#E9DCE3');
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, y, cardW, 15, 2, 2, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.3);
    pdf.setTextColor('#6A5F72');
    pdf.text(k.label, x + 3.5, y + 5);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(idx === 0 ? '#D7193F' : '#17131D');
    pdf.text(k.value, x + 3.5, y + 11.4);
  });

  y += 22;

  // ------------------------------------------------------------------
  // 3. Request & Hospital Profile
  // ------------------------------------------------------------------
  y = drawSectionHeading(pdf, y, '1. Blood Request & Hospital Details');

  pdf.setFillColor('#FFFFFF');
  pdf.setDrawColor('#E9DCE3');
  pdf.roundedRect(14, y, 182, 29, 2, 2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor('#17131D');
  pdf.text(`Patient Reference: ${request.patientReferenceName}`, 18, y + 6.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.2);
  pdf.setTextColor('#3E3548');
  pdf.text(`Hospital: ${request.hospitalName}`, 18, y + 12);
  pdf.text(`City / Wing: ${request.hospitalLocation}, ${request.hospitalCity}`, 18, y + 17);

  const notesLines = pdf.splitTextToSize(`Coordination Note: ${request.description}`, 174);
  pdf.setFontSize(7.6);
  pdf.setTextColor('#5C5364');
  pdf.text(notesLines.slice(0, 2), 18, y + 22.5);

  y += 35;

  // ------------------------------------------------------------------
  // 4. Requester Contact & Verified Accepted Donor(s)
  // ------------------------------------------------------------------
  y = drawSectionHeading(pdf, y, '2. Verified Requester & Accepted Donor Contact Records');

  // Requester Card (Full width or left column)
  pdf.setFillColor('#FDF2F4');
  pdf.setDrawColor('#FBCFE8');
  pdf.roundedRect(14, y, 182, 22, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor('#9F1239');
  pdf.text('REQUESTER CONTACT', 18, y + 5.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor('#17131D');
  pdf.text(request.requesterName || 'Authorized Requester', 18, y + 11);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor('#3E3548');
  pdf.text(
    `Phone: ${request.requesterContactPhone || 'Shared upon acceptance'}   |   Email: ${
      request.requesterContactEmail || 'Shared upon acceptance'
    }`,
    18,
    y + 16.5,
  );
  if (requesterCoords) {
    pdf.setFont('courier', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor('#166534');
    pdf.text(
      `Coords: ${requesterCoords.lat.toFixed(5)}, ${requesterCoords.lng.toFixed(5)} (${
        reqLive?.isSharing ? 'LIVE' : 'PINNED'
      })`,
      192,
      y + 11,
      { align: 'right' },
    );
  }
  y += 27;

  if (acceptedResponses.length === 0) {
    pdf.setFillColor('#FFF7ED');
    pdf.setDrawColor('#FDBA74');
    pdf.roundedRect(14, y, 182, 13, 2, 2, 'FD');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor('#92400E');
    pdf.text('Pending donor acceptance — accepted donor details will appear automatically upon confirmation.', 18, y + 8);
    y += 19;
  } else {
    for (const donor of acceptedResponses) {
      y = ensureSpace(pdf, y, 30);
      pdf.setFillColor('#F0FDF4');
      pdf.setDrawColor('#BBF7D0');
      pdf.roundedRect(14, y, 182, 24, 2, 2, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor('#166534');
      pdf.text(`ACCEPTED DONOR  ·  ${donor.donorId}  ·  ${donor.donorBloodGroup}`, 18, y + 5.2);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor('#17131D');
      pdf.text(donor.donorName, 18, y + 10.6);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.9);
      pdf.setTextColor('#3E3548');
      const mobile = donor.donorContact?.mobile || 'Available in app';
      const email = donor.donorContact?.email || 'Available in app';
      const pref = donor.donorContact?.preferredContact || 'WhatsApp';
      const area = donor.donorContact?.area || donor.donorCity;
      pdf.text(`Phone: ${mobile}   |   Email: ${email}   |   Prefers: ${pref}`, 18, y + 15.8);
      pdf.setFontSize(7.4);
      pdf.setTextColor('#5C5364');
      pdf.text(
        `Area/City: ${area}, ${donor.donorCity}   |   Accepted: ${formatReadableTimestamp(
          donor.updatedAt,
        )}${donor.note ? `   |   Note: ${donor.note.slice(0, 60)}` : ''}`,
        18,
        y + 20.6,
      );
      y += 28;
    }
  }

  y += 2;

  // ------------------------------------------------------------------
  // 5. Real-Time Google Maps Live Location & QR Code Section
  // ------------------------------------------------------------------
  y = ensureSpace(pdf, y, 64);
  y = drawSectionHeading(pdf, y, '3. Real-Time Google Maps Live Location & Navigation');

  pdf.setFillColor('#190D27');
  pdf.roundedRect(14, y, 182, 54, 3, 3, 'F');

  // Text column
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor('#FFF8F4');
  pdf.text('LIVE GOOGLE MAPS TRACKING & ROUTE LINKS', 19, y + 8);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor('#D8C7F2');
  const distLine =
    liveDistanceKm != null
      ? `Approx. live distance between parties: ${liveDistanceKm < 1 ? `${Math.round(liveDistanceKm * 1000)} m` : `${liveDistanceKm.toFixed(2)} km`}`
      : 'Open the live link below on any phone for real-time Google Maps navigation.';
  pdf.text(distLine, 19, y + 13.5);

  // Clickable Route URL
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor('#FF8298');
  pdf.text('Live Two-Way Route URL (clickable):', 19, y + 20.5);
  pdf.setFont('courier', 'normal');
  pdf.setFontSize(6.6);
  pdf.setTextColor('#86EFAC');
  const routeDisplay = routeUrl.length > 82 ? `${routeUrl.slice(0, 79)}...` : routeUrl;
  pdf.textWithLink(routeDisplay, 19, y + 25, { url: routeUrl });

  // Requester Pin URL
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.2);
  pdf.setTextColor('#F8E8DC');
  pdf.text(
    `Requester / Hospital Pin (${reqLive?.isSharing ? 'LIVE SHARING' : requesterCoords ? 'PINNED' : 'ADDRESS'}):`,
    19,
    y + 32,
  );
  pdf.setFont('courier', 'normal');
  pdf.setFontSize(6.6);
  pdf.setTextColor('#93C5FD');
  const reqUrl = requesterPinUrl || routeUrl;
  pdf.textWithLink(reqUrl.length > 82 ? `${reqUrl.slice(0, 79)}...` : reqUrl, 19, y + 36.2, {
    url: reqUrl,
  });

  // Donor Pin URL
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.2);
  pdf.setTextColor('#F8E8DC');
  pdf.text(
    `Donor Live Pin (${donorLive?.isSharing ? 'LIVE SHARING' : donorCoords ? 'PINNED' : 'PENDING LIVE SHARE'}):`,
    19,
    y + 42.5,
  );
  pdf.setFont('courier', 'normal');
  pdf.setFontSize(6.6);
  pdf.setTextColor('#86EFAC');
  if (donorPinUrl) {
    pdf.textWithLink(
      donorPinUrl.length > 82 ? `${donorPinUrl.slice(0, 79)}...` : donorPinUrl,
      19,
      y + 46.7,
      { url: donorPinUrl },
    );
  } else {
    pdf.setTextColor('#D8C7F2');
    pdf.text('Donor has not started live GPS sharing yet — route link opens hospital pin.', 19, y + 46.7);
  }

  // Embedded QR Code on right
  if (qrDataUrl) {
    pdf.setFillColor('#FFFFFF');
    pdf.roundedRect(151, y + 6, 40, 42, 2, 2, 'F');
    pdf.addImage(qrDataUrl, 'PNG', 153.5, y + 8.5, 35, 35);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.1);
    pdf.setTextColor('#310817');
    pdf.text('SCAN FOR LIVE MAP', 171, y + 46.2, { align: 'center' });
  }

  y += 61;

  // ------------------------------------------------------------------
  // 6. Clinical Verification Checklist & Timeline
  // ------------------------------------------------------------------
  y = ensureSpace(pdf, y, 48);
  y = drawSectionHeading(pdf, y, '4. Donation Facilitation Checklist & Timeline');

  const checklist = [
    'Verify government-issued photo ID of voluntary donor at hospital blood bank desk.',
    'Confirm clinical hemoglobin, blood pressure, weight, and medical eligibility screening.',
    'Complete laboratory ABO/Rh typing and cross-matching prior to transfusion.',
    'Confirm voluntary informed donation consent (no monetary compensation permitted).',
  ];
  pdf.setFillColor('#FFF8F4');
  pdf.setDrawColor('#E9DCE3');
  pdf.roundedRect(14, y, 182, 28, 2, 2, 'FD');

  checklist.forEach((item, idx) => {
    const cy = y + 6.5 + idx * 5.8;
    pdf.setDrawColor('#310817');
    pdf.setLineWidth(0.35);
    pdf.rect(18, cy - 3, 3.2, 3.2);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor('#3E3548');
    pdf.text(item, 24, cy);
  });

  y += 33;

  // Compact Timeline Box
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.4);
  pdf.setTextColor('#5C5364');
  pdf.text(
    `Request Created: ${formatReadableTimestamp(request.createdAt)}   |   Last Updated: ${formatReadableTimestamp(
      request.updatedAt,
    )}   |   Generated By: ${generatedBy?.fullName || 'Authorized Participant'}`,
    14,
    y + 4,
  );

  // ------------------------------------------------------------------
  // 7. Integrity Footer & Compliance Disclaimer
  // ------------------------------------------------------------------
  pdf.setDrawColor('#E9DCE3');
  pdf.setLineWidth(0.3);
  pdf.line(14, 270, 196, 270);

  pdf.setFont('courier', 'bold');
  pdf.setFontSize(6.8);
  pdf.setTextColor('#310817');
  pdf.text(`SHA-256 INTEGRITY DIGEST: ${digestHash}`, 14, 275);
  pdf.text(`REPORT REF: ${reportId}`, 196, 275, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor('#6A5F72');
  const disclaimer = pdf.splitTextToSize(
    'Disclaimer: This AABDF report facilitates voluntary blood donation coordination only. It is not medical clearance, laboratory compatibility proof, or an emergency dispatch directive. Maps links are powered by Google Maps Platform (https://maps.google.com) for voluntary travel navigation. For life-threatening emergencies, call local emergency medical services immediately.',
    182,
  );
  pdf.text(disclaimer, 14, 280);

  const fileName = `AABDF-Report-${request.id}.pdf`;
  pdf.save(fileName);
  return fileName;
}
