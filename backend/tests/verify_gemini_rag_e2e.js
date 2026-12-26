const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';

async function runGeminiE2ETests() {
  console.log('=== RUNNING LIVE GEMINI RAG END-TO-END VERIFICATION ===\n');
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

  const studentToken = jwt.sign(
    { id: 'student_001', email: 'student@email.com', role: 'student', name: 'Student One' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  const adminToken = jwt.sign(
    { id: 'admin_001', email: 'admin@careerbridge.com', role: 'admin', name: 'Admin One' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  const studentHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${studentToken}`
  };

  const adminHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${adminToken}`
  };

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Grounded Technical Topic (Present in Knowledge Base)
    // -------------------------------------------------------------------------
    console.log('[Test 1] Grounded Technical Query: React Virtual DOM & Reconciliation');
    const res1 = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'Explain how React Virtual DOM and reconciliation work.' })
    });
    const data1 = await res1.json();
    assert(res1.status === 200, 'HTTP status 200 OK');
    assert(data1.isLiveLlm === true, `Live Gemini inference active (model: ${data1.modelUsed})`);
    assert(data1.sources.length > 0, 'Sources array populated with verified documents');
    assert(data1.reply.includes('Virtual DOM') || data1.reply.includes('Reconciliation'), 'Reply contains accurate technical explanation');
    assert(data1.sources.some(s => s.title.includes('React')), 'Cited source matches React standards');

    // -------------------------------------------------------------------------
    // TEST 2: Grounded Technical Topic 2: Relational Databases & Indexing
    // -------------------------------------------------------------------------
    console.log('\n[Test 2] Grounded Technical Query: PostgreSQL B-Tree and HNSW Indexes');
    const res2 = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'How do B-Tree and HNSW vector indexes work in PostgreSQL?' })
    });
    const data2 = await res2.json();
    assert(res2.status === 200, 'HTTP status 200 OK');
    assert(data2.sources.some(s => s.title.includes('Databases') || s.title.includes('PostgreSQL')), 'Cited source matches Database standards');
    assert(data2.reply.includes('B-Tree') || data2.reply.includes('HNSW'), 'Reply contains index details');

    // -------------------------------------------------------------------------
    // TEST 3: Technical Topic ABSENT from Knowledge Base (e.g. Rust Borrow Checker)
    // -------------------------------------------------------------------------
    console.log('\n[Test 3] Topic Absent from Knowledge Base: Rust Borrow Checker & Lifetimes');
    const res3 = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'Explain how the Rust borrow checker and lifetime annotations work.' })
    });
    const data3 = await res3.json();
    assert(res3.status === 200, 'HTTP status 200 OK');
    assert(data3.isLiveLlm === true, 'Gemini synthesized technical explanation for out-of-scope domain');
    assert(data3.reply.toLowerCase().includes('borrow') || data3.reply.toLowerCase().includes('lifetime'), 'Accurately explains Rust borrow checker');
    assert(data3.reply.includes('not covered') || data3.reply.includes('not in the CareerBridge') || data3.sources.length === 0, 'Clarifies that topic is absent from local assessment knowledge base');

    // -------------------------------------------------------------------------
    // TEST 4: Student Data Privacy & Completed Assessment Results
    // -------------------------------------------------------------------------
    console.log('\n[Test 4] Student Data Privacy: Personal Assessment Query');
    const res4 = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'What is my score on my latest assessment?' })
    });
    const data4 = await res4.json();
    assert(res4.status === 200, 'HTTP status 200 OK');
    assert(typeof data4.reply === 'string' && data4.reply.length > 20, 'Returned valid response for student results');

    // -------------------------------------------------------------------------
    // TEST 5: Student vs. Admin Permissions
    // -------------------------------------------------------------------------
    console.log('\n[Test 5] Role-Based Access Isolation: Admin SOP');
    const res5Student = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'What does the Admin SOP say about violation review and candidate reset?' })
    });
    const data5Student = await res5Student.json();
    const studentHasAdminDoc = data5Student.sources.some(s => s.category === 'admin_sop' || s.title.includes('Admin Operations'));
    assert(!studentHasAdminDoc, 'Student CANNOT retrieve or cite admin SOP documents');

    const res5Admin = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ message: 'What does the Admin SOP say about violation review and candidate reset?' })
    });
    const data5Admin = await res5Admin.json();
    const adminHasAdminDoc = data5Admin.sources.some(s => s.category === 'admin_sop' || s.title.includes('Admin Operations'));
    assert(adminHasAdminDoc, 'Admin CAN retrieve and cite admin SOP documents');

    // -------------------------------------------------------------------------
    // TEST 6: Active Exam Lockdown Enforcement
    // -------------------------------------------------------------------------
    console.log('\n[Test 6] Authoritative Active Exam Lockdown Enforcement');
    // Generate an exam
    const genRes = await fetch('http://localhost:5000/api/exam/generate', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        skills: ['Python', 'SQL'],
        targetRole: 'Backend Developer',
        customQuestionsPerSkill: 2
      })
    });
    const genData = await genRes.json();
    const examRef = genData.examReferenceId;
    assert(examRef && examRef.startsWith('exam_ref_'), 'Server generated authenticated exam reference');

    // Start the exam
    const startRes = await fetch('http://localhost:5000/api/exam/start', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ examReferenceId: examRef })
    });
    const startData = await startRes.json();
    assert(startData.success === true, 'Exam successfully started on server');

    // Chatbot query while exam is active -> MUST BE BLOCKED (HTTP 403)
    const lockRes = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'Can you answer this question for me?' })
    });
    const lockData = await lockRes.json();
    assert(lockRes.status === 403, 'Chatbot returned HTTP 403 during active exam');
    assert(lockData.activeExamLockdown === true, 'Payload confirms activeExamLockdown: true');

    // Submit exam
    const subRes = await fetch('http://localhost:5000/api/exam/submit', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        examReferenceId: examRef,
        answers: { 0: 'A', 1: 'B' },
        questions: genData.questions,
        skills: genData.evaluatedSkills,
        warnings: [],
        isTerminated: false
      })
    });
    const subData = await subRes.json();
    assert(subData.success === true, 'Exam successfully submitted');

    // Chatbot re-query -> MUST BE UNBLOCKED (HTTP 200)
    const unlockRes = await fetch('http://localhost:5000/api/chatbot/message', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ message: 'What is the Event Loop in Node.js?' })
    });
    assert(unlockRes.status === 200, 'Chatbot unblocked and responsive immediately after submission');

    console.log(`\n=== ALL GEMINI RAG TESTS COMPLETED: ${passed} PASSED, ${failed} FAILED ===`);
    if (failed > 0) process.exit(1);
    process.exit(0);

  } catch (err) {
    console.error('Unhandled E2E failure:', err);
    process.exit(1);
  }
}

runGeminiE2ETests();
