/**
 * Safe, idempotent migration script from JSON files to Neon PostgreSQL.
 * Does NOT delete or alter existing JSON files.
 */
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../backend/.env') });

const connectionString = process.env.DATABASE_URL || 'postgresql://neondb_owner:npg_5WhxvaLoJcN4@ep-weathered-boat-ao1dtgb3-pooler.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false }
});

async function migrate() {
  const client = await pool.connect();
  console.log('🚀 Connected to Neon PostgreSQL for migration...');

  try {
    await client.query('BEGIN');

    // 1. Create tables
    console.log('📦 Creating database tables...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.users (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255),
        role VARCHAR(50) DEFAULT 'student',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.skills (
        id VARCHAR(100) PRIMARY KEY,
        canonical_name VARCHAR(255) UNIQUE NOT NULL,
        aliases JSONB NOT NULL,
        domain VARCHAR(255),
        sub_domain VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.questions (
        id VARCHAR(255) PRIMARY KEY,
        skill_name VARCHAR(255) NOT NULL,
        domain VARCHAR(255),
        sub_domain VARCHAR(255),
        difficulty VARCHAR(50) DEFAULT 'medium',
        question_type VARCHAR(50) DEFAULT 'multiple_choice',
        question TEXT NOT NULL,
        options JSONB NOT NULL,
        correct_answer VARCHAR(10) NOT NULL,
        source VARCHAR(100) DEFAULT 'QUESTION_BANK',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.exam_history (
        id VARCHAR(100) PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL,
        date TIMESTAMPTZ NOT NULL,
        skills JSONB NOT NULL,
        question_ids JSONB DEFAULT '[]'::jsonb,
        question_keys JSONB DEFAULT '[]'::jsonb,
        total_questions INT NOT NULL,
        attempted INT NOT NULL,
        correct INT NOT NULL,
        incorrect INT NOT NULL,
        unanswered INT NOT NULL,
        percentage INT NOT NULL,
        is_terminated BOOLEAN DEFAULT FALSE,
        termination_reason TEXT,
        warnings JSONB DEFAULT '[]'::jsonb,
        skill_breakdown JSONB DEFAULT '{}'::jsonb,
        graded_questions JSONB DEFAULT '[]'::jsonb,
        grading_debug_log JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public.violations (
        id SERIAL PRIMARY KEY,
        exam_id VARCHAR(100) REFERENCES public.exam_history(id) ON DELETE CASCADE,
        user_id VARCHAR(255),
        type VARCHAR(100) NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL,
        confidence FLOAT,
        warning_number INT,
        label VARCHAR(255)
      );

      CREATE INDEX IF NOT EXISTS idx_exam_history_user_id ON public.exam_history(user_id);
      CREATE INDEX IF NOT EXISTS idx_exam_history_date ON public.exam_history(date DESC);
      CREATE INDEX IF NOT EXISTS idx_questions_skill_name ON public.questions(skill_name);
      CREATE INDEX IF NOT EXISTS idx_violations_exam_id ON public.violations(exam_id);
      CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
    `);

    // 2. Seed Admin & Demo Users
    console.log('👤 Seeding default users...');
    await client.query(`
      INSERT INTO public.users (id, name, email, password, role)
      VALUES 
        ('admin_001', 'Admin', 'admin@careerbridge.com', 'Admin@123', 'admin'),
        ('student_001', 'Demo Student', 'student@email.com', 'Student@123', 'student')
      ON CONFLICT (email) DO UPDATE SET 
        name = EXCLUDED.name,
        role = EXCLUDED.role;
    `);

    // 3. Migrate skills.json
    const skillsPath = path.join(__dirname, 'data/skills.json');
    let skillCount = 0;
    if (fs.existsSync(skillsPath)) {
      console.log('📚 Migrating skills.json...');
      const skillsData = JSON.parse(fs.readFileSync(skillsPath, 'utf8'));
      for (const [canonicalName, aliases] of Object.entries(skillsData)) {
        const id = canonicalName.toLowerCase().replace(/[^a-z0-9]/g, '_');
        await client.query(`
          INSERT INTO public.skills (id, canonical_name, aliases)
          VALUES ($1, $2, $3)
          ON CONFLICT (id) DO UPDATE SET
            canonical_name = EXCLUDED.canonical_name,
            aliases = EXCLUDED.aliases;
        `, [id, canonicalName, JSON.stringify(aliases)]);
        skillCount++;
      }
    }

    // 4. Migrate questionBank.json
    const qbPath = path.join(__dirname, 'data/questionBank.json');
    let questionCount = 0;
    if (fs.existsSync(qbPath)) {
      console.log('❓ Migrating questionBank.json...');
      const qbData = JSON.parse(fs.readFileSync(qbPath, 'utf8'));
      for (const [skillName, qList] of Object.entries(qbData)) {
        if (!Array.isArray(qList)) continue;
        for (const q of qList) {
          const qId = q.id || `qb_${skillName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
          const cleanTxt = q.question || q.q || '';
          const opts = q.options || q.opts || {};
          const correct = q.correct || q.correctAnswer || q.ans || 'A';
          const diff = q.difficulty || q.diff || 'medium';

          await client.query(`
            INSERT INTO public.questions (id, skill_name, question, options, correct_answer, difficulty, source)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (id) DO UPDATE SET
              question = EXCLUDED.question,
              options = EXCLUDED.options,
              correct_answer = EXCLUDED.correct_answer;
          `, [qId, skillName, cleanTxt, JSON.stringify(opts), correct, diff, 'QUESTION_BANK']);
          questionCount++;
        }
      }
    }

    // 5. Migrate examHistory.json
    const historyPath = path.join(__dirname, 'data/examHistory.json');
    let examCount = 0;
    let violationCount = 0;
    if (fs.existsSync(historyPath)) {
      console.log('📝 Migrating examHistory.json...');
      const historyData = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
      for (const e of historyData) {
        if (!e.id) continue;
        const examDate = e.date ? new Date(e.date) : new Date();

        await client.query(`
          INSERT INTO public.exam_history (
            id, user_id, date, skills, question_ids, question_keys,
            total_questions, attempted, correct, incorrect, unanswered,
            percentage, is_terminated, termination_reason, warnings,
            skill_breakdown, graded_questions, grading_debug_log
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
          ON CONFLICT (id) DO UPDATE SET
            percentage = EXCLUDED.percentage,
            correct = EXCLUDED.correct,
            incorrect = EXCLUDED.incorrect,
            is_terminated = EXCLUDED.is_terminated,
            warnings = EXCLUDED.warnings;
        `, [
          e.id,
          e.userId || 'anonymous@student.com',
          examDate,
          JSON.stringify(e.skills || []),
          JSON.stringify(e.questionIds || []),
          JSON.stringify(e.questionKeys || []),
          e.totalQuestions || 0,
          e.attempted || 0,
          e.correct || 0,
          e.incorrect || 0,
          e.unanswered || 0,
          e.percentage || 0,
          !!e.isTerminated,
          e.terminationReason || null,
          JSON.stringify(e.warnings || []),
          JSON.stringify(e.skillBreakdown || {}),
          JSON.stringify(e.gradedQuestions || []),
          JSON.stringify(e.gradingDebugLog || [])
        ]);
        examCount++;

        // Migrate individual violations
        if (Array.isArray(e.warnings) && e.warnings.length > 0) {
          for (let i = 0; i < e.warnings.length; i++) {
            const w = e.warnings[i];
            const wType = w.type || String(w);
            const wTime = w.timestamp ? new Date(w.timestamp) : examDate;
            const wConfidence = typeof w.confidence === 'number' ? w.confidence : null;
            const wLabel = w.label || wType;

            await client.query(`
              INSERT INTO public.violations (exam_id, user_id, type, timestamp, confidence, warning_number, label)
              VALUES ($1, $2, $3, $4, $5, $6, $7)
            `, [e.id, e.userId, wType, wTime, wConfidence, i + 1, wLabel]);
            violationCount++;
          }
        }
      }
    }

    await client.query('COMMIT');
    console.log('✅ Migration committed successfully!');

    // 6. Verification counts
    console.log('\n📊 VERIFICATION COUNTS FROM NEON POSTGRES:');
    const uCount = await client.query('SELECT COUNT(*) FROM public.users');
    const sCount = await client.query('SELECT COUNT(*) FROM public.skills');
    const qCount = await client.query('SELECT COUNT(*) FROM public.questions');
    const eCount = await client.query('SELECT COUNT(*) FROM public.exam_history');
    const vCount = await client.query('SELECT COUNT(*) FROM public.violations');

    console.log(`- Users in DB:        ${uCount.rows[0].count}`);
    console.log(`- Skills in DB:       ${sCount.rows[0].count}`);
    console.log(`- Questions in DB:    ${qCount.rows[0].count}`);
    console.log(`- Exam Sessions in DB:${eCount.rows[0].count}`);
    console.log(`- Violations in DB:   ${vCount.rows[0].count}`);

    return {
      users: parseInt(uCount.rows[0].count, 10),
      skills: parseInt(sCount.rows[0].count, 10),
      questions: parseInt(qCount.rows[0].count, 10),
      exams: parseInt(eCount.rows[0].count, 10),
      violations: parseInt(vCount.rows[0].count, 10)
    };
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed, transaction rolled back:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  migrate().then(() => {
    console.log('🎉 Neon PostgreSQL migration script completed successfully.');
    process.exit(0);
  }).catch((err) => {
    console.error('Fatal error during migration:', err);
    process.exit(1);
  });
}

module.exports = { migrate };
