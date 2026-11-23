import JSZip from 'jszip';
import mammoth from 'mammoth';
import sharp from 'sharp';
import { extractText, getDocumentProxy } from 'unpdf';
import { generateText } from 'ai';
import { logger } from '../lib/logger.js';
import { llmAvailable, visionModel } from './provider.js';

export type Extracted = { text: string; pages?: number; method: string; warnings: string[] };

const OCR_PROMPT =
  'Transcribe this exam paper / study material faithfully. Keep the original wording, question numbers ' +
  '(Q1, Q2, 1(a) ...) and marks in brackets exactly as written. Write maths and code as plain text. ' +
  'Do not add commentary, answers or headings that are not on the page. If something is unreadable, write [illegible].';

const MIN_CHARS_PER_PAGE = 60;

async function ocr(data: Buffer, mediaType: string): Promise<string> {
  const { text } = await generateText({
    model: visionModel(),
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: OCR_PROMPT },
          { type: 'file', data, mediaType },
        ],
      },
    ],
  });
  return text.trim();
}

async function extractPdf(buf: Buffer): Promise<Extracted> {
  const warnings: string[] = [];
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = text as string[];
  const lowPages = pages.map((p, i) => ({ i, n: p.replace(/\s+/g, '').length })).filter((p) => p.n < MIN_CHARS_PER_PAGE);
  if (lowPages.length === 0) return { text: pages.join('\n\n'), pages: totalPages, method: 'pdf-text', warnings };

  // Some pages are scanned images: let the vision model read the whole PDF (both Gemini and OpenAI accept PDFs).
  if (llmAvailable()) {
    try {
      const t = await ocr(buf, 'application/pdf');
      return { text: t, pages: totalPages, method: `pdf-ocr(${lowPages.length}/${totalPages} scanned pages)`, warnings };
    } catch (err) {
      logger.warn({ err }, 'PDF OCR failed; falling back to embedded text');
      warnings.push('OCR failed for scanned pages');
    }
  } else {
    warnings.push(`${lowPages.length} page(s) look scanned but no LLM is configured for OCR`);
  }
  return { text: pages.join('\n\n'), pages: totalPages, method: 'pdf-text', warnings };
}

async function extractImage(buf: Buffer, mime: string): Promise<Extracted> {
  if (!llmAvailable()) {
    return { text: '', method: 'image', warnings: ['Photographed papers need an LLM for OCR: add an LLM API key'] };
  }
  let data = buf;
  let mediaType = mime;
  try {
    // normalise orientation/size; HEIC may not be decodable by the bundled libvips, in which case send it raw
    data = await sharp(buf).rotate().resize({ height: 2200, width: 2200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
    mediaType = 'image/jpeg';
  } catch (err) {
    logger.warn({ err, mime }, 'sharp could not convert image; sending original to OCR');
  }
  return { text: await ocr(data, mediaType), method: 'image-ocr', warnings: [] };
}

async function extractPptx(buf: Buffer): Promise<Extracted> {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  const parts: string[] = [];
  for (const [i, f] of slides.entries()) {
    const xml = await zip.file(f)!.async('string');
    const paras = xml.split(/<\/a:p>/).map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeXml(m[1]!)).join('')).filter((s) => s.trim());
    if (paras.length) parts.push(`## Slide ${i + 1}: ${paras[0]}\n${paras.slice(1).join('\n')}`);
  }
  return { text: parts.join('\n\n'), pages: slides.length, method: 'pptx', warnings: [] };
}

function decodeXml(s: string) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

export async function extractTextFrom(buf: Buffer, mimeType: string): Promise<Extracted> {
  if (mimeType === 'application/pdf') return extractPdf(buf);
  if (mimeType.startsWith('image/')) return extractImage(buf, mimeType);
  if (mimeType.endsWith('wordprocessingml.document')) {
    const { value } = await mammoth.extractRawText({ buffer: buf });
    return { text: value, method: 'docx', warnings: [] };
  }
  if (mimeType.endsWith('presentationml.presentation')) return extractPptx(buf);
  if (mimeType.startsWith('text/')) return { text: buf.toString('utf8'), method: 'text', warnings: [] };
  throw new Error(`Unsupported type ${mimeType}`);
}
