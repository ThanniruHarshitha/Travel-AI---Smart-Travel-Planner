import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const DOCGEN_NODE_MODULES = process.env.TRAVELAI_DOCGEN_MODULES
  || path.join(process.env.TEMP || 'C:\\Users\\HP\\AppData\\Local\\Temp', 'travelai_docgen', 'node_modules');

const require = createRequire(import.meta.url);
const { marked } = require(path.join(DOCGEN_NODE_MODULES, 'marked'));
const katex = require(path.join(DOCGEN_NODE_MODULES, 'katex'));
const { chromium } = require(path.join(DOCGEN_NODE_MODULES, 'playwright-core'));

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const MD_PATH = path.join(DOCS_DIR, 'Technical_Handbook.md');
const PDF_PATH = path.join(DOCS_DIR, 'Technical_Handbook.pdf');
const WRITE_TXT = process.argv.includes('--txt');
const TXT_PATH = path.join(process.env.TEMP || 'C:\\Users\\HP\\AppData\\Local\\Temp', 'Technical_Handbook.txt');
const TEMP_HTML_PATH = path.join(process.env.TEMP || 'C:\\Users\\HP\\AppData\\Local\\Temp', 'travelai_docgen', 'knowledge_base_print.html');

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function renderKatexInMarkdown(md) {
  // Protect fenced code blocks and inline code spans before math replacement
  const codePlaceholders = [];
  let protectedMd = md.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(match);
    return `@@CODE_BLOCK_${idx}@@`;
  });

  // Display math $$...$$
  protectedMd = protectedMd.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
    try {
      const rendered = katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false });
      return `\n<div class="math-display">${rendered}</div>\n`;
    } catch {
      return `<pre>${expr}</pre>`;
    }
  });

  // Inline math $...$ (avoid matching currency like ₹500 or $100 when single)
  protectedMd = protectedMd.replace(/\$([^\n$]+?)\$/g, (full, expr) => {
    // Skip if it looks like a plain currency literal like $100 or $1,500
    if (/^\s*[\d,.]+\s*$/.test(expr)) return full;
    try {
      return katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false });
    } catch {
      return full;
    }
  });

  // Restore code blocks
  return protectedMd.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, idx) => codePlaceholders[Number(idx)]);
}

function buildPlainText(md) {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '[Figure: $1 — $2]')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/^>\s*\[!(NOTE|IMPORTANT|WARNING|TIP|CAUTION)\]\s*/gm, '[$1] ')
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => `\n[Formula]: ${expr.trim()}\n`)
    .trim() + '\n';
}

