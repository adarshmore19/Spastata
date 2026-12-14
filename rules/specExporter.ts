import type { SpecificationDocument } from '../src/lib/types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function sortedSections(doc: SpecificationDocument) {
  return [...doc.sections].sort((a, b) => a.order - b.order);
}

export function formatSpecAsMarkdown(doc: SpecificationDocument): string {
  const ordered = sortedSections(doc);
  const toc = ordered.map((s, idx) => `- ${idx + 1}. ${s.title}`).join('\n');

  const lines: string[] = [
    `# ${doc.title}`,
    '',
    `- **Document Type:** ${doc.docType.toUpperCase()}`,
    `- **Document Version:** v${doc.versionNumber} (${doc.status})`,
    `- **Source Brief Version:** ${doc.sourceVersionNumber ? `v${doc.sourceVersionNumber}` : 'Not specified'}`,
    `- **Baseline Reference:** ${doc.baselineId ?? 'Not attached'}`,
    `- **Last Updated:** ${doc.updatedAt}`,
    '',
    '## Table of Contents',
    toc,
    '',
  ];

  if (doc.missingInfoWarnings.length > 0) {
    lines.push('## Missing Information Warnings');
    doc.missingInfoWarnings.forEach((w) => lines.push(`- ${w}`));
    lines.push('');
  }

  ordered.forEach((sec, idx) => {
    lines.push(`## ${idx + 1}. ${sec.title}`);
    lines.push(
      `*Provenance Tag: \`${sec.factTag}\`${sec.requirementRefs.length > 0 ? ` | Refs: ${sec.requirementRefs.join(', ')}` : ''}*`,
    );
    lines.push('');
    lines.push(sec.body || 'Not specified.');
    lines.push('');
  });

  if (doc.userStories.length > 0) {
    lines.push('## Appendix: User Stories & Acceptance Criteria');
    doc.userStories.forEach((s) => {
      lines.push(`### ${s.storyId} (${s.sourceRequirementIds.join(', ')})`);
      lines.push(s.statement);
      s.acceptanceCriteria.forEach((ac) => {
        lines.push(`- Given ${ac.given}, When ${ac.when}, Then ${ac.then}`);
      });
      lines.push('');
    });
  }

  return lines.join('\n');
}

export function formatSpecAsPlainText(doc: SpecificationDocument): string {
  const ordered = sortedSections(doc);
  const lines: string[] = [
    doc.title.toUpperCase(),
    '='.repeat(Math.min(72, Math.max(24, doc.title.length))),
    `Type: ${doc.docType.toUpperCase()} | Version: v${doc.versionNumber} (${doc.status}) | Updated: ${doc.updatedAt}`,
    '',
    'TABLE OF CONTENTS',
    ...ordered.map((s, idx) => `  ${idx + 1}. ${s.title}`),
    '',
  ];

  ordered.forEach((sec, idx) => {
    lines.push(`${idx + 1}. ${sec.title.toUpperCase()}`);
    lines.push('-'.repeat(Math.min(60, sec.title.length + 4)));
    lines.push(
      `[Provenance: ${sec.factTag}${sec.requirementRefs.length ? ` | Refs: ${sec.requirementRefs.join(', ')}` : ''}]`,
    );
    lines.push(sec.body || 'Not specified.');
    lines.push('');
  });

  return lines.join('\n');
}

/**
 * Wraps long lines and over-long tokens for single-byte Helvetica rendering in A4 PDF pages.
 */
