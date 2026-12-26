/**
 * Comprehensive End-to-End Verification Test for all Neon Services and Application Flows
 */
const http = require('http');

function post(url, data, token = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const bodyStr = JSON.stringify(data);
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr),
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname + urlObj.search,
      method: 'POST',
      headers,
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode, raw });
        }
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

function get(url, token = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname + urlObj.search,
      method: 'GET',
      headers,
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode, raw });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function runTests() {
  console.log('=====================================================');
  console.log('🧪 STARTING REAL END-TO-END NEON SERVICES VERIFICATION');
  console.log('=====================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(title, condition, extraInfo = '') {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`✅ [PASS] ${title} ${extraInfo ? '— ' + extraInfo : ''}`);
    } else {
      console.error(`❌ [FAIL] ${title} ${extraInfo ? '— ' + extraInfo : ''}`);
    }
  }

  // TEST 1: Neon All Services Status Endpoint
  console.log('--- 1. Testing Neon Six Services Status Endpoint ---');
  const statusRes = await get('http://localhost:5000/api/neon/status');
  assert('GET /api/neon/status HTTP 200', statusRes.status === 200);
  assert('Postgres Service Active', statusRes.data?.services?.postgres?.status === 'active', `Version: ${statusRes.data?.services?.postgres?.version?.split(' ')[1] || 'PG18'}`);
  assert('Neon Auth Tables Verified', statusRes.data?.services?.auth?.managedTables >= 8, `Tables: ${statusRes.data?.services?.auth?.managedTables}`);
  assert('Neon Functions Invocation Live', statusRes.data?.services?.functions?.status === 'active', `Response: "${statusRes.data?.services?.functions?.testResponse}"`);
  assert('Neon Object Storage Active', statusRes.data?.services?.objectStorage?.status === 'active', `Buckets: ${statusRes.data?.services?.objectStorage?.buckets?.join(', ')}`);
  assert('Neon AI Gateway Provisioned', statusRes.data?.services?.aiGateway?.status === 'provisioned');
  assert('Neon Realtime Active', statusRes.data?.services?.realtime?.status === 'active');

  // TEST 2: Candidate Register & Login with Neon Postgres
  console.log('\n--- 2. Testing Candidate Auth (Neon Postgres public.users) ---');
  const testEmail = `candidate_${Date.now()}@test.com`;
  const regRes = await post('http://localhost:5000/api/auth/register', {
    name: 'Neon Test Candidate',
    email: testEmail,
    role: 'student'
  });
  assert('Candidate Registration in Neon DB', regRes.status === 200 && !!regRes.data?.token, `User ID: ${regRes.data?.user?.id}`);

  const loginRes = await post('http://localhost:5000/api/auth/login', { email: testEmail });
  assert('Candidate Login from Neon DB', loginRes.status === 200 && !!loginRes.data?.token);
  const studentToken = loginRes.data.token;

  // TEST 3: Exam Generation
  console.log('\n--- 3. Testing Exam Question Generation ---');
  const examGenRes = await post('http://localhost:5000/api/exam/generate', {
    skills: [{ name: 'Python' }, { name: 'React' }],
    role: 'Full Stack Developer',
    customQuestionsPerSkill: 3
  }, studentToken);
  assert('Exam Questions Generated', examGenRes.status === 200 && examGenRes.data?.questions?.length >= 5, `Count: ${examGenRes.data?.questions?.length}`);

  // TEST 4: Exam Submission to Neon PostgreSQL
  console.log('\n--- 4. Testing Exam Submission to Neon PostgreSQL ---');
  const generatedQs = examGenRes.data?.questions || [];
  const testAnswers = { 0: 'A', 1: 'B', 2: 'C' };
  const mockWarnings = [
    { type: 'FACE_NOT_DETECTED', timestamp: new Date().toISOString(), confidence: 0.95, label: 'Face Missing' },
    { type: 'TAB_SWITCH', timestamp: new Date().toISOString(), confidence: 1.0, label: 'Tab Switched' }
  ];

  const submitRes = await post('http://localhost:5000/api/exam/submit', {
    questions: generatedQs,
    answers: testAnswers,
    skills: ['Python', 'React'],
    warnings: mockWarnings,
    isTerminated: false
  }, studentToken);
  assert('Exam Submitted to Neon DB', submitRes.status === 200 && submitRes.data?.success === true, `Exam ID: ${submitRes.data?.result?.id}`);
  const submittedExamId = submitRes.data?.result?.id;

  // TEST 5: Fetch Result History from Neon PostgreSQL
  console.log('\n--- 5. Testing Candidate Results History (from Neon Postgres) ---');
  const historyRes = await get('http://localhost:5000/api/result/history', studentToken);
  const foundExam = historyRes.data?.find(e => e.id === submittedExamId);
  assert('Result History Retrieved from Neon DB', historyRes.status === 200 && !!foundExam, `Found Exam ID: ${foundExam?.id}`);

  // TEST 6: Admin Login & Dashboard Endpoints
  console.log('\n--- 6. Testing Admin Portal on Neon PostgreSQL ---');
  const adminLoginRes = await post('http://localhost:5000/api/admin/login', {
    email: 'admin@careerbridge.com',
    password: 'Admin@123'
  });
  assert('Admin Authentication from Neon DB', adminLoginRes.status === 200 && !!adminLoginRes.data?.token);
  const adminToken = adminLoginRes.data?.token;

  const adminStatsRes = await get('http://localhost:5000/api/admin/stats', adminToken);
  assert('Admin Stats Aggregated from Neon DB', adminStatsRes.status === 200 && adminStatsRes.data?.completedExams >= 1, `Total Completed: ${adminStatsRes.data?.completedExams}, Violations: ${adminStatsRes.data?.totalViolations}`);

  const adminCandidatesRes = await get('http://localhost:5000/api/admin/candidates', adminToken);
  assert('Admin Candidates List from Neon DB', adminCandidatesRes.status === 200 && adminCandidatesRes.data?.length >= 1, `Candidate Records: ${adminCandidatesRes.data?.length}`);

  const adminDetailRes = await get(`http://localhost:5000/api/admin/candidates/${submittedExamId}`, adminToken);
  assert('Admin Candidate Detail & Timeline from Neon DB', adminDetailRes.status === 200 && adminDetailRes.data?.timeline?.length >= 2, `Timeline Events: ${adminDetailRes.data?.timeline?.length}`);

  const adminViolationsRes = await get('http://localhost:5000/api/admin/violations', adminToken);
  assert('Admin Violations Log from Neon DB', adminViolationsRes.status === 200 && adminViolationsRes.data?.length >= 2, `Violations: ${adminViolationsRes.data?.length}`);

  console.log('\n=====================================================');
  console.log(`📊 FINAL RESULTS: ${passedTests} / ${totalTests} TESTS PASSED`);
  console.log('=====================================================');

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test run failed with error:', err);
  process.exit(1);
});