async function main() {
  if (!fs.existsSync(MD_PATH)) {
    throw new Error(`Missing source Markdown: ${MD_PATH}`);
  }

  const rawMd = fs.readFileSync(MD_PATH, 'utf8');
  if (WRITE_TXT) {
    fs.writeFileSync(TXT_PATH, buildPlainText(rawMd), 'utf8');
    console.log(`Wrote optional plain text: ${TXT_PATH}`);
  }

  // Strip the top-level # title if present so cover page stays clean
  const contentMd = rawMd.replace(/^#\s+[^\n]+\n/, '');
  const mathProcessedMd = renderKatexInMarkdown(contentMd);

  const headings = [];
  const usedSlugs = new Map();
  const renderer = new marked.Renderer();

  renderer.heading = function ({ tokens, depth }) {
    const htmlText = this.parser.parseInline(tokens);
    const plainText = htmlText.replace(/<[^>]+>/g, '').trim();
    let id = slugify(plainText) || `sec-${headings.length + 1}`;
    const count = usedSlugs.get(id) || 0;
    usedSlugs.set(id, count + 1);
    if (count > 0) id = `${id}-${count + 1}`;
    if (depth >= 2 && depth <= 3) {
      headings.push({ depth, text: plainText, id });
    }
    const cls = depth === 2 && plainText.startsWith('PART ') ? ' class="part-heading"' : '';
    return `<h${depth} id="${id}"${cls}>${htmlText}</h${depth}>\n`;
  };

  renderer.image = function ({ href, title, text }) {
    let resolvedHref = href;
    if (href && !/^https?:\/\//i.test(href) && !href.startsWith('file://')) {
      const abs = path.resolve(DOCS_DIR, href);
      if (fs.existsSync(abs) && abs.toLowerCase().endsWith('.svg')) {
        const svgRaw = fs.readFileSync(abs, 'utf8');
        return `<figure class="diagram-figure"><div class="svg-wrap">${svgRaw}</div><figcaption>${text || ''}</figcaption></figure>`;
      }
      resolvedHref = pathToFileURL(abs).href;
    }
    const titleAttr = title ? ` title="${title}"` : '';
    return `<figure class="img-figure"><img src="${resolvedHref}" alt="${text || ''}"${titleAttr} /><figcaption>${text || ''}</figcaption></figure>`;
  };

  renderer.blockquote = function ({ tokens }) {
    const body = this.parser.parse(tokens);
    const match = body.match(/^\s*<p>\[!(NOTE|IMPORTANT|WARNING|TIP|CAUTION)\]\s*/i);
    if (match) {
      const kind = match[1].toUpperCase();
      const cleaned = body.replace(/^\s*<p>\[!(NOTE|IMPORTANT|WARNING|TIP|CAUTION)\]\s*/i, `<p><strong>${kind}:</strong> `);
      return `<div class="callout callout-${kind.toLowerCase()}">${cleaned}</div>\n`;
    }
    return `<blockquote>${body}</blockquote>\n`;
  };

  const bodyHtml = marked.parse(mathProcessedMd, { renderer, gfm: true, breaks: false });

  const tocItemsHtml = headings
    .map((h) => `<li class="toc-l${h.depth}"><a href="#${h.id}">${h.text}</a></li>`)
    .join('\n');

  const katexCssPath = pathToFileURL(path.join(DOCGEN_NODE_MODULES, 'katex', 'dist', 'katex.min.css')).href;

  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>TravelAI v2.1 — Complete Master Knowledge Base</title>
  <link rel="stylesheet" href="${katexCssPath}" />
  <style>
    @page {
      size: A4;
      margin: 18mm 14mm 18mm 14mm;
    }
    @page :first {
      margin: 16mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
      color: #0F172A;
      font-size: 9.5pt;
      line-height: 1.5;
      margin: 0;
      padding: 0;
    }
    .cover-page {
      min-height: 252mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 2px solid #0F766E;
      border-radius: 10px;
      padding: 28px 32px;
      background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 35%, #F8FAFC 100%);
      page-break-after: always;
    }
    .cover-inst {
      text-align: center;
      border-bottom: 2px solid #0F766E;
      padding-bottom: 16px;
    }
    .cover-inst .college { font-size: 14pt; font-weight: 700; color: #0F766E; letter-spacing: 0.4px; }
    .cover-inst .dept { font-size: 11pt; font-weight: 600; color: #334155; margin-top: 4px; }
    .cover-inst .program { font-size: 10pt; color: #475569; margin-top: 4px; }
    .cover-main { text-align: center; margin: 36px 0; }
    .cover-badge {
      display: inline-block;
      background: #CCFBF1;
      color: #0F766E;
      border: 1px solid #99F6E4;
      padding: 5px 14px;
      border-radius: 999px;
      font-size: 9pt;
      font-weight: 700;
      margin-bottom: 16px;
    }
    .cover-title { font-size: 24pt; font-weight: 800; color: #0F172A; margin: 0 0 10px 0; line-height: 1.2; }
    .cover-subtitle { font-size: 12pt; color: #334155; margin: 0 auto; max-width: 88%; }
    .cover-meta {
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      padding: 14px 18px;
      font-size: 9pt;
    }
    .cover-meta table { width: 100%; border-collapse: collapse; margin: 0; }
    .cover-meta td { padding: 4px 8px; border-bottom: 1px solid #E2E8F0; }
    .cover-meta tr:last-child td { border-bottom: none; }
    .cover-meta td:first-child { font-weight: 700; color: #0F766E; width: 34%; }
    .toc-page { page-break-after: always; }
    .toc-title { font-size: 16pt; color: #0F766E; border-bottom: 2px solid #0F766E; padding-bottom: 6px; margin-top: 0; }
    .toc-list { list-style: none; padding: 0; margin: 10px 0; columns: 2; column-gap: 18px; }
    .toc-list li { break-inside: avoid; margin-bottom: 3px; font-size: 8.2pt; }
    .toc-list li.toc-l2 { font-weight: 700; color: #0F766E; margin-top: 6px; }
    .toc-list li.toc-l3 { padding-left: 10px; color: #334155; }
    .toc-list a { color: inherit; text-decoration: none; }
    .toc-list a:hover { text-decoration: underline; }
    h2 {
      font-size: 14pt;
      color: #0F766E;
      border-bottom: 2px solid #CCFBF1;
      padding-bottom: 4px;
      margin-top: 20px;
      break-after: avoid;
    }
    h2.part-heading {
      background: #0F766E;
      color: #FFFFFF;
      padding: 8px 12px;
      border-radius: 6px;
      border-bottom: none;
      margin-top: 22px;
    }
    h3 { font-size: 11.2pt; color: #0F172A; margin-top: 14px; margin-bottom: 6px; break-after: avoid; }
    h4 { font-size: 10pt; color: #1E293B; margin-top: 10px; margin-bottom: 4px; break-after: avoid; }
    p { margin: 5px 0 8px 0; }
    ul, ol { margin: 4px 0 8px 0; padding-left: 20px; }
    li { margin-bottom: 3px; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 14px 0;
      font-size: 7.9pt;
    }
    th {
      background: #0F766E;
      color: #FFFFFF;
      text-align: left;
      padding: 5px 6px;
      border: 1px solid #0F766E;
    }
    td {
      padding: 4px 6px;
      border: 1px solid #CBD5E1;
      vertical-align: top;
      word-break: normal;
      overflow-wrap: anywhere;
    }
    tr:nth-child(even) td { background: #F8FAFC; }
    tr { break-inside: avoid; }
    code {
      font-family: "Cascadia Code", "Consolas", monospace;
      font-size: 8.3pt;
      background: #F1F5F9;
      padding: 1px 4px;
      border-radius: 3px;
      color: #0F172A;
    }
    pre {
      background: #0F172A;
      color: #F8FAFC;
      padding: 10px 12px;
      border-radius: 6px;
      font-size: 8pt;
      line-height: 1.4;
      white-space: pre-wrap;
      word-break: break-word;
      break-inside: avoid;
    }
    pre code { background: transparent; color: inherit; padding: 0; }
    .math-display {
      margin: 8px 0;
      padding: 6px 10px;
      background: #F8FAFC;
      border-left: 3px solid #0F766E;
      overflow-x: hidden;
      break-inside: avoid;
    }
    .callout {
      border-left: 4px solid #0F766E;
      background: #F0FDFA;
      padding: 8px 12px;
      border-radius: 4px;
      margin: 10px 0;
      break-inside: avoid;
    }
    .callout-important { border-left-color: #D97706; background: #FFFBEB; }
    .callout-warning { border-left-color: #DC2626; background: #FEF2F2; }
    figure { margin: 12px 0; text-align: center; break-inside: avoid; }
    figure img { max-width: 96%; max-height: 135mm; width: auto; height: auto; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 6px; }
    .svg-wrap { max-width: 100%; overflow: hidden; border: 1px solid #E2E8F0; border-radius: 6px; padding: 6px; background: #FFFFFF; }
    .svg-wrap svg { max-width: 100% !important; max-height: 130mm !important; width: auto !important; height: auto !important; margin: 0 auto; display: block; }
    figcaption { font-size: 8pt; color: #475569; margin-top: 4px; font-style: italic; }
    hr { border: none; border-top: 1px solid #CBD5E1; margin: 14px 0; }
  </style>
</head>
<body>
  <section class="cover-page">
    <div class="cover-inst">
      <div class="college">TRAVELAI TECHNICAL HANDBOOK</div>
      <div class="dept">Standalone Full-Stack Software Engineering &amp; Research Documentation</div>
      <div class="program">Version v2.1 · Authoritative Frozen Codebase Reference</div>
    </div>
    <div class="cover-main">
      <div class="cover-badge">v2.1 FROZEN BASELINE · COMPLETE SYSTEM REFERENCE</div>
      <h1 class="cover-title">TravelAI — AI-Powered Smart Travel Planner</h1>
      <p class="cover-subtitle">System Architecture, Algorithms, Implementation, Validation and Research Methodology</p>
    </div>
    <div class="cover-meta">
      <table>
        <tr><td>Active Branch</td><td><code>feature/integrated-travel-planning</code></td></tr>
        <tr><td>Frozen Commit</td><td><code>2f791209f0381b39a6c62f8045146bcea6f5aafa</code></td></tr>
        <tr><td>Checkpoint Tag</td><td><code>v2.1-stage8.12-freeze</code></td></tr>
        <tr><td>Source Coverage</td><td>107 tracked files (98 app/root + 9 historical docs) · 12 modules · 54 REST endpoints · 7 unique Socket.IO events · 5 MongoDB models</td></tr>
        <tr><td>Primary Stack</td><td>React 19 + Vite 8 · Node.js (20.19+/22.12+) + Express 4 · MongoDB Atlas + Mongoose · Groq LLM · Socket.IO · Leaflet</td></tr>
      </table>
    </div>
  </section>

  <section class="toc-page">
    <h2 class="toc-title">Table of Contents</h2>
    <ul class="toc-list">
      ${tocItemsHtml}
    </ul>
  </section>

  <main>
    ${bodyHtml}
  </main>
</body>
</html>`;

  fs.mkdirSync(path.dirname(TEMP_HTML_PATH), { recursive: true });
  fs.writeFileSync(TEMP_HTML_PATH, fullHtml, 'utf8');
  console.log(`Wrote intermediate HTML: ${TEMP_HTML_PATH}`);

  const chromeExe = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser = await chromium.launch({
    executablePath: fs.existsSync(chromeExe) ? chromeExe : undefined,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu']
  });

  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(TEMP_HTML_PATH).href, { waitUntil: 'networkidle' });
    await page.pdf({
      path: PDF_PATH,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="font-size:7.5pt;color:#64748B;width:100%;padding:0 14mm;display:flex;justify-content:space-between;"><span>TravelAI v2.1 — Complete Master Knowledge Base</span><span>v2.1-stage8.12-freeze</span></div>`,
      footerTemplate: `<div style="font-size:7.5pt;color:#64748B;width:100%;padding:0 14mm;display:flex;justify-content:space-between;"><span>TravelAI — AI-Powered Smart Travel Planner (v2.1)</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: '18mm', right: '14mm', bottom: '18mm', left: '14mm' }
    });
    console.log(`Generated PDF: ${PDF_PATH}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