export function wrapTextLines(text: string, maxChars = 82): string[] {
  const result: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trimEnd();
    if (!trimmed) {
      result.push('');
      continue;
    }
    const rawWords = trimmed.split(/\s+/);
    const words: string[] = [];
    for (const token of rawWords) {
      if (token.length <= maxChars) {
        words.push(token);
      } else {
        for (let i = 0; i < token.length; i += maxChars) {
          words.push(token.slice(i, i + maxChars));
        }
      }
    }

    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars) {
        if (current) result.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export interface PdfContentLine {
  text: string;
  bold?: boolean;
}

/**
 * Shared pure TypeScript PDF 1.4 renderer with pagination, A4 margins, Helvetica fonts,
 * and per-page "Page X of Y" footers.
 */
export function renderLinesToPdfBytes(
  contentLines: readonly PdfContentLine[],
  footerPrefix = 'Spastata',
): Uint8Array {
  const LINES_PER_PAGE = 44;
  const pages: Array<PdfContentLine[]> = [];
  for (let i = 0; i < contentLines.length; i += LINES_PER_PAGE) {
    pages.push(contentLines.slice(i, i + LINES_PER_PAGE));
  }
  if (pages.length === 0) pages.push([{ text: footerPrefix, bold: true }]);

  const encoder = new TextEncoder();
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: Regular Font, 4: Bold Font
  const pageObjNums: number[] = [];
  const nextObjStart = 5;

  const pageStreams: string[] = pages.map((pageLines, pageIdx) => {
    const ops: string[] = ['BT'];
    let y = 780;
    for (const line of pageLines) {
      const font = line.bold ? '/F2 11 Tf' : '/F1 10 Tf';
      ops.push(`${font} 1 0 0 1 54 ${y} Tm (${escapePdfText(line.text)}) Tj`);
      y -= 16;
    }
    ops.push(
      `/F1 9 Tf 1 0 0 1 54 36 Tm (${escapePdfText(`${footerPrefix} — Page ${pageIdx + 1} of ${pages.length}`)}) Tj`,
    );
    ops.push('ET');
    return ops.join('\n');
  });

  pageStreams.forEach((streamText, idx) => {
    const pageObjId = nextObjStart + idx * 2;
    const contentObjId = pageObjId + 1;
    pageObjNums.push(pageObjId);
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    const len = encoder.encode(streamText).length;
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${len} >>\nstream\n${streamText}\nendstream\nendobj\n`,
    );
  });

  const orderedObjects = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`,
    ...objects,
  ];

  const header = '%PDF-1.4\n';
  const chunks: string[] = [header];
  const offsets: number[] = [];
  let cursor = encoder.encode(header).length;

  for (const obj of orderedObjects) {
    offsets.push(cursor);
    chunks.push(obj);
    cursor += encoder.encode(obj).length;
  }

  const xrefOffset = cursor;
  const xrefLines = [
    'xref',
    `0 ${orderedObjects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ];
  const trailer = [
    'trailer',
    `<< /Size ${orderedObjects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF\n',
  ];

  chunks.push(xrefLines.join('\n') + '\n' + trailer.join('\n'));
  return encoder.encode(chunks.join(''));
}

/**
 * Pure TypeScript PDF 1.4 generator with section numbering, metadata header,
 * table of contents, wrapped body text, and per-page "Page X of Y" footers.
 */
export function exportSpecToPdfBytes(doc: SpecificationDocument): Uint8Array {
  const ordered = sortedSections(doc);
  const contentLines: PdfContentLine[] = [
    { text: doc.title, bold: true },
    {
      text: `Type: ${doc.docType.toUpperCase()} | Version: v${doc.versionNumber} (${doc.status}) | Updated: ${doc.updatedAt.slice(0, 10)}`,
    },
    { text: '' },
    { text: 'TABLE OF CONTENTS', bold: true },
    ...ordered.map((s, i) => ({ text: `${i + 1}. ${s.title}` })),
    { text: '' },
  ];

  ordered.forEach((sec, idx) => {
    contentLines.push({ text: `${idx + 1}. ${sec.title}`, bold: true });
    contentLines.push({
      text: `[Tag: ${sec.factTag}${sec.requirementRefs.length ? ` | Refs: ${sec.requirementRefs.join(', ')}` : ''}]`,
    });
    for (const wrapped of wrapTextLines(sec.body || 'Not specified.')) {
      contentLines.push({ text: wrapped });
    }
    contentLines.push({ text: '' });
  });

  return renderLinesToPdfBytes(contentLines, 'Spastata Specification Studio');
}

// ============================================================
// Pure TS ZIP Store Builder for Real OOXML (.docx) Export
// ============================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(
  files: ReadonlyArray<{ name: string; data: Uint8Array }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const sum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // Store (method 0)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(localHeader, data);
    centralParts.push(central);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    archive.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, pos);
    pos += part.length;
  }
  archive.set(eocd, pos);
  return archive;
}

function docxParagraph(text: string, style?: 'Heading1' | 'Heading2'): string {
  const pPr = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : '';
  return `<w:p>${pPr}<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

/**
 * Generates a valid binary Word OpenXML (.docx) archive with structured headings,
 * section numbering, TOC, project metadata, and requirement provenance.
 */
export function exportSpecToDocxBytes(doc: SpecificationDocument): Uint8Array {
  const ordered = sortedSections(doc);
  const paragraphs: string[] = [
    docxParagraph(doc.title, 'Heading1'),
    docxParagraph(
      `Document Type: ${doc.docType.toUpperCase()} | Version: v${doc.versionNumber} (${doc.status}) | Updated: ${doc.updatedAt}`,
    ),
    docxParagraph('Table of Contents', 'Heading2'),
    ...ordered.map((s, idx) => docxParagraph(`${idx + 1}. ${s.title}`)),
  ];

  ordered.forEach((sec, idx) => {
    paragraphs.push(docxParagraph(`${idx + 1}. ${sec.title}`, 'Heading2'));
    paragraphs.push(
      docxParagraph(
        `Provenance: ${sec.factTag}${sec.requirementRefs.length > 0 ? ` | Refs: ${sec.requirementRefs.join(', ')}` : ''}`,
      ),
    );
    for (const line of (sec.body || 'Not specified.').split(/\r?\n/)) {
      paragraphs.push(docxParagraph(line));
    }
  });

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
</w:styles>`;

  const enc = new TextEncoder();
  return buildZipArchive([
    { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
    { name: '_rels/.rels', data: enc.encode(relsXml) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(docRelsXml) },
    { name: 'word/styles.xml', data: enc.encode(stylesXml) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
  ]);
}
