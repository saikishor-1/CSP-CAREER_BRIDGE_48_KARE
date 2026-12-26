const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const { createCanvas } = require('@napi-rs/canvas');
const Tesseract = require('tesseract.js');
const { extractSkills, normalizeSkill } = require('./examService');
const { generateGeminiReply } = require('./geminiService');

const MAX_PDF_PAGES = 20;
const MIN_PAGE_ALNUM_CHARS = 35;
const MIN_PAGE_WORDS = 5;

// Excluded personal / non-skill resume sections (never extract skills from these sections)
const EXCLUDED_SECTION_RE = /^\s*(?:personal\s*(?:profile|details|info(?:rmation)?)|education(?:al)?(?:\s*(?:details|background|qualification))?|academic(?:\s*(?:details|background|record))?|hobbies|interests|strengths(?:\s*(?:&|and)\s*weaknesses)?|weaknesses|declaration|references|languages\s*(?:known|spoken)?|achievements|extra[\s-]?curricular|co[\s-]?curricular)\b/i;

// Skill / technical / experience sections that can contain valid skills
const INCLUDED_SECTION_RE = /^\s*(?:skills|technical\s*skills|core\s*competencies|technologies|tools\s*(?:&|and)\s*technologies|programming\s*skills|professional\s*summary|summary|profile\s*summary|objective|experience|work\s*experience|internship(?:s)?|projects?)\b/i;

// OCR-noisy skill header detection (e.g., "skits 000000..." next to "(Basics) - Beginner")
const SKILLS_SECTION_HEADER_RE = /^\s*(?:(?:technical|core|programming|computer|it|software|key|relevant|professional|digital)\s+)?(?:skills|competencies|technologies|skits)\b|^\s*tools\s*(?:&|and)\s*technologies\b/i;

// Ordinary words / false-positive aliases in database/data/skills.json that require strict context/casing
const AMBIGUOUS_CASE_OR_CONTEXT_SKILLS = new Set([
  'C', 'R', 'Go', 'Computer Vision', 'Excel', 'REST API', 'Spring', 'Express.js', 'Swift', 'TypeScript',
  'Artificial Intelligence', 'Machine Learning', 'Deep Learning', 'Data Structures and Algorithms', 'Node.js'
]);

// Recognized domain & development skill phrases beyond the 102 exam catalog entries
// (normalized consistently, never matched from project titles or personal traits)
const ADDITIONAL_SKILL_PATTERNS = [
  { canonical: 'Full Stack Development', regex: /\bfull[\s-]*stack\s+(?:web\s+)?development\b/i },
  { canonical: 'Web Development', regex: /\bweb\s+development\b/i },
  { canonical: 'Frontend Development', regex: /\bfront[\s-]*end\s+development\b/i },
  { canonical: 'Backend Development', regex: /\bback[\s-]*end\s+development\b/i },
  { canonical: 'Software Development', regex: /\bsoftware\s+development\b/i },
  { canonical: 'Mobile App Development', regex: /\bmobile\s+(?:app(?:lication)?\s+)?development\b/i },
  { canonical: 'Cloud Computing', regex: /\bcloud\s+computing\b/i },
  { canonical: 'Data Science', regex: /\bdata\s+science\b/i },
  { canonical: 'Database Management', regex: /\b(?:database\s+(?:management|design|administration)|dbms|rdbms)\b/i },
  { canonical: 'Version Control', regex: /\bversion\s+control\b/i },
  { canonical: 'Software Testing', regex: /\b(?:software\s+testing|manual\s+testing|automation\s+testing|qa\s+testing)\b/i },
  { canonical: 'UI/UX Design', regex: /\bui\s*\/\s*ux(?:\s+design)?\b/i },
  { canonical: 'Microservices', regex: /\bmicroservices(?:\s+architecture)?\b/i },
  { canonical: 'System Design', regex: /\bsystem\s+design\b/i },
  { canonical: 'Agile / Scrum', regex: /\b(?:agile\s+(?:methodology|development)|scrum)\b/i },
  { canonical: 'DevOps', regex: /\bdevops\b/i },
  { canonical: 'Figma', regex: /\bfigma\b/i },
  { canonical: 'JSON', regex: /\bjson\b/i },
  { canonical: 'XML', regex: /\bxml\b/i },
  { canonical: 'AJAX', regex: /\bajax\b/i },
  { canonical: 'JDBC', regex: /\bjdbc\b/i },
  { canonical: 'Servlets', regex: /\bservlets?\b/i },
  { canonical: 'Hibernate', regex: /\bhibernate\b/i }
];

