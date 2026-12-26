const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const jwt = require('jsonwebtoken');
const { createCanvas } = require('@napi-rs/canvas');
const db = require('../db');
const {
  extractTextFromResume,
  extractRelevantSkillsOnly
} = require('../services/resumeExtractionService');

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';
const BASE = 'http://localhost:5000';
const SAMPLE_SCANNED_PDF = 'C:/Users/Pampana Sai Kishore/Downloads/WhatsApp Image 2026-12-12 at 6.06.50 PM.pdf';

/**
 * Helper: Renders lines of text into a crisp JPEG buffer (simulating a scanned page).
 */
function renderLinesToJpeg(lines, width = 1200, height = 1600) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 34px Arial, sans-serif';

  let y = 100;
  for (const line of lines) {
    ctx.fillText(line, 70, y);
    y += 58;
  }
  return canvas.toBuffer('image/jpeg', 92);
}

/**
 * Helper: Builds a valid PDF buffer supporting selectable text pages and/or scanned JPEG image pages.
 * pages = [{ type: 'text', lines: [...] }, { type: 'image', jpegBuffer, width, height }]
 */
function buildCustomPdfBuffer(pages) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length; // 1-based obj id
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj('');   // placeholder 2
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds = [];

  for (const pageSpec of pages) {
    if (pageSpec.type === 'text') {
      let streamStr = 'BT\n/F1 14 Tf\n50 750 Td\n18 TL\n';
      for (const line of pageSpec.lines) {
        const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
        streamStr += `(${escaped}) Tj\nT*\n`;
      }
      streamStr += 'ET\n';
      const contentId = addObj(`<< /Length ${Buffer.byteLength(streamStr, 'utf8')} >>\nstream\n${streamStr}endstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    } else if (pageSpec.type === 'image') {
      const w = pageSpec.width || 1200;
      const h = pageSpec.height || 1600;
      const imgBuf = pageSpec.jpegBuffer;
      const imgHeader = `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBuf.length} >>\nstream\n`;
      const imgFooter = `\nendstream`;
      const imgObjBuf = Buffer.concat([Buffer.from(imgHeader, 'ascii'), imgBuf, Buffer.from(imgFooter, 'ascii')]);
      const imgId = addObj(imgObjBuf);

      const contentStr = `q\n612 0 0 792 0 0 cm\n/Im0 Do\nQ\n`;
      const contentId = addObj(`<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = [Buffer.from('%PDF-1.4\n', 'ascii')];
  const offsets = [0];
  let currentOffset = chunks[0].length;

  for (let i = 0; i < objects.length; i++) {
    offsets.push(currentOffset);
    const prefix = Buffer.from(`${i + 1} 0 obj\n`, 'ascii');
    const body = Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(objects[i], 'utf8');
    const suffix = Buffer.from('\nendobj\n', 'ascii');
    chunks.push(prefix, body, suffix);
    currentOffset += prefix.length + body.length + suffix.length;
  }

  const xrefStart = currentOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xref + trailer, 'ascii'));

  return Buffer.concat(chunks);
}

/**
 * Helper: Builds a genuine .docx buffer via Python's built-in zipfile module.
 */
function buildDocxBuffer(textLines) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paragraphs = textLines.map(l => `<w:p><w:r><w:t>${esc(l)}</w:t></w:r></w:p>`).join('');
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>`;
  const pyScript = `
import sys, io, zipfile
doc_xml = sys.stdin.read()
buf = io.BytesIO()
with zipfile.ZipFile(buf, 'w') as z:
    z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/document.xml', doc_xml)
