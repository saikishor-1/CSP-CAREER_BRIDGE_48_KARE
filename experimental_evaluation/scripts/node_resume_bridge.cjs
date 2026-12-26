/**
 * Read-only Node.js bridge invoking unmodified CareerBridge resumeExtractionService.js.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
require('dotenv').config({ path: path.join(ROOT, 'backend', '.env') });

const {
  extractTextFromResume,
  extractRelevantSkillsOnly
} = require(path.join(ROOT, 'backend', 'services', 'resumeExtractionService'));

async function main() {
  const annotationsPath = process.argv[2];
  const filesDir = process.argv[3];
  const gt = JSON.parse(fs.readFileSync(annotationsPath, 'utf8'));
  const samples = Array.isArray(gt.samples) ? gt.samples : [];

  if (samples.length === 0) {
    console.log(JSON.stringify({ serviceLoaded: true, results: [] }));
    process.exit(0);
  }

  const results = [];
  for (const s of samples) {
    const filePath = path.join(filesDir, s.file_name);
    const buffer = fs.readFileSync(filePath);
    const extraction = await extractTextFromResume(buffer, {
      originalname: s.file_name,
      mimetype: s.mimetype || ''
    });
    const text = extraction?.text || '';
    const skills = text.trim().length >= 20 ? await extractRelevantSkillsOnly(text) : [];

    results.push({
      sample_id: s.sample_id || s.file_name,
      file_name: s.file_name,
      doc_type: s.doc_type || 'unknown',
      extracted_text: text,
      extracted_skills: skills,
      extraction_meta: extraction?.meta || {}
    });
  }

  console.log(JSON.stringify({ serviceLoaded: true, results }));
  process.exit(0);
}

main().catch(err => {
  console.error('Resume bridge error:', err);
  process.exit(1);
});