// Terms that MUST NEVER appear as skills (PII, academic, personal traits, hobbies, filler words)
const FORBIDDEN_SKILL_TERMS_RE = /\b(?:fresher|enthusiastic|hardworking|honest|respectful|communication\s*skills?|teamwork|self[\s-]*motivated|hobbies|music|cooking|cricket|reading|declaration|hereby\s+declare|gender|female|male|date\s+of\s+birth|dob|nellore|india|telugu|english|hindi|college|university|school|mca|bca|b\.?tech|m\.?tech|b\.?sc|m\.?sc|intermediate|ssc|pursuing|cgpa|gpa|percentage|marks|internship|mini\s+project|project|management\s+system|platform|curriculum\s+vitae|resume|email|phone|mobile|address|objective|summary|experience)\b/i;

/**
 * Reconstructs clean line-by-line text from pdfjs-dist text items while preserving line breaks.
 */
function reconstructPageText(textContent) {
  if (!textContent || !Array.isArray(textContent.items)) return '';
  let lines = [];
  let currentLine = '';
  let lastY = null;

  for (const item of textContent.items) {
    const str = item.str || '';
    const y = Array.isArray(item.transform) ? item.transform[5] : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = str;
    } else {
      if (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ')) {
        currentLine += ' ';
      }
      currentLine += str;
    }

    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    } else {
      lastY = y;
    }
  }

  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n').trim();
}

/**
 * Checks whether extracted page text contains enough readable alphanumeric content
 * to skip OCR for that page.
 */
function isReadableTextSufficient(text) {
  if (!text || typeof text !== 'string') return false;
  const alnumMatches = text.match(/[a-zA-Z0-9]/g) || [];
  const words = text.trim().split(/\s+/).filter(w => /[a-zA-Z]{2,}/.test(w));
  return alnumMatches.length >= MIN_PAGE_ALNUM_CHARS && words.length >= MIN_PAGE_WORDS;
}

/**
 * Extracts readable text from PDF supporting:
 * - Text-selectable PDFs (native extraction, no OCR)
 * - Scanned/image-based PDFs (automatic Tesseract OCR fallback)
 * - Multi-page PDFs (exact page order 1..N)
 * - Mixed PDFs (native text on selectable pages, OCR only on scanned pages)
 */
