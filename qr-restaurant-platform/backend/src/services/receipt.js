const { PdfWriter } = require('../utils/pdf');

const METHOD_LABELS = {
  caisse: 'Paiement à la caisse',
  mobile_money: 'Mobile Money',
};

const STATUS_LABELS = {
  panier: 'Panier',
  attente_mm: 'Attente Mobile Money',
  attente_caisse: 'Attente paiement caisse',
  echec: 'Paiement échoué',
  paye: 'Payé',
  en_preparation: 'En préparation',
  prete: 'Prête',
  servie: 'Servie',
  cloturee: 'Clôturée',
  annulee: 'Annulée',
};

function formatMoney(amount) {
  const n = Number(amount) || 0;
  const fixed = Math.abs(n - Math.round(n)) < 0.005 ? String(Math.round(n)) : n.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return decPart ? `${grouped},${decPart}` : grouped;
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function generateReceiptPdf({ restaurant, order, payment }) {
  const writer = new PdfWriter();
  const currency = order.currency || restaurant.currency || 'XOF';
  const footer = restaurant.settings?.receiptFooter || 'Merci de votre visite';

  writer.band();
  writer.text(restaurant.name || 'Restaurant', { size: 18, bold: true, color: [31, 45, 95] });
  writer.moveDown(2);
  writer.text(`Reçu n° ${order.number}`, { size: 11, bold: true });
  writer.moveDown(4);
  writer.text(`Date : ${formatDateTime(order.paidAt || order.createdAt)}`, { size: 9 });
  writer.text(`Table : ${order.tableNumber ?? '—'}`, { size: 9 });
  writer.text(`Statut : ${STATUS_LABELS[order.status] || order.status}`, { size: 9 });
  writer.text(
    `Paiement : ${METHOD_LABELS[payment?.method || order.paymentMethod] || order.paymentMethod || '—'}` +
      (payment?.reference ? ` · Réf. ${payment.reference}` : ''),
    { size: 9 }
  );
  writer.moveDown(6);
  writer.rule();

  writer.text('Article', { size: 9, bold: true, color: [31, 45, 95] });
  writer.lines.push(
    `BT /F2 9 Tf 330 ${writer.y.toFixed(2)} Td (Qté × PU) Tj ET`
  );
  writer.lines.push(
    `BT /F2 9 Tf 480 ${writer.y.toFixed(2)} Td (Total) Tj ET`
  );
  writer.y -= 16;

  for (const item of order.items) {
    writer.ensureSpace(30);
    writer.text(item.productName, { size: 9 });
    writer.lines.push(
      `BT /F1 9 Tf 330 ${writer.y.toFixed(2)} Td (${item.quantity} × ${formatMoney(item.unitPrice)}) Tj ET`
    );
    writer.lines.push(
      `BT /F1 9 Tf 480 ${writer.y.toFixed(2)} Td (${formatMoney(item.lineTotal)}) Tj ET`
    );
    writer.y -= 13;
    const options = Array.isArray(item.options) ? item.options : [];
    for (const option of options) {
      writer.ensureSpace(14);
      writer.text(`   + ${option.name}`, { x: 48, size: 8, color: [90, 90, 90] });
      writer.y -= 11;
    }
    if (item.notes) {
      writer.ensureSpace(14);
      writer.text(`   Note : ${item.notes}`, { x: 48, size: 8, color: [90, 90, 90] });
      writer.y -= 11;
    }
    writer.y -= 3;
  }

  writer.moveDown(4);
  writer.rule();
  const rows = [
    ['Sous-total', order.subtotal],
    ['Taxes', order.tax],
    ['Service', order.serviceFee],
    ['Frais de paiement', order.paymentFee],
  ];
  for (const [label, value] of rows) {
    if (!value) continue;
    writer.text(`${label}`, { size: 9, color: [90, 90, 90] });
    writer.lines.push(
      `BT /F1 9 Tf 480 ${writer.y.toFixed(2)} Td (${formatMoney(value)} ${currency}) Tj ET`
    );
    writer.y -= 14;
  }
  writer.moveDown(3);
  writer.lines.push(`BT /F2 12 Tf 40 ${writer.y.toFixed(2)} Td (Total payé) Tj ET`);
  writer.lines.push(
    `BT /F2 12 Tf 430 ${writer.y.toFixed(2)} Td (${formatMoney(order.total)} ${currency}) Tj ET`
  );
  writer.y -= 26;

  if (payment?.status === 'confirme') {
    writer.text(`Confirmation enregistrée le ${formatDateTime(payment.confirmed_at)}`, {
      size: 8,
      color: [90, 90, 90],
    });
    writer.y -= 14;
  }
  writer.moveDown(6);
  writer.paragraph(footer, { size: 9, color: [31, 45, 95] });
  writer.footer(`Reçu ${order.number} · ${restaurant.name || 'Restaurant'}`);
  return writer.toBuffer();
}

module.exports = { generateReceiptPdf, formatMoney, formatDateTime, STATUS_LABELS, METHOD_LABELS };
