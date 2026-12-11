export interface PolicyCertificateData {
  policyNumber: string;
  holderName: string;
  city: string;
  platform: string;
  policyTier: string;
  policyStatus: string;
  addons: string[];
  weeklyPremium: number;
  coverageLimit: number;
  riskTier: string;
  numericRiskScore: number;
  safetyIndex: number;
}

export async function downloadPolicyCertificatePdf(data: PolicyCertificateData): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded Header Banner
  doc.setFillColor(0, 63, 177);
  doc.rect(0, 0, pageWidth, 42, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('INSPARX', 16, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('PARAMETRIC GIG-WORKER INCOME PROTECTION CERTIFICATE', 16, 26);
  doc.text(`Policy No: ${data.policyNumber}`, 16, 33);
  doc.text(`Status: ${data.policyStatus}`, pageWidth - 52, 33);

  // Holder & Plan Details Card
  doc.setTextColor(25, 27, 35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Policyholder & Coverage Summary', 16, 56);

  doc.setDrawColor(220, 224, 236);
  doc.setFillColor(246, 248, 255);
  doc.roundedRect(16, 61, pageWidth - 32, 66, 3, 3, 'FD');

  const leftRows = [
    ['Policyholder', data.holderName || 'InsparX Partner'],
    ['Operating City', data.city || 'Mumbai'],
    ['Gig Platform', data.platform || 'Delivery Partner'],
    ['Coverage Tier', data.policyTier],
    ['Active Riders', data.addons.length > 0 ? data.addons.join(', ') : 'None'],
  ];

  const rightRows = [
    ['Weekly Premium', `INR ${data.weeklyPremium}/week`],
    ['Coverage Limit', `INR ${Number(data.coverageLimit).toLocaleString('en-IN')}`],
    ['Risk Tier', `${data.riskTier} (${data.numericRiskScore}/100)`],
    ['Safety Index', `${data.safetyIndex}/100`],
    ['Issued Date', new Date().toLocaleDateString('en-IN')],
  ];

  let y = 71;
  doc.setFontSize(9.5);
  for (let i = 0; i < leftRows.length; i++) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(81, 95, 116);
    doc.text(`${leftRows[i][0]}:`, 22, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(25, 27, 35);
    doc.text(String(leftRows[i][1]), 52, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(81, 95, 116);
    doc.text(`${rightRows[i][0]}:`, 112, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(25, 27, 35);
    doc.text(String(rightRows[i][1]), 146, y);

    y += 11;
  }

  // Parametric Zero-Touch Trigger Rules
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(25, 27, 35);
  doc.text('Zero-Touch Parametric Trigger Rules', 16, 144);

  doc.setFillColor(237, 237, 248);
  doc.rect(16, 149, pageWidth - 32, 9, 'F');
  doc.setFontSize(9);
  doc.setTextColor(0, 63, 177);
  doc.text('TRIGGER', 20, 155);
  doc.text('THRESHOLD', 64, 155);
  doc.text('LOST HOURS', 116, 155);
  doc.text('MIN TIER', 152, 155);

  const rules = [
    ['Heavy Rain', '>= 7.5 mm/h (5 mm/h w/ Rider)', '3h (+1h Rider)', 'Essential'],
    ['Severe Storm', 'Wind >= 50 km/h', '3 hours', 'Essential'],
    ['Heatwave', 'Temperature >= 40 C', '2 hours', 'Shield Plus'],
    ['Severe AQI', 'US AQI >= 300', '2 hours', 'Shield Plus'],
  ];

  let ry = 166;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(25, 27, 35);
  for (const r of rules) {
    doc.text(r[0], 20, ry);
    doc.text(r[1], 64, ry);
    doc.text(r[2], 116, ry);
    doc.text(r[3], 152, ry);
    doc.setDrawColor(230, 232, 240);
    doc.line(16, ry + 3, pageWidth - 16, ry + 3);
    ry += 11;
  }

  // Payout Formula & Footer
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Server-Computed Payout Formula', 16, 222);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(67, 70, 84);
  doc.text(
    'Payout = max(INR 80, round(Daily Earnings / Working Hours x Disrupted Hours x 0.85))',
    16,
    229
  );
  doc.text(
    'Zero-Deductible Express rider increases replacement ratio to 1.00 (100% hourly rate).',
    16,
    235
  );
  doc.text(
    'Subject to active policy status, location telemetry consent, and remaining policy coverage limit.',
    16,
    241
  );

  doc.setDrawColor(0, 63, 177);
  doc.line(16, 272, pageWidth - 16, 272);
  doc.setFontSize(8.5);
  doc.setTextColor(81, 95, 116);
  doc.text('InsparX Micro-Insurance Platform · Instant Parametric UPI Protection', 16, 279);
  doc.text(`Generated ${new Date().toISOString()}`, pageWidth - 72, 279);

  doc.save(`InsparX-Policy-${data.policyNumber}.pdf`);
}

export interface WalletStatementPdfData {
  holderName: string;
  monthLabel: string;
  balance: number;
  unpaidPremiumBalance: number;
  entries: Array<{
    createdAt: string;
    type: string;
    description: string;
    amount: number;
    balanceAfter: number;
  }>;
}

export async function downloadWalletStatementPdf(data: WalletStatementPdfData): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(0, 63, 177);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('INSPARX WALLET STATEMENT', 16, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Rider: ${data.holderName}   |   Period: ${data.monthLabel}`, 16, 25);

  doc.setTextColor(25, 27, 35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Current Balance: INR ${data.balance.toFixed(2)}`, 16, 46);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Unpaid Deferred Premium: INR ${data.unpaidPremiumBalance.toFixed(2)}`, 120, 46);

  doc.setFillColor(237, 237, 248);
  doc.rect(16, 54, pageWidth - 32, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 63, 177);
  doc.text('DATE', 18, 59.5);
  doc.text('TYPE', 46, 59.5);
  doc.text('DESCRIPTION', 80, 59.5);
  doc.text('AMOUNT', 152, 59.5);
  doc.text('BALANCE', 176, 59.5);

  let y = 69;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(25, 27, 35);
  doc.setFontSize(8);

  for (const entry of data.entries.slice(0, 28)) {
    const dateStr = new Date(entry.createdAt).toLocaleDateString('en-IN');
    const amtStr = `${entry.amount >= 0 ? '+' : ''}INR ${entry.amount.toFixed(2)}`;
    const balStr = `INR ${entry.balanceAfter.toFixed(2)}`;
    doc.text(dateStr, 18, y);
    doc.text(entry.type, 46, y);
    doc.text(entry.description.slice(0, 40), 80, y);
    doc.text(amtStr, 152, y);
    doc.text(balStr, 176, y);
    doc.setDrawColor(235, 237, 244);
    doc.line(16, y + 2.5, pageWidth - 16, y + 2.5);
    y += 7.5;
    if (y > 272) break;
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 110, 125);
  doc.text(`Generated by InsparX Ledger Engine · ${new Date().toISOString()}`, 16, 285);
  doc.save(`InsparX-Wallet-Statement-${data.monthLabel.replace(/\s+/g, '-')}.pdf`);
}