async function extractPdfTextWithOcrFallback(dataBuffer) {
  // Validate PDF magic signature
  const header = dataBuffer.subarray(0, 5).toString('ascii');
  if (!header.startsWith('%PDF-')) {
    const err = new Error('Invalid or corrupted PDF file signature.');
    err.statusCode = 400;
    throw err;
  }

  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const uint8 = new Uint8Array(dataBuffer);
  const doc = await pdfjsLib.getDocument({ data: uint8, verbosity: 0 }).promise;

  const numPages = Math.min(doc.numPages || 1, MAX_PDF_PAGES);
  const pageTexts = [];
  let ocrPagesCount = 0;
  let nativePagesCount = 0;
  let tesseractWorker = null;

  try {
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const selectableText = reconstructPageText(textContent);

      if (isReadableTextSufficient(selectableText)) {
        pageTexts.push(selectableText);
        nativePagesCount++;
        continue;
      }

      // Scanned or image-heavy page -> render to PNG and run Tesseract OCR
      const viewport = page.getViewport({ scale: 2.5 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const pngBuffer = canvas.toBuffer('image/png');

      if (!tesseractWorker) {
        tesseractWorker = await Tesseract.createWorker('eng');
      }

      const { data: { text: ocrText } } = await tesseractWorker.recognize(pngBuffer);
      const cleanedOcr = (ocrText || '').trim();

      if (cleanedOcr) {
        pageTexts.push(cleanedOcr);
      } else if (selectableText) {
        pageTexts.push(selectableText);
      }
      ocrPagesCount++;
    }
  } finally {
    if (tesseractWorker) {
      await tesseractWorker.terminate().catch(() => {});
    }
    if (typeof doc.destroy === 'function') {
      await doc.destroy().catch(() => {});
    } else if (typeof doc.cleanup === 'function') {
      await doc.cleanup().catch(() => {});
    }
  }

  let combinedText = pageTexts.join('\n\n').trim();

  // Secondary safety fallback via pdf-parse if per-page extraction produced < 20 chars
  if (combinedText.length < 20) {
    try {
      const fallbackData = await pdfParse(dataBuffer);
      if (fallbackData?.text && fallbackData.text.trim().length > combinedText.length) {
        combinedText = fallbackData.text.trim();
      }
    } catch (e) {
      // ignore fallback error
    }
  }

  return {
    text: combinedText,
    meta: {
      numPages,
      nativePagesCount,
      ocrPagesCount,
      usedOcr: ocrPagesCount > 0
    }
  };
}

/**
 * Extracts text from uploaded PDF, DOCX, or plain-text resumes.
 */
async function extractTextFromResume(dataBuffer, fileMeta = {}) {
  const originalname = (fileMeta.originalname || '').toLowerCase();
  const mimetype = (fileMeta.mimetype || '').toLowerCase();
  const isPdfSignature = dataBuffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isZipSignature = dataBuffer.length >= 2 && dataBuffer[0] === 0x50 && dataBuffer[1] === 0x4b;

  if (mimetype === 'application/pdf' || originalname.endsWith('.pdf') || isPdfSignature) {
    return await extractPdfTextWithOcrFallback(dataBuffer);
  }

  if (
    originalname.endsWith('.docx') ||
    mimetype.includes('wordprocessingml') ||
    isZipSignature
  ) {
    const result = await mammoth.extractRawText({ buffer: dataBuffer });
    return {
      text: (result?.value || '').trim(),
      meta: { format: 'docx', usedOcr: false }
    };
  }

  if (originalname.endsWith('.doc')) {
    const err = new Error('Legacy binary .doc format is not supported. Please upload a .pdf or .docx file.');
    err.statusCode = 400;
    throw err;
  }

  if (mimetype.startsWith('text/') || originalname.endsWith('.txt')) {
    return {
      text: dataBuffer.toString('utf8').trim(),
      meta: { format: 'text', usedOcr: false }
    };
  }

  const err = new Error('Unsupported file format. Please upload a PDF or DOCX resume.');
  err.statusCode = 400;
  throw err;
}

/**
 * Filters out PII, Education, Hobbies, Strengths, Declarations, and non-skill boilerplate
 * while preserving Skills sections and concrete technical context.
 */
function filterToSkillBearingResumeText(rawText) {
  if (!rawText || typeof rawText !== 'string') return { filteredText: '', skillsBlockText: '' };

  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const keptLines = [];
  const skillsLines = [];
  let currentSection = 'general';

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) {
      if (keptLines.length > 0 && keptLines[keptLines.length - 1] !== '') {
        keptLines.push('');
      }
      continue;
    }

    // Strip PII lines (emails, phones, DOB, gender, addresses)
    if (
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(line) ||
      /(?:\+?\d[\d\s\-()]{7,}\d)/.test(line) && !/\b(?:20\d{2}|19\d{2})\b/.test(line) ||
      /^\s*(?:date\s*of\s*birth|dob|gender|marital\s*status|father'?s\s*name|address|nationality)\s*[:\-]/i.test(line)
    ) {
      continue;
    }

    // Detect OCR-noisy or standard section headers (supporting both standalone and inline "Heading: content" lines)
    const colonIdx = line.indexOf(':');
    const headingCandidate = (colonIdx !== -1 && colonIdx <= 35) ? line.slice(0, colonIdx) : line;
    const inlineContent = (colonIdx !== -1 && colonIdx <= 35) ? line.slice(colonIdx + 1).trim() : '';
    const cleanedHeadingCheck = headingCandidate.replace(/[0Oo]{4,}.*$/, '').replace(/[^a-zA-Z\s&/-]/g, '').trim();

    if (SKILLS_SECTION_HEADER_RE.test(cleanedHeadingCheck) && cleanedHeadingCheck.length <= 35) {
      currentSection = 'skills';
      keptLines.push('Technical Skills:');
      if (inlineContent) {
        const cleanInline = inlineContent.replace(/\s+[0Oo]{5,}\s*$/g, '').trim();
        if (cleanInline) {
          keptLines.push(cleanInline);
          skillsLines.push(cleanInline);
        }
      }
      continue;
    }

    if (EXCLUDED_SECTION_RE.test(cleanedHeadingCheck) && cleanedHeadingCheck.length <= 45) {
      currentSection = 'excluded';
      continue;
    }

    if (INCLUDED_SECTION_RE.test(cleanedHeadingCheck) && cleanedHeadingCheck.length <= 45) {
      currentSection = 'included';
      keptLines.push(line);
      continue;
    }

    if (currentSection === 'excluded') {
      continue;
    }

    // Clean bullet prefixes & OCR noise artifacts like trailing "00000000"
    const cleanLine = line
      .replace(/^[•●○▪▫■□*+«»\-–—|]+\s*/, '')
      .replace(/\s+[0Oo]{5,}\s*$/g, '')
      .trim();

    if (!cleanLine) continue;

    // Exclude academic percentage/degree lines if encountered in general header
    if (/\b(?:mca|bca|b\.?tech|m\.?tech|b\.?sc|m\.?sc|intermediate|ssc|university|college|high\s*school|cgpa|hereby\s+declare)\b/i.test(cleanLine)) {
      continue;
    }

    // Strip project title labels (e.g. "Mini Project: Blood Bank Management System") so project names don't invent skills
    if (/^(?:mini\s+)?project\s*[:\-]/i.test(cleanLine)) {
      continue;
    }

    if (currentSection === 'skills') {
      skillsLines.push(cleanLine);
    }
    keptLines.push(cleanLine);
  }

  return {
    filteredText: keptLines.join('\n').trim(),
    skillsBlockText: skillsLines.join('\n').trim()
  };
}

