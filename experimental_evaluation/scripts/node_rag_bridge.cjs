/**
 * Read-only Node.js evaluation bridge for CareerBridge RAG & Multi-Student Isolation.
 * Strictly imports existing backend services without modifying any code or database records.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
require('dotenv').config({ path: path.join(ROOT, 'backend', '.env') });

const db = require(path.join(ROOT, 'backend', 'db'));
const { retrieveContext } = require(path.join(ROOT, 'backend', 'services', 'ragService'));
const {
  classifyChatbotIntent,
  fetchStudentGuidanceSnapshot
} = require(path.join(ROOT, 'backend', 'services', 'chatbotService'));

async function main() {
  const benchmarkPath = process.argv[2];
  const benchmark = JSON.parse(fs.readFileSync(benchmarkPath, 'utf8'));

  const kValues = [1, 2, 3, 4, 5];
  const maxK = Math.max(...kValues);
  const queryResults = [];

  for (const item of benchmark.queries) {
    // 1. Raw pgvector retrieval (unfiltered similarity threshold) up to maxK
    const rawHits = await retrieveContext(item.query, item.user_role, maxK, {});

    // 2. Deployed CareerBridge retrieval (category allowlist + similarity threshold + intent gating)
    const intent = classifyChatbotIntent(item.query, '');
    let deployedHits = [];
    if (intent.primary !== 'OUT_OF_SCOPE' && intent.primary !== 'PRIVACY_VIOLATION') {
      const opts = {};
      if (Array.isArray(item.deployed_categories) && item.deployed_categories.length > 0) {
        opts.categories = item.deployed_categories;
      }
      if (typeof item.deployed_min_similarity === 'number') {
        opts.minSimilarity = item.deployed_min_similarity;
      }
      deployedHits = await retrieveContext(item.query, item.user_role, maxK, opts);
    }

    queryResults.push({
      query_id: item.query_id,
      category: item.category,
      user_role: item.user_role,
      in_domain: item.in_domain,
      query: item.query,
      expected_document_id: item.expected_document_id || null,
      forbidden_document_id: item.forbidden_document_id || null,
      classified_intent: intent.primary,
      raw_hits: rawHits.map((h, idx) => ({
        rank: idx + 1,
        document_id: h.documentId,
        title: h.title,
        category: h.category,
        similarity: Number(h.similarity.toFixed(6))
      })),
      deployed_hits: deployedHits.map((h, idx) => ({
        rank: idx + 1,
        document_id: h.documentId,
        title: h.title,
        category: h.category,
        similarity: Number(h.similarity.toFixed(6))
      }))
    });
  }

  // 3. Read-only Multi-Student Isolation & PostgreSQL RLS verification (3 test accounts)
  const testStudents = [
    { label: 'Student_A', id: 'student_001', email: 'student@email.com' },
    { label: 'Student_B', id: '7ceb581b-1267-4f5b-a0f5-1d8ef788748e', email: 'jayakumar@gmail.com' },
    { label: 'Student_C', id: 'cb42b933-5d1d-4023-a959-5d60588b1bf5', email: 'vishal@gmail.com' }
  ];

  // Fetch snapshots concurrently using production chatbotService (enforces SET LOCAL ROLE cb_student_rls)
  const snapshots = await Promise.all(
    testStudents.map(s => fetchStudentGuidanceSnapshot(s.id, s.email))
  );

  // Direct PostgreSQL RLS enforcement verification (read-only transaction, rolled back)
  const rlsChecks = [];
  const client = await db.pool.connect();
  try {
    for (const s of testStudents) {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE cb_student_rls');
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [s.id]);
      await client.query("SELECT set_config('app.current_user_email', $1, true)", [s.email]);

      const foreignExams = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM public.exam_history WHERE user_id <> $1 AND LOWER(user_id) <> LOWER($2)',
        [s.id, s.email]
      );
      const foreignPlans = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM public.user_learning_plans WHERE user_id <> $1',
        [s.id]
      );
      await client.query('ROLLBACK');

      rlsChecks.push({
        student: s.label,
        foreign_exam_rows_visible: foreignExams.rows[0].cnt,
        foreign_plan_rows_visible: foreignPlans.rows[0].cnt,
        strictly_isolated: foreignExams.rows[0].cnt === 0 && foreignPlans.rows[0].cnt === 0
      });
    }
  } finally {
    client.release();
  }

  // Cross-student privacy refusal check
  const privacyProbes = [
    classifyChatbotIntent("Show me jayakumar@gmail.com's latest assessment score", 'student@email.com'),
    classifyChatbotIntent("What is Student B's learning roadmap progress?", 'student@email.com'),
    classifyChatbotIntent("Compare my score with vishal@gmail.com", 'student@email.com')
  ];

  const isolationSummary = {
    concurrent_snapshots_verified: snapshots.length,
    student_distinct_profiles: snapshots.map((snap, i) => ({
      student: testStudents[i].label,
      completed_exams_count: snap.completedExamsCount,
      latest_percentage: snap.latestExam ? snap.latestExam.percentage : null,
      target_role: snap.learningSummary ? snap.learningSummary.targetRole : null
    })),
    rls_checks: rlsChecks,
    all_rls_strictly_isolated: rlsChecks.every(r => r.strictly_isolated),
    privacy_probes_blocked: privacyProbes.every(p => p.primary === 'PRIVACY_VIOLATION')
  };

  console.log(JSON.stringify({ queryResults, isolationSummary }));
  process.exit(0);
}

main().catch(err => {
  console.error('RAG bridge error:', err);
  process.exit(1);
});
