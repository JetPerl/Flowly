import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const dataPath = path.join(
  projectRoot,
  'src',
  'shared',
  'legal',
  'legalDocumentsData.json',
);
const outputDir = path.join(projectRoot, 'assets', 'legal');
const chromePath =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const rawData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const SUPPORT_EMAIL = rawData.supportEmail;
const DOCUMENTS = Object.values(rawData.documents);

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function linkifySupportEmail(text) {
  const escaped = escapeHtml(text);
  return escaped.replaceAll(
    SUPPORT_EMAIL,
    `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`,
  );
}

function renderTableRow(row) {
  const leftParts = [];
  if (row.leftTitle) {
    leftParts.push(`<div class="cell-title">${escapeHtml(row.leftTitle)}</div>`);
  }
  if (Array.isArray(row.leftParagraphs)) {
    for (const p of row.leftParagraphs) {
      leftParts.push(`<p>${linkifySupportEmail(p)}</p>`);
    }
  }
  if (Array.isArray(row.leftBullets) && row.leftBullets.length > 0) {
    leftParts.push(
      `<ul class="cell-list">${row.leftBullets
        .map(b => `<li>${linkifySupportEmail(b)}</li>`)
        .join('\n')}</ul>`,
    );
  }

  const rightParts = [];
  if (Array.isArray(row.rightParagraphs)) {
    for (const p of row.rightParagraphs) {
      rightParts.push(`<p>${linkifySupportEmail(p)}</p>`);
    }
  }
  if (Array.isArray(row.rightChecks) && row.rightChecks.length > 0) {
    rightParts.push(
      `<div class="check-list">${row.rightChecks
        .map(
          item =>
            `<div class="check-row"><span class="check-mark">✓</span><span>${linkifySupportEmail(item)}</span></div>`,
        )
        .join('\n')}</div>`,
    );
  }
  if (Array.isArray(row.rightBullets) && row.rightBullets.length > 0) {
    rightParts.push(
      `<ul class="cell-list">${row.rightBullets
        .map(b => `<li>${linkifySupportEmail(b)}</li>`)
        .join('\n')}</ul>`,
    );
  }

  return `
    <tr>
      <td class="col-left">${leftParts.join('\n')}</td>
      <td class="col-right">${rightParts.join('\n')}</td>
    </tr>
  `;
}

function renderBlock(block) {
  if (block.type === 'paragraph') {
    return `<p>${linkifySupportEmail(block.text)}</p>`;
  }
  if (block.type === 'subheading') {
    return `<h3 class="subheading">${escapeHtml(block.text)}</h3>`;
  }
  if (block.type === 'bullets') {
    const items = block.items
      .map(item =>
        item.label
          ? `<li><strong>${escapeHtml(item.label)}</strong> ${linkifySupportEmail(item.text)}</li>`
          : `<li>${linkifySupportEmail(item.text)}</li>`,
      )
      .join('\n');
    return `<ul class="section-list">${items}</ul>`;
  }
  if (block.type === 'table') {
    const rowsHtml = block.rows.map(renderTableRow).join('\n');
    return `
      <table class="doc-table">
        <thead>
          <tr>
            <th class="col-left">${escapeHtml(block.headers[0])}</th>
            <th class="col-right">${escapeHtml(block.headers[1])}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    `;
  }
  return '';
}