/**
 * Validates ambiguous short/English-word skills to prevent false positives
 * (e.g., "go" verb vs Go language, "rest" vs REST API, "CV" vs Computer Vision, "C" in initials).
 */
function verifyCatalogMatchIsGenuine(skillName, filteredText, skillsBlockText) {
  if (!AMBIGUOUS_CASE_OR_CONTEXT_SKILLS.has(skillName)) {
    return true;
  }

  const target = skillsBlockText || filteredText;

  switch (skillName) {
    case 'C':
      return /\b(?:C\s+Programming|C\s+Language)\b/i.test(filteredText) ||
        /(?:^|[,/|:\s•*])C(?=$|[,/|:\s(])/m.test(skillsBlockText) ||
        /(?:Skills|Languages|Technologies)\s*[:\-][^\n]*(?:^|[,/\s])C(?=$|[,/\s])/im.test(filteredText);
    case 'R':
      return /\b(?:R\s+Programming|R\s+Language|RStudio)\b/i.test(filteredText) ||
        /(?:^|[,/|:\s•*])R(?=$|[,/|:\s(])/m.test(skillsBlockText);
    case 'Go':
      return /\bGolang\b/i.test(filteredText) || /\bGo\b/.test(skillsBlockText) ||
        /(?:Skills|Languages|Stack|Technologies|Experience)\s*[:\-][^\n]*\bGo\b/.test(filteredText);
    case 'Computer Vision':
      return /\bComputer\s+Vision\b/i.test(filteredText) || /\bOpenCV\b/i.test(filteredText);
    case 'Excel':
      return /\b(?:Microsoft\s+Excel|MS\s+Excel|Excel)\b/.test(filteredText) && !/\bto\s+excel\b/i.test(filteredText);
    case 'REST API':
      return /\bREST(?:ful)?\s*APIs?\b/i.test(filteredText) || /\bREST\b/.test(skillsBlockText);
    case 'Spring':
      return /\bSpring\s+(?:Framework|Boot|MVC|Data|Security)\b/i.test(filteredText) || /\bSpring\b/.test(skillsBlockText);
    case 'Express.js':
      return /\bExpress(?:\.js|JS)\b/i.test(filteredText) || /\bExpress\b/.test(skillsBlockText);
    case 'Swift':
      return /\bSwift(?:UI)?\b/.test(filteredText) && /\b(?:iOS|Xcode|Mobile|SwiftUI|Skills|Languages)\b/i.test(filteredText);
    case 'TypeScript':
      return /\bTypeScript\b/i.test(filteredText) || /\bTS\b/.test(skillsBlockText);
    case 'Artificial Intelligence':
      return /\bArtificial\s+Intelligence\b/i.test(filteredText) || /\bAI\b/.test(filteredText);
    case 'Machine Learning':
      return /\bMachine\s+Learning\b/i.test(filteredText) || /\bML\b/.test(filteredText);
    case 'Deep Learning':
      return /\bDeep\s+Learning\b/i.test(filteredText) || /\bDL\b/.test(filteredText);
    case 'Data Structures and Algorithms':
      return /\bData\s+Structures(?:\s+(?:&|and)\s+Algorithms)?\b/i.test(filteredText) || /\bDSA\b/.test(filteredText) || /\bAlgorithms\b/i.test(skillsBlockText);
    case 'Node.js':
      return /\bNode(?:\.js|JS|\s+JS)\b/i.test(filteredText) || /\bNode\b/.test(skillsBlockText);
    default:
      return true;
  }
}

/**
 * Verifies that any candidate skill is genuinely supported by text in the resume
 * (prevents invention/hallucination) and is NOT PII/education/ordinary prose.
 */
function isCleanGroundedSkill(candidate, resumeText) {
  if (!candidate || typeof candidate !== 'string') return false;
  const cleaned = candidate.trim();
  if (cleaned.length < 2 || cleaned.length > 48) return false;
  if (cleaned.split(/\s+/).length > 5) return false;
  if (FORBIDDEN_SKILL_TERMS_RE.test(cleaned)) return false;
  if (/^\d+%?$/.test(cleaned)) return false;

  // Must have explicit textual support in the resume
  const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directRe = new RegExp(`(?<=^|[^a-zA-Z0-9])${escaped}(?=$|[^a-zA-Z0-9])`, 'i');
  return directRe.test(resumeText);
}

/**
 * Extracts ONLY relevant technical, development, tool, framework, database, cloud, and professional skills.
 * Returns a clean, normalized, deduplicated array of skill strings: ["Skill 1", "Skill 2", ...]
 */
async function extractRelevantSkillsOnly(rawText) {
  const { filteredText, skillsBlockText } = filterToSkillBearingResumeText(rawText);
  const scanSource = filteredText || rawText;

  const finalSkillsMap = new Map(); // lowercase canonical -> canonical string

  const addSkill = (rawSkill) => {
    const cleaned = String(rawSkill || '')
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s*[-–—]\s*(?:beginner|intermediate|advanced|basic(?:s)?|proficient|expert)\b.*$/i, '')
      .trim();
    if (!cleaned || FORBIDDEN_SKILL_TERMS_RE.test(cleaned)) return;

    const canonical = normalizeSkill(cleaned);
    const key = canonical.toLowerCase();
    if (!finalSkillsMap.has(key)) {
      finalSkillsMap.set(key, canonical);
    }
  };

  // 1. Run deterministic catalog extraction with false-positive filtering
  const catalogMatches = await extractSkills(scanSource);
  for (const m of catalogMatches) {
    if (verifyCatalogMatchIsGenuine(m.name, scanSource, skillsBlockText)) {
      addSkill(m.name);
    }
  }

  // 2. Match recognized development/domain skill phrases explicitly present in resume
  for (const pattern of ADDITIONAL_SKILL_PATTERNS) {
    if (pattern.regex.test(scanSource)) {
      addSkill(pattern.canonical);
    }
  }

  // 3. Parse explicit skill bullets in Skills section (e.g. "Python (Basics) - Beginner", "React, Tailwind")
  // Only accept tokens that map to a recognized technical/domain skill to avoid treating ordinary prose words as skills.
  const { DOMAIN_SCHEMA_MAP } = require('./examService');
  if (skillsBlockText) {
    const skillTokens = skillsBlockText
      .split(/[\n,;•|]+/)
      .map(s => s
        .replace(/^[a-zA-Z\s/&]+:\s*/g, '')
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*[-–—]\s*(?:beginner|intermediate|advanced|basics?|expert)\b.*$/i, '')
        .trim()
      )
      .filter(Boolean);

    for (const token of skillTokens) {
      if (token.length >= 2 && token.length <= 42 && token.split(/\s+/).length <= 4 && !FORBIDDEN_SKILL_TERMS_RE.test(token)) {
        const normalized = normalizeSkill(token);
        const isKnownCatalog = Boolean(DOMAIN_SCHEMA_MAP[normalized]);
        const isKnownExtra = ADDITIONAL_SKILL_PATTERNS.some(p => p.canonical.toLowerCase() === normalized.toLowerCase() || p.regex.test(token));
        if ((isKnownCatalog || isKnownExtra) && verifyCatalogMatchIsGenuine(normalized, scanSource, skillsBlockText)) {
          addSkill(normalized);
        }
      }
    }
  }

  // 4. Optional Gemini validation/supplement ONLY on PII-stripped text, verified strictly against literal text support
  if (process.env.GEMINI_API_KEY && scanSource.length >= 20) {
    try {
      const systemInstruction = `You extract ONLY relevant technical, programming, framework, tool, database, cloud, and professional skills from resume text.
STRICT RULES:
1. Extract ONLY skills explicitly stated in the text. NEVER invent or infer skills from project titles or company names.
2. NEVER include candidate name, email, phone, address, DOB, gender, education, college, percentages, hobbies, strengths, declarations, or full sentences.
3. Strip level words like "(Basics)", "Beginner", "Intermediate".
4. Return ONLY valid JSON: {"skills": ["Skill 1", "Skill 2"]}`;

      const res = await generateGeminiReply(
        `Extract only explicit skills from this filtered resume text:\n\n${scanSource.slice(0, 6000)}`,
        systemInstruction,
        { jsonMode: true, disableThinking: true, maxOutputTokens: 400, timeoutMs: 7000, maxModels: 1 }
      );
      let txt = (res.text || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const first = txt.indexOf('{');
      const last = txt.lastIndexOf('}');
      if (first !== -1 && last > first) txt = txt.slice(first, last + 1);
      const parsed = JSON.parse(txt);
      if (Array.isArray(parsed.skills)) {
        for (const s of parsed.skills) {
          if (typeof s === 'string' && isCleanGroundedSkill(s, scanSource)) {
            const normalized = normalizeSkill(s);
            if (verifyCatalogMatchIsGenuine(normalized, scanSource, skillsBlockText)) {
              addSkill(normalized);
            }
          }
        }
      }
    } catch (e) {
      // Deterministic skills already extracted cleanly; ignore Gemini timeout/rate limit
    }
  }

  return Array.from(finalSkillsMap.values());
}

module.exports = {
  extractTextFromResume,
  extractPdfTextWithOcrFallback,
  extractRelevantSkillsOnly,
  filterToSkillBearingResumeText
};
