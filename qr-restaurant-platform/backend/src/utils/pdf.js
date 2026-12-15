// Générateur PDF minimaliste sans dépendance (Helvetica intégrée).
// Suffisant pour les reçus et exports de la plateforme.

function cleanText(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[^\x00-\xFF]/g, '?');
}

function escapeText(value) {
  return cleanText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrap(text, maxChars) {
  const words = cleanText(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line ? `${line} ${word}` : word).length > maxChars) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function buildPdf(pages) {
  const objects = [];
  const add = (content) => {
    objects.push(content);
    return objects.length;
  };

  const fontRegular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const fontMono = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');

  const pagesObjectIndex = objects.length; // placeholder, rempli après les pages
  objects.push(null);

  const pageIds = [];
  for (const content of pages) {
    const stream = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
    const streamId = add(stream);
    const pageId = add(
      `<< /Type /Page /Parent ${pagesObjectIndex + 1} 0 R /MediaBox [0 0 595 842] ` +
        `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontMono} 0 R >> >> ` +
        `/Contents ${streamId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesObjectIndex] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesObjectIndex + 1} 0 R >>`);

  let output = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((content, index) => {
    offsets.push(Buffer.byteLength(output, 'latin1'));
    output += `${index + 1} 0 obj\n${content}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(output, 'latin1');
  output += `xref\n0 ${objects.length + 1}\n`;
  output += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    output += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(output, 'latin1');
}

class PdfWriter {
  constructor() {
    this.pages = [];
    this.newPage();
  }

  newPage() {
    this.lines = [];
    this.pages.push(this.lines);
    this.y = 800;
    return this;
  }

  ensureSpace(height = 16) {
    if (this.y - height < 48) this.newPage();
    return this;
  }

  text(value, { x = 40, size = 10, bold = false, mono = false, color = null, align = 'left' } = {}) {
    this.ensureSpace(size + 4);
    const font = mono ? 'F3' : bold ? 'F2' : 'F1';
    const escaped = escapeText(value);
    let drawX = x;
    if (align === 'right') drawX = 555 - cleanText(value).length * size * (mono ? 0.6 : 0.5);
    if (color) this.lines.push(`${color.map((c) => (c / 255).toFixed(3)).join(' ')} rg`);
    this.lines.push(`BT /${font} ${size} Tf ${drawX.toFixed(2)} ${this.y.toFixed(2)} Td (${escaped}) Tj ET`);
    if (color) this.lines.push('0 0 0 rg');
    return this;
  }

  paragraph(value, { x = 40, width = 515, size = 10, bold = false, color = null, lineHeight = null, maxChars = null } = {}) {
    const chars = maxChars || Math.floor(width / (size * 0.52));
    const lines = wrap(value, chars);
    const lh = lineHeight || size + 4;
    for (const line of lines) {
      this.ensureSpace(lh);
      this.text(line, { x, size, bold, color });
      this.y -= lh;
    }
    return this;
  }

  moveDown(amount = 10) {
    this.y -= amount;
    return this;
  }

  rule({ x1 = 40, x2 = 555, color = [31, 45, 95], width = 0.8 } = {}) {
    this.ensureSpace(10);
    this.lines.push(`${width} w ${color.map((c) => (c / 255).toFixed(3)).join(' ')} RG`);
    this.lines.push(`${x1} ${this.y.toFixed(2)} m ${x2} ${this.y.toFixed(2)} l S`);
    this.y -= 12;
    return this;
  }

  band({ height = 26, color = [31, 45, 95], motifColor = [255, 255, 255] } = {}) {
    // Bande indigo avec petits losanges blancs : rappel du ndop.
    this.lines.push(`${color.map((c) => (c / 255).toFixed(3)).join(' ')} rg`);
    this.lines.push(`0 ${(this.y - height).toFixed(2)} ${595} ${height} re f`);
    this.lines.push(`${motifColor.map((c) => (c / 255).toFixed(3)).join(' ')} rg`);
    for (let x = 10; x < 595; x += 22) {
      const midY = this.y - height / 2;
      this.lines.push(`${x} ${midY.toFixed(2)} m ${x + 5} ${(midY + 5).toFixed(2)} l ${x + 10} ${midY.toFixed(2)} l ${x + 5} ${(midY - 5).toFixed(2)} l f`);
    }
    this.lines.push('0 0 0 rg');
    this.y -= height + 18;
    return this;
  }

  footer(value = 'Généré par la plateforme QR Restaurant') {
    for (let i = 0; i < this.pages.length; i += 1) {
      const page = this.pages[i];
      page.push(`BT /F1 8 Tf 40 24 Td (${escapeText(value)} - page ${i + 1}/${this.pages.length}) Tj ET`);
    }
    return this;
  }

  toBuffer() {
    const pages = this.pages.map((lines) => lines.join('\n'));
    return buildPdf(pages);
  }
}

module.exports = { PdfWriter, buildPdf };
