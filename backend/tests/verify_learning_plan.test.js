const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';
const BASE = 'http://localhost:5000';

async function runTests() {
  console.log('=== STARTING PERSONALIZED LEARNING PLAN MULTI-ROLE & PERSISTENCE TESTS ===\n');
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

  // Use real candidate 7ceb581b-1267-4f5b-a0f5-1d8ef788748e (AI: 100%, ML: 40% in EXAM_1793616835418)
  // Lookup their email safely from DB without printing secrets
  const uRes = await db.query('SELECT id, email, name FROM public.users WHERE id = $1', ['7ceb581b-1267-4f5b-a0f5-1d8ef788748e']);
  const candidate = uRes.rows[0] || { id: '7ceb581b-1267-4f5b-a0f5-1d8ef788748e', email: 'test_ml@example.com', name: 'Test Candidate' };

  const token = jwt.sign(
    { id: candidate.id, email: candidate.email, role: 'student', name: candidate.name || 'Candidate' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  // Start clean in user_learning_plans for this test run
  await db.query('DELETE FROM public.user_learning_plans WHERE user_id = $1', [candidate.id]);

  try {
    // 1. Test AI / ML Engineer (Candidate has AI: 100%, ML: 40%)
    console.log('[Test 1] Select Target Role: AI / ML Engineer');
    const aimlRes = await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'AI / ML Engineer', forceRefresh: true })
    });
    const aiml = await aimlRes.json();
    assert(aimlRes.status === 200 && aiml.hasAssessmentData === true, 'AI / ML Engineer plan returned 200 with assessment data');
    assert(aiml.targetRole === 'AI / ML Engineer', 'Target role is AI / ML Engineer');
    assert(
      aiml.advancedSkills.some(s => s.name === 'Artificial Intelligence' && s.score === 100),
      'Artificial Intelligence (100%) is marked Mastered in advancedSkills'
    );
    assert(
      !aiml.weakSkills.some(s => s.name === 'Artificial Intelligence'),
      'No unnecessary learning modules recommended for mastered Artificial Intelligence'
    );
    assert(
      aiml.weakSkills.some(s => s.name === 'Machine Learning' && s.score === 40 && s.roadmap.length > 0),
      'Machine Learning (40%) has personalized modules generated'
    );
    assert(
      aiml.weakSkills.some(s => s.name === 'Python' && !s.isAssessed && s.roadmap.length > 0),
      'Unassessed core requirement Python included with modules for AI / ML Engineer'
    );
    console.log(`  INFO: AI / ML Engineer -> readiness=${aiml.readinessPercent}%, engine=${aiml.generatedBy}, weak=[${aiml.weakSkills.map(s => s.name + ':' + s.roadmap[0]?.title).join(' | ')}]`);
    assert(aiml.readinessPercent === 26, `AI / ML Engineer readiness recalculated accurately (expected 26%, got ${aiml.readinessPercent}%)`);
    assert(['gemini_ai', 'gemini_and_hybrid', 'data_driven_hybrid'].includes(aiml.generatedBy), `Generated via dynamic engine (${aiml.generatedBy})`);

    // 2. Test Data Scientist (Candidate has ML: 40%; AI is NOT a core requirement; Python, Data Analyst, Statistics unassessed)
    console.log('\n[Test 2] Switch Target Role: Data Scientist');
    const dsRes = await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Data Scientist', forceRefresh: true })
    });
    const ds = await dsRes.json();
    console.log(`  INFO: Data Scientist -> readiness=${ds.readinessPercent}%, engine=${ds.generatedBy}, weak=[${ds.weakSkills.map(s => s.name + ':' + s.roadmap[0]?.title).join(' | ')}]`);
    assert(dsRes.status === 200 && ds.targetRole === 'Data Scientist', 'Switched to Data Scientist');
    assert(ds.readinessPercent === 13, `Data Scientist readiness recalculated accurately (ML 40 / 320 = 13%, got ${ds.readinessPercent}%)`);
    const dsWeakNames = ds.weakSkills.map(s => s.name).sort();
    const aimlWeakNames = aiml.weakSkills.map(s => s.name).sort();
    assert(
      JSON.stringify(dsWeakNames) !== JSON.stringify(aimlWeakNames),
      `Weak skills differ between Data Scientist (${dsWeakNames.join(', ')}) and AI / ML Engineer (${aimlWeakNames.join(', ')})`
    );
    const aimlMlTitles = aiml.weakSkills.find(s => s.name === 'Machine Learning')?.roadmap.map(m => m.title) || [];
    const dsMlTitles = ds.weakSkills.find(s => s.name === 'Machine Learning')?.roadmap.map(m => m.title) || [];
    assert(
      JSON.stringify(aimlMlTitles) !== JSON.stringify(dsMlTitles),
      `Module titles for shared skill "Machine Learning" are tailored differently per role`
    );

    // 3. Test Frontend Developer (Candidate has NO frontend skills assessed -> 0% readiness, React/JS/HTML/CSS modules)
    console.log('\n[Test 3] Switch Target Role: Frontend Developer');
    const feRes = await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', forceRefresh: true })
    });
    const fe = await feRes.json();
    console.log(`  INFO: Frontend Developer -> readiness=${fe.readinessPercent}%, engine=${fe.generatedBy}, weak=[${fe.weakSkills.map(s => s.name + ':' + s.roadmap[0]?.title).join(' | ')}]`);
    assert(feRes.status === 200 && fe.targetRole === 'Frontend Developer', 'Switched to Frontend Developer');
    assert(fe.readinessPercent === 0, `Frontend Developer readiness recalculated (expected 0%, got ${fe.readinessPercent}%)`);
    const feWeakNames = fe.weakSkills.map(s => s.name);
    assert(
      ['React', 'JavaScript', 'HTML', 'CSS'].every(req => feWeakNames.includes(req)),
      `Frontend Developer roadmap covers React, JavaScript, HTML, CSS (got: ${feWeakNames.join(', ')})`
    );
    assert(!feWeakNames.includes('Machine Learning'), 'Non-frontend skill Machine Learning is excluded from Frontend Developer roadmap');

    // 4. Test Separate Learning Progress per Target Role (must follow sequential start -> topics -> complete)
    console.log('\n[Test 4] Separate Learning Progress per Role');
    const firstFeSkill = fe.weakSkills[0];
    const firstFeMod = firstFeSkill.roadmap[0];
    const feModKey = `${firstFeSkill.name}_${firstFeMod.id}`;

    await fetch(`${BASE}/api/learning-plan/module/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: feModKey })
    });
    for (let tIdx = 0; tIdx < (firstFeMod.topics || []).length; tIdx++) {
      await fetch(`${BASE}/api/learning-plan/module/topic`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: feModKey, topicIndex: tIdx, completed: true })
      });
    }

    const progRes = await fetch(`${BASE}/api/learning-plan/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: feModKey, completed: true })
    });
    const progData = await progRes.json();
    assert(progRes.status === 200 && progData.progress[feModKey] === true, 'Marked module complete for Frontend Developer');

    // Switch back to AI / ML Engineer and verify its progress is completely separate (empty)
    const backToAimlRes = await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'AI / ML Engineer' })
    });
    const backToAiml = await backToAimlRes.json();
    assert(
      Object.keys(backToAiml.progress || {}).length === 0,
      'AI / ML Engineer progress remains untouched and independent from Frontend Developer progress'
    );

    // 5. Test Page Refresh Persistence (GET /api/learning-plan without role param)
    console.log('\n[Test 5] Persistence After Page Refresh');
    const refreshRes = await fetch(`${BASE}/api/learning-plan`, { headers });
    const refreshed = await refreshRes.json();
    assert(refreshRes.status === 200, 'GET /api/learning-plan succeeded on simulated refresh');
    assert(
      refreshed.targetRole === 'AI / ML Engineer',
      `Refresh restored last selected role "AI / ML Engineer" (got "${refreshed.targetRole}")`
    );
    assert(
      JSON.stringify(refreshed.weakSkills.map(s => s.name)) === JSON.stringify(aiml.weakSkills.map(s => s.name)),
      'Refreshed roadmap matches AI / ML Engineer roadmap consistently'
    );

    // Switch back to Frontend Developer and check refresh restores Frontend Developer + its completed module!
    await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer' })
    });
    const refreshFeRes = await fetch(`${BASE}/api/learning-plan`, { headers });
    const refreshedFe = await refreshFeRes.json();
    assert(
      refreshedFe.targetRole === 'Frontend Developer' && refreshedFe.progress[feModKey] === true,
      'Refresh restored Frontend Developer AND its separate module completion progress'
    );

    // 6. Test Intermediate Proficiency Skips Beginner Modules (student_001 or synthetic check on buildRoleCompetencyMatrix)
    console.log('\n[Test 6] Proficiency-Aware Module Difficulty (Intermediate skips Beginner)');
    const { buildRoleCompetencyMatrix, generateRoleRoadmapModules } = (() => {
      const svc = require('../services/learningPlanService');
      return svc;
    })();
    const mockAssessment = {
      primaryExam: { id: 'EXAM_TEST', date: new Date().toISOString() },
      skillProficiency: new Map([
        ['React', { skill: 'React', score: 90, correct: 9, total: 10, missedQuestions: [] }],
        ['JavaScript', { skill: 'JavaScript', score: 70, correct: 7, total: 10, missedQuestions: [{ question: 'Explain closures and lexical scoping', subDomain: 'Core JS' }] }],
        ['HTML', { skill: 'HTML', score: 85, correct: 17, total: 20, missedQuestions: [] }],
        ['CSS', { skill: 'CSS', score: 40, correct: 4, total: 10, missedQuestions: [] }]
      ])
    };
    const feMatrix = buildRoleCompetencyMatrix('Frontend Developer', mockAssessment);
    assert(
      feMatrix.advancedSkills.some(s => s.name === 'React') && feMatrix.advancedSkills.some(s => s.name === 'HTML'),
      'React (90%) and HTML (85%) placed in Mastered for Frontend Developer'
    );
    assert(
      feMatrix.weakSkills.find(s => s.name === 'JavaScript')?.level === 'Intermediate',
      'JavaScript (70%) classified as Intermediate'
    );
    assert(
      feMatrix.weakSkills.find(s => s.name === 'CSS')?.level === 'Beginner',
      'CSS (40%) classified as Beginner'
    );

    // Clean up test user_learning_plans rows created during test
    await db.query('DELETE FROM public.user_learning_plans WHERE user_id = $1', [candidate.id]);

    console.log(`\n=== LEARNING PLAN TEST SUITE COMPLETED: ${passed} PASSED, ${failed} FAILED ===`);
    if (failed > 0) process.exit(1);
    process.exit(0);
  } catch (err) {
    console.error('Unhandled test error:', err);
    process.exit(1);
  }
}

runTests();
