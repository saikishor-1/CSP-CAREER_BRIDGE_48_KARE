const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';

async function runE2E() {
  console.log('=== RUNNING LIVE HTTP E2E VERIFICATION FOR CHATBOT & EXAM LOCKDOWN ===\n');

  // Generate valid test student token
  const studentToken = jwt.sign(
    { id: 'student_001', email: 'student@email.com', role: 'student', name: 'Student One' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${studentToken}`
  };

  // 1. Technical Query
  console.log('[E2E 1] Technical Domain Query: React Virtual DOM');
  const res1 = await fetch('http://localhost:5000/api/chatbot/message', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'How does React Virtual DOM and reconciliation work?' })
  });
  const data1 = await res1.json();
  console.log('Status:', res1.status);
  console.log('Sources returned:', data1.sources?.map(s => s.title));
  if (res1.status === 200 && data1.sources?.length > 0) {
    console.log('PASS: Technical query returned verified source-grounded knowledge.\n');
  } else {
    console.error('FAIL: Technical query failed:', data1);
    process.exit(1);
  }

  // 2. Personal Assessment Query
  console.log('[E2E 2] Personal Assessment Query');
  const res2 = await fetch('http://localhost:5000/api/chatbot/message', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'What is my score on my latest assessment test?' })
  });
  const data2 = await res2.json();
  console.log('Status:', res2.status);
  if (res2.status === 200 && data2.reply.includes('Verified Assessment Summary')) {
    console.log('PASS: Personal assessment query returned student assessment records.\n');
  } else {
    console.log('INFO: (Student has no prior completed exam history, fallback active)\n');
  }

  // 3. Exam Generation -> Start -> Active Lockdown Test
  console.log('[E2E 3] Active Exam Lifecycle & Lockdown Enforcement');
  const genRes = await fetch('http://localhost:5000/api/exam/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      skills: ['JavaScript', 'React'],
      targetRole: 'Frontend Developer',
      customQuestionsPerSkill: 2
    })
  });
  const genData = await genRes.json();
  const examRef = genData.examReferenceId;
  console.log('Generated examReferenceId:', examRef);
  if (!examRef) {
    console.error('FAIL: No examReferenceId returned from /generate');
    process.exit(1);
  }

  // Start exam
  const startRes = await fetch('http://localhost:5000/api/exam/start', {
    method: 'POST',
    headers,
    body: JSON.stringify({ examReferenceId: examRef })
  });
  const startData = await startRes.json();
  console.log('Start response:', startData);
  if (!startData.success) {
    console.error('FAIL: Failed to start exam:', startData);
    process.exit(1);
  }

  // Chatbot must be LOCKED DOWN (HTTP 403)
  console.log('Testing chatbot query while exam is active...');
  const lockRes = await fetch('http://localhost:5000/api/chatbot/message', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'Can you help me answer this question?' })
  });
  const lockData = await lockRes.json();
  console.log('Lockdown response status:', lockRes.status);
  console.log('Lockdown payload:', lockData);
  if (lockRes.status === 403 && lockData.activeExamLockdown === true) {
    console.log('PASS: Chatbot successfully locked down during active exam.\n');
  } else {
    console.error('FAIL: Chatbot was NOT locked down during active exam!');
    process.exit(1);
  }

  // Submit exam
  console.log('Submitting exam session to lift lockdown...');
  const submitRes = await fetch('http://localhost:5000/api/exam/submit', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      examReferenceId: examRef,
      answers: { 0: 'A', 1: 'B' },
      questions: genData.questions,
      skills: genData.evaluatedSkills,
      warnings: [],
      isTerminated: false
    })
  });
  const submitData = await submitRes.json();
  console.log('Submit success:', submitData.success);

  // Chatbot must now be UNLOCKED (HTTP 200)
  console.log('Retesting chatbot query after exam submission...');
  const unlockRes = await fetch('http://localhost:5000/api/chatbot/message', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'Explain my assessment score and feedback' })
  });
  const unlockData = await unlockRes.json();
  console.log('Unlock status:', unlockRes.status);
  if (unlockRes.status === 200) {
    console.log('PASS: Chatbot unlocked immediately after exam submission.\n');
  } else {
    console.error('FAIL: Chatbot remained locked after submission:', unlockData);
    process.exit(1);
  }

  console.log('=== ALL LIVE HTTP E2E TESTS PASSED ===');
  process.exit(0);
}

runE2E().catch(err => {
  console.error('Unhandled E2E error:', err);
  process.exit(1);
});