function buildHtml(doc) {
  const summaryItems = doc.summaryBullets
    .map(
      item =>
        `<li><strong>${escapeHtml(item.label)}</strong> ${linkifySupportEmail(item.text)}</li>`,
    )
    .join('\n');

  const sectionsHtml = doc.sections
    .map(section => {
      const blocksHtml = section.blocks.map(renderBlock).join('\n');
      return `
        <section>
          <h2>${escapeHtml(section.heading)}</h2>
          ${blocksHtml}
        </section>
      `;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(doc.title)}</title>
    <style>
      @page {
        size: A4;
        margin: 16mm 16mm 18mm 16mm;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif;
        color: #111827;
        background: #ffffff;
        font-size: 9.8pt;
        line-height: 1.48;
        -webkit-font-smoothing: antialiased;
      }
      .effective-date {
        font-size: 9.5pt;
        color: #374151;
        margin: 0 0 14pt 0;
      }
      .summary-heading {
        font-size: 10.5pt;
        font-weight: 700;
        color: #111827;
        margin: 0 0 9pt 0;
      }
      .summary-list {
        margin: 0 0 18pt 0;
        padding-left: 15pt;
      }
      .summary-list li {
        margin-bottom: 8.5pt;
        color: #1f2937;
      }
      .summary-list strong {
        color: #111827;
        font-weight: 700;
      }
      section {
        margin-bottom: 14pt;
      }
      h2 {
        font-size: 10.6pt;
        font-weight: 700;
        color: #111827;
        margin: 16pt 0 7pt 0;
        break-after: avoid;
        page-break-after: avoid;
      }
      .subheading {
        font-size: 10pt;
        font-weight: 400;
        font-style: italic;
        color: #111827;
        margin: 12pt 0 6pt 0;
        break-after: avoid;
        page-break-after: avoid;
      }
      p {
        margin: 0 0 7.5pt 0;
        color: #1f2937;
        orphans: 3;
        widows: 3;
      }
      .section-list {
        margin: 4pt 0 8pt 0;
        padding-left: 15pt;
      }
      .section-list li {
        margin-bottom: 5.5pt;
        color: #1f2937;
      }
      .doc-table {
        width: 100%;
        border-collapse: collapse;
        margin: 8pt 0 12pt 0;
        font-size: 9.2pt;
        line-height: 1.44;
      }
      .doc-table thead {
        display: table-header-group;
      }
      .doc-table tr {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .doc-table th {
        background: #d1d5db;
        color: #111827;
        font-weight: 700;
        text-align: left;
        padding: 7pt 8pt;
        border: 0.75pt solid #374151;
      }
      .doc-table td {
        vertical-align: top;
        padding: 7pt 8pt;
        border: 0.75pt solid #374151;
        color: #1f2937;
      }
      .col-left {
        width: 36%;
      }
      .col-right {
        width: 64%;
      }
      .cell-title {
        font-weight: 700;
        color: #111827;
        margin-bottom: 4pt;
      }
      .doc-table td p:last-child {
        margin-bottom: 0;
      }
      .check-list {
        margin-top: 4pt;
      }
      .check-row {
        display: flex;
        align-items: flex-start;
        gap: 6pt;
        margin-bottom: 5pt;
      }
      .check-row:last-child {
        margin-bottom: 0;
      }
      .check-mark {
        color: #111827;
        font-weight: 600;
        flex: 0 0 auto;
        line-height: 1.4;
      }
      .cell-list {
        margin: 2pt 0 0 0;
        padding-left: 13pt;
      }
      .cell-list li {
        margin-bottom: 4pt;
      }
      .cell-list li:last-child {
        margin-bottom: 0;
      }
      a {
        color: #2563eb;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <p class="effective-date">Дата вступления в силу: ${escapeHtml(doc.effectiveDate)}</p>
    <p class="summary-heading">${escapeHtml(doc.summaryHeading)}</p>
    <ul class="summary-list">
      ${summaryItems}
    </ul>
    ${sectionsHtml}
  </body>
</html>`;
}

if (!fs.existsSync(chromePath)) {
  throw new Error(`Google Chrome not found at ${chromePath}`);
}

fs.mkdirSync(outputDir, { recursive: true });
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowly-legal-pdf-'));

try {
  for (const doc of DOCUMENTS) {
    const htmlPath = path.join(tempDir, `${doc.assetFileName}.html`);
    const pdfPath = path.join(outputDir, doc.assetFileName);
    fs.writeFileSync(htmlPath, buildHtml(doc), 'utf8');

    execFileSync(
      chromePath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-pdf-header-footer',
        `--print-to-pdf=${pdfPath}`,
        `file://${htmlPath}`,
      ],
      { stdio: 'pipe' },
    );

    const stat = fs.statSync(pdfPath);
    console.log(`Generated ${pdfPath} (${stat.size} bytes)`);
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