sys.stdout.buffer.write(buf.getvalue())
`;
  return execFileSync('python', ['-c', pyScript], { input: docXml });
}

async function uploadBufferToApi(token, buffer, filename, mimetype) {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimetype });
  form.append('resume', blob, filename);

  const res = await fetch(`${BASE}/api/resume/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function runTests() {
  console.log('=== STARTING SCANNED PDF OCR & SKILLS-ONLY EXTRACTION TESTS ===\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, msg) {
    if (condition) {
      console.log(`  PASS: ${msg}`);
      passed++;
    } else {
      console.error(`  FAIL: ${msg}`);
      failed++;
    }
  }

  const testUserId = 'student_001';
  const token = jwt.sign(
    { id: testUserId, email: 'student@email.com', role: 'student', name: 'Demo Student' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  const uploadsDir = path.join(__dirname, '../uploads');
  const initialUploadFiles = new Set(fs.readdirSync(uploadsDir));

  try {
    // -------------------------------------------------------------------------
    // TEST 1: User's Real Scanned Resume PDF ("WhatsApp Image 2026-12-12 at 6.06.50 PM.pdf")
    // -------------------------------------------------------------------------
    console.log('[Test 1] Real Scanned PDF Sample (WhatsApp Image 2026-12-12 at 6.06.50 PM.pdf)');
    assert(fs.existsSync(SAMPLE_SCANNED_PDF), 'Sample scanned PDF file exists');
    const realPdfBuffer = fs.readFileSync(SAMPLE_SCANNED_PDF);

    // Direct service check for OCR metadata
    const ocrResult = await extractTextFromResume(realPdfBuffer, {
      originalname: 'WhatsApp Image 2026-12-12 at 6.06.50 PM.pdf',
      mimetype: 'application/pdf'
    });
    assert(ocrResult.meta.usedOcr === true && ocrResult.meta.ocrPagesCount === 1, 'Activated automatic OCR fallback for scanned PDF');
    assert(ocrResult.text.length > 500, `OCR extracted substantial text (${ocrResult.text.length} chars)`);

    // Live HTTP POST /api/resume/upload
    const uploadRes1 = await uploadBufferToApi(token, realPdfBuffer, 'WhatsApp Image 2026-12-12 at 6.06.50 PM.pdf', 'application/pdf');
    assert(uploadRes1.status === 200, `POST /api/resume/upload returned HTTP 200`);
    assert(
      Object.keys(uploadRes1.data).length === 1 && Array.isArray(uploadRes1.data.skills),
      `Output matches clean {"skills": [...]} schema (got: ${JSON.stringify(uploadRes1.data)})`
    );
    const extractedSkills1 = uploadRes1.data.skills;
    assert(extractedSkills1.every(s => typeof s === 'string'), 'Every skill entry is a clean string');
    assert(extractedSkills1.includes('Python'), 'Extracted explicit skill "Python"');
    assert(extractedSkills1.includes('Full Stack Development'), 'Extracted explicit skill "Full Stack Development"');

    // Verify ZERO PII, education, hobbies, strengths, declarations, or fabricated skills leaked
    const joined1 = extractedSkills1.join(' | ').toLowerCase();
    const forbiddenLeak = /(anitha|nellore|630424|gmail|mca|bca|narayana|chaitanya|23-12-2004|female|telugu|music|cooking|hardworking|honest|blood\s*bank|findit|declare|react|docker|aws|sql)/i.test(joined1);
    assert(!forbiddenLeak, `No PII, education, hobbies, strengths, or fabricated skills present (${JSON.stringify(extractedSkills1)})`);

    // Verify confirmed skills flow cleanly into existing /api/exam/generate workflow
    const genRes = await fetch(`${BASE}/api/exam/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ skills: extractedSkills1, customQuestionsPerSkill: 2 })
    });
    const genData = await genRes.json();
    assert(
      genRes.status === 200 && Array.isArray(genData.questions) && genData.questions.length === extractedSkills1.length * 2,
      `Confirmed skills generated assessment questions via /api/exam/generate (${genData.questions?.length} questions)`
    );
    // Clean up staged test exam session
    if (genData.examReferenceId) {
      await db.query('DELETE FROM public.active_exam_sessions WHERE id = $1', [genData.examReferenceId]);
    }

    // -------------------------------------------------------------------------
    // TEST 2: Normal Text-Selectable PDF (Must skip OCR & reject ordinary English words)
    // -------------------------------------------------------------------------
    console.log('\n[Test 2] Normal Text-Selectable PDF (No OCR + Ordinary Word Guard)');
    const textPdf = buildCustomPdfBuffer([{
      type: 'text',
      lines: [
        'Curriculum Vitae (CV)',
        'Name: John Doe | Email: john.doe@example.com | Phone: +1-555-010-2000',
        'Education: B.Tech Computer Science, Spring 2024, CGPA 8.9',
        'Summary: Eager to go above and beyond and excel with the rest of the team.',
        'Technical Skills: React, Node.js, PostgreSQL, Docker, TypeScript',
        'Hobbies: Chess, Running',
        'Declaration: I hereby declare all details are accurate.'
      ]
    }]);

    const textMetaCheck = await extractTextFromResume(textPdf, { originalname: 'normal_cv.pdf', mimetype: 'application/pdf' });
    assert(textMetaCheck.meta.usedOcr === false && textMetaCheck.meta.nativePagesCount === 1, 'Text-selectable PDF parsed natively without invoking OCR');

    const uploadRes2 = await uploadBufferToApi(token, textPdf, 'normal_cv.pdf', 'application/pdf');
    assert(uploadRes2.status === 200, 'Normal PDF upload returned HTTP 200');
    const skills2 = uploadRes2.data.skills;
    assert(
      ['React', 'Node.js', 'PostgreSQL', 'Docker', 'TypeScript'].every(s => skills2.includes(s)),
      `Extracted all explicit technical skills (${JSON.stringify(skills2)})`
    );
    assert(
      !skills2.includes('Go') && !skills2.includes('Excel') && !skills2.includes('REST API') && !skills2.includes('Computer Vision') && !skills2.includes('Spring') && !skills2.includes('C'),
      'Ordinary words ("go", "excel", "rest", "CV", "Spring 2024") NOT falsely extracted as technical skills'
    );

    // -------------------------------------------------------------------------
    // TEST 3: Multi-Page Scanned PDF (Exact Page Order)
    // -------------------------------------------------------------------------
    console.log('\n[Test 3] Multi-Page Scanned PDF (2 Scanned Image Pages)');
    const page1Jpeg = renderLinesToJpeg([
      'CANDIDATE RESUME',
      'Email: candidate.multi@example.com',
      'PERSONAL PROFILE',
      'Hobbies: Painting, Swimming',
      'EXPERIENCE',
      'Built web dashboards using Angular and Tailwind CSS'
    ]);
    const page2Jpeg = renderLinesToJpeg([
      'TECHNICAL SKILLS',
      'Databases: MongoDB, Redis',
      'Cloud: Kubernetes, AWS',
      'DECLARATION',
      'I declare all information is true.'
    ]);
    const multiScannedPdf = buildCustomPdfBuffer([
      { type: 'image', jpegBuffer: page1Jpeg, width: 1200, height: 1600 },
      { type: 'image', jpegBuffer: page2Jpeg, width: 1200, height: 1600 }
    ]);

    const multiCheck = await extractTextFromResume(multiScannedPdf, { originalname: 'multi_scanned.pdf', mimetype: 'application/pdf' });
    assert(multiCheck.meta.numPages === 2 && multiCheck.meta.ocrPagesCount === 2, 'Both scanned pages processed via OCR');
    assert(multiCheck.text.indexOf('Angular') < multiCheck.text.indexOf('MongoDB'), 'Extracted page text preserves exact Page 1 -> Page 2 order');

    const uploadRes3 = await uploadBufferToApi(token, multiScannedPdf, 'multi_scanned.pdf', 'application/pdf');
    assert(uploadRes3.status === 200, 'Multi-page scanned PDF upload returned HTTP 200');
    const skills3 = uploadRes3.data.skills;
    assert(
      ['Angular', 'Tailwind CSS', 'MongoDB', 'Redis', 'Kubernetes', 'AWS'].every(s => skills3.includes(s)),
      `Extracted skills from both scanned pages (${JSON.stringify(skills3)})`
    );

    // -------------------------------------------------------------------------
    // TEST 4: Mixed PDF (Page 1 Selectable Text, Page 2 Scanned Image)
    // -------------------------------------------------------------------------
    console.log('\n[Test 4] Mixed PDF (Page 1 Selectable + Page 2 Scanned Image)');
    const mixedPage2Jpeg = renderLinesToJpeg([
      'TECHNICAL SKILLS',
      'Backend Stack: Django, PostgreSQL, Docker'
    ]);
    const mixedPdf = buildCustomPdfBuffer([
      {
        type: 'text',
        lines: [
          'Professional Experience & Core Skills',
          'Frontend technologies used across projects: HTML5, CSS3, JavaScript (ES6)'
        ]
      },
      { type: 'image', jpegBuffer: mixedPage2Jpeg, width: 1200, height: 1600 }
    ]);

    const mixedCheck = await extractTextFromResume(mixedPdf, { originalname: 'mixed.pdf', mimetype: 'application/pdf' });
    assert(
      mixedCheck.meta.nativePagesCount === 1 && mixedCheck.meta.ocrPagesCount === 1,
      `Mixed PDF used native text for Page 1 and OCR for Page 2 (native=${mixedCheck.meta.nativePagesCount}, ocr=${mixedCheck.meta.ocrPagesCount})`
    );

    const uploadRes4 = await uploadBufferToApi(token, mixedPdf, 'mixed.pdf', 'application/pdf');
    assert(uploadRes4.status === 200, 'Mixed PDF upload returned HTTP 200');
    const skills4 = uploadRes4.data.skills;
    assert(
      ['HTML', 'CSS', 'JavaScript', 'Django', 'PostgreSQL', 'Docker'].every(s => skills4.includes(s)),
      `Combined normalized skills across text + OCR pages (${JSON.stringify(skills4)})`
    );

    // -------------------------------------------------------------------------
    // TEST 5: DOCX Resume Backward Compatibility
    // -------------------------------------------------------------------------
    console.log('\n[Test 5] DOCX Resume Upload & Skills-Only Extraction');
    const docxBuffer = buildDocxBuffer([
      'Jane Smith | jane@example.com',
      'Education: B.Sc Computer Science 91%',
      'Skills: Java, Spring Boot, MySQL, Git',
      'Strengths: Quick learner, Punctual'
    ]);
    const uploadRes5 = await uploadBufferToApi(
      token,
      docxBuffer,
      'resume.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    assert(uploadRes5.status === 200, `DOCX upload returned HTTP 200 (got ${uploadRes5.status}: ${JSON.stringify(uploadRes5.data)})`);
    const skills5 = uploadRes5.data.skills || [];
    assert(
      ['Java', 'Spring Boot', 'MySQL', 'Git'].every(s => skills5.includes(s)) && !skills5.some(s => /jane|strength|learner|91%/i.test(s)),
      `DOCX extracted clean skills only (${JSON.stringify(skills5)})`
    );

    // -------------------------------------------------------------------------
    // TEST 6: Security, Invalid File Rejection & Temp Cleanup
    // -------------------------------------------------------------------------
    console.log('\n[Test 6] Security, Validation & Temp Upload Cleanup');
    const unauthRes = await fetch(`${BASE}/api/resume/upload`, { method: 'POST' });
    assert(unauthRes.status === 401, 'Unauthenticated upload rejected with HTTP 401');

    const corruptRes = await uploadBufferToApi(token, Buffer.from('NOT_A_REAL_PDF_FILE'), 'fake.pdf', 'application/pdf');
    assert(corruptRes.status === 400, `Corrupted PDF rejected safely with HTTP 400 (got ${corruptRes.status})`);

    // Ensure no temporary resume files leaked in backend/uploads/
    const afterUploadFiles = fs.readdirSync(uploadsDir);
    const leakedFiles = afterUploadFiles.filter(f => !initialUploadFiles.has(f));
    assert(leakedFiles.length === 0, `Zero temporary uploaded files retained on disk (leaked: ${leakedFiles.length})`);

    console.log(`\n=== RESUME OCR & SKILLS TESTS COMPLETED: ${passed} PASSED, ${failed} FAILED ===`);
    if (failed > 0) process.exit(1);
    process.exit(0);
  } catch (err) {
    console.error('Unhandled test error:', err);
    process.exit(1);
  }
}

runTests();
