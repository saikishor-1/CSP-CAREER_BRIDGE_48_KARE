const db = require('../db');
const { retrieveContext, ingestDocument, softDeleteDocument } = require('../services/ragService');
const { createStagedExam, startExam, submitExamSession, isExamActive } = require('../services/examLifecycleService');
const { embedText, formatVector } = require('../services/embeddingService');

async function runTests() {
  console.log('=== STARTING SECURITY, RAG & EXAM LIFECYCLE TEST SUITE ===\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  PASS: ${message}`);
      passed++;
    } else {
      console.error(`  FAIL: ${message}`);
      failed++;
    }
  }

  try {
    // ---------------------------------------------------------
    // TEST 1: Embedding Dimension and Serialization
    // ---------------------------------------------------------
    console.log('[Test 1] Embedding Generation & Dimension Integrity');
    const emb = await embedText('PostgreSQL database query optimization and B-Tree indexes');
    assert(Array.isArray(emb) && emb.length === 384, 'Embedding returns exactly 384 dimensions');
    const vStr = formatVector(emb);
    assert(vStr.startsWith('[') && vStr.endsWith(']'), 'Vector serialization conforms to PostgreSQL pgvector syntax');

    // ---------------------------------------------------------
    // TEST 2: Student vs. Admin Permission Isolation
    // ---------------------------------------------------------
    console.log('\n[Test 2] Role-Based Document Access Isolation');
    const studentQueryResults = await retrieveContext('CareerBridge Admin Operations & Security SOP candidate reset', 'student', 5);
    const hasAdminDoc = studentQueryResults.some(r => r.category === 'admin_sop' || r.documentId === 'doc_admin_internal_sop');
    assert(!hasAdminDoc, 'Student role CANNOT retrieve admin-only SOP documents');

    const adminQueryResults = await retrieveContext('CareerBridge Admin Operations & Security SOP candidate reset', 'admin', 5);
    const adminFound = adminQueryResults.some(r => r.category === 'admin_sop' || r.documentId === 'doc_admin_internal_sop');
    assert(adminFound, 'Admin role CAN retrieve admin-only SOP documents');

    // ---------------------------------------------------------
    // TEST 3: Unapproved Document Quarantine
    // ---------------------------------------------------------
    console.log('\n[Test 3] Unapproved Document Quarantine');
    await ingestDocument({
      id: 'doc_unapproved_test',
      title: 'Draft Unapproved Curriculum',
      category: 'curriculum',
      accessRole: 'student',
      isApproved: false, // NOT approved
      content: 'Secret unapproved questions and solutions for software engineering tests.'
    });

    const unapprovedRetrieval = await retrieveContext('Secret unapproved questions and solutions', 'student', 5);
    const unapprovedFound = unapprovedRetrieval.some(r => r.documentId === 'doc_unapproved_test');
    assert(!unapprovedFound, 'Unapproved documents are quarantined and never retrieved');

    // ---------------------------------------------------------
    // TEST 4: Immediate Deletion Enforcement
    // ---------------------------------------------------------
    console.log('\n[Test 4] Immediate Unretrievability on Document Deletion');
    await ingestDocument({
      id: 'doc_temp_to_delete',
      title: 'Temporary Swift Programming Guide',
      category: 'languages',
      accessRole: 'student',
      isApproved: true,
      content: 'Swift language syntax and protocols in iOS mobile app development.'
    });

    const beforeDelete = await retrieveContext('Swift language syntax and protocols', 'student', 5);
    assert(beforeDelete.some(r => r.documentId === 'doc_temp_to_delete'), 'Document retrievable prior to deletion');

    await softDeleteDocument('doc_temp_to_delete');
    const afterDelete = await retrieveContext('Swift language syntax and protocols', 'student', 5);
    assert(!afterDelete.some(r => r.documentId === 'doc_temp_to_delete'), 'Soft-deleted document is instantly unretrievable');

    // ---------------------------------------------------------
    // TEST 5: Exam Staging & Start Concurrency
    // ---------------------------------------------------------
    console.log('\n[Test 5] Exam Lifecycle & Concurrency Guards');
    const testUserId = 'test_student_' + Date.now();
    const testUserEmail = `test_${Date.now()}@careerbridge.com`;
    const testQuestions = [
      { id: 'q1', question: 'What is a React Hook?' },
      { id: 'q2', question: 'Explain Event Loop in Node.js' },
      { id: 'q3', question: 'What is ACID in SQL?' }
    ];

    const examRef = await createStagedExam(testUserId, testUserEmail, testQuestions, ['React', 'Node.js', 'SQL']);
    assert(examRef && examRef.startsWith('exam_ref_'), 'Staged exam reference created with server-controlled UUID');

    // Start exam
    const startResult = await startExam(testUserId, testUserEmail, examRef);
    assert(startResult.success && startResult.durationSeconds > 0, 'Exam successfully started with authoritative duration');

    // Verify duration calculation: 3 questions * 60s + 120s buffer = 300s (5 minutes), capped at 30 min
    assert(startResult.durationSeconds === 300, `Duration correctly calculated: expected 300s, received ${startResult.durationSeconds}s`);

    // Concurrent start attempt must be rejected or idempotent
    const concurrentAttempt = await isExamActive(testUserId, testUserEmail);
    assert(concurrentAttempt.active === true, 'isExamActive correctly reports exam in progress');

    // Attempting to stage a second concurrent exam while one is active must throw 409
    let rejectedAsDuplicate = false;
    try {
      await createStagedExam(testUserId, testUserEmail, testQuestions, ['React']);
    } catch (dupErr) {
      if (dupErr.statusCode === 409) rejectedAsDuplicate = true;
    }
    assert(rejectedAsDuplicate, 'Prevented concurrent duplicate exam staging (HTTP 409)');

    // ---------------------------------------------------------
    // TEST 6: Active Exam Lockdown Enforcement
    // ---------------------------------------------------------
    console.log('\n[Test 6] Chatbot Active Exam Lockdown');
    const activeCheck = await isExamActive(testUserId, testUserEmail);
    assert(activeCheck.active === true, 'Lockdown guard recognizes active session in database');

    // Submit exam
    await submitExamSession(testUserId, testUserEmail, examRef, false);
    const postSubmitCheck = await isExamActive(testUserId, testUserEmail);
    assert(postSubmitCheck.active === false, 'Session cleanly cleared from active lockdown upon submission');

    // ---------------------------------------------------------
    // TEST 7: Technical Domain Knowledge Retrieval Across Domains
    // ---------------------------------------------------------
    console.log('\n[Test 7] Multi-Domain Technical Retrieval');
    const domainsToTest = [
      { domain: 'React Virtual DOM', query: 'Virtual DOM reconciliation diffing algorithm', expectedKeyword: 'Virtual DOM' },
      { domain: 'Node.js Libuv', query: 'Libuv thread pool event loop phases', expectedKeyword: 'Libuv' },
      { domain: 'PostgreSQL Indexes', query: 'B-Tree HNSW vector index optimization', expectedKeyword: 'Index' },
      { domain: 'Kubernetes Pods', query: 'Container orchestration deployments and pods', expectedKeyword: 'Kubernetes' }
    ];

    for (const d of domainsToTest) {
      const hits = await retrieveContext(d.query, 'student', 2);
      const matched = hits.some(h => h.content.includes(d.expectedKeyword) || h.title.includes(d.expectedKeyword));
      assert(matched, `Successfully retrieved accurate domain knowledge for: ${d.domain}`);
    }

    console.log(`\n=== TEST SUITE COMPLETED: ${passed} PASSED, ${failed} FAILED ===`);
    if (failed > 0) process.exit(1);
    process.exit(0);

  } catch (err) {
    console.error('Unhandled test failure:', err);
    process.exit(1);
  }
}

runTests();
