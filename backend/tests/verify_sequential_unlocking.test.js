const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || '1fba1f1b35a8697e5590f98a5e1679c38dc97cd5fadb600e6103086123942913';
const BASE = 'http://localhost:5000';

async function runSequentialTests() {
  console.log('=== STARTING SEQUENTIAL MODULE UNLOCKING SECURITY & E2E TESTS ===\n');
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

  // Use student_001 (has real completed exams on rag-dev; clean user_learning_plans before/after)
  const makeToken = () => jwt.sign(
    { id: 'student_001', email: 'student@email.com', role: 'student', name: 'Demo Student' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  let headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${makeToken()}`
  };

  await db.query("DELETE FROM public.user_learning_plans WHERE user_id = 'student_001'");

  try {
    // 1. Initialize Frontend Developer roadmap
    console.log('[Test 1] Initial Sequential State for Frontend Developer');
    const feRes = await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer' })
    });
    const fe = await feRes.json();
    assert(feRes.status === 200 && fe.hasAssessmentData, 'Loaded Frontend Developer roadmap');

    const skill = fe.weakSkills.find(s => (s.roadmap || []).length >= 3);
    assert(!!skill, `Found skill "${skill?.name}" with >= 3 modules`);
    const [mod1, mod2, mod3] = skill.roadmap;

    assert(mod1.status === 'available' && mod1.isLocked === false, 'Module 1 starts as Available (unlocked)');
    assert(mod2.status === 'locked' && mod2.isLocked === true, 'Module 2 starts as Locked');
    assert(mod3.status === 'locked' && mod3.isLocked === true, 'Module 3 starts as Locked');
    assert(
      mod2.lockReason === 'Complete the previous module to unlock this module.',
      `Module 2 shows lock explanation: "${mod2.lockReason}"`
    );

    // 2. Attempt to skip Module 1 via API calls & direct module URL access
    console.log('\n[Test 2] Bypass & Direct Access Blocking (403 Forbidden / 400 Bad Request)');
    const skipStartRes = await fetch(`${BASE}/api/learning-plan/module/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod2.moduleKey })
    });
    assert(skipStartRes.status === 403, `Starting locked Module 2 blocked with HTTP 403 (got ${skipStartRes.status})`);

    const skipCompleteRes = await fetch(`${BASE}/api/learning-plan/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod2.moduleKey, completed: true })
    });
    assert(skipCompleteRes.status === 403, `Completing locked Module 2 blocked with HTTP 403 (got ${skipCompleteRes.status})`);

    const directMod2Res = await fetch(`${BASE}/api/learning-plan/module/${encodeURIComponent(mod2.id)}?role=Frontend+Developer`, {
      headers
    });
    assert(directMod2Res.status === 403, `Direct URL/API access to locked Module 2 blocked with HTTP 403 (got ${directMod2Res.status})`);

    const directMod1Res = await fetch(`${BASE}/api/learning-plan/module/${encodeURIComponent(mod1.id)}?role=Frontend+Developer`, {
      headers
    });
    assert(directMod1Res.status === 200, `Direct URL/API access to unlocked Module 1 allowed (HTTP 200)`);

    // 3. Enforce completion requirements on Module 1
    console.log('\n[Test 3] Module 1 Lifecycle: Available -> In Progress -> Topics -> Completed');
    const prematureCompleteRes = await fetch(`${BASE}/api/learning-plan/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod1.moduleKey, completed: true })
    });
    assert(prematureCompleteRes.status === 400, `Completing unstarted Module 1 rejected with HTTP 400 (got ${prematureCompleteRes.status})`);

    // Start Module 1 -> In Progress
    const start1Res = await fetch(`${BASE}/api/learning-plan/module/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod1.moduleKey })
    });
    const start1Data = await start1Res.json();
    const s1Mod1 = start1Data.weakSkills.find(s => s.name === skill.name).roadmap[0];
    assert(start1Res.status === 200 && s1Mod1.status === 'in_progress', 'Module 1 transitioned to In Progress');

    // Attempt complete with incomplete topics -> 400
    if ((mod1.topics || []).length > 0) {
      const missingTopicsRes = await fetch(`${BASE}/api/learning-plan/progress`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod1.moduleKey, completed: true })
      });
      assert(missingTopicsRes.status === 400, `Completing Module 1 with incomplete topics rejected with HTTP 400 (got ${missingTopicsRes.status})`);

      // Complete all topics in Module 1
      for (let tIdx = 0; tIdx < mod1.topics.length; tIdx++) {
        const tRes = await fetch(`${BASE}/api/learning-plan/module/topic`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod1.moduleKey, topicIndex: tIdx, completed: true })
        });
        assert(tRes.status === 200, `Completed Module 1 topic #${tIdx + 1}`);
      }
    }

    // Complete Module 1 -> automatically unlocks Module 2!
    const comp1Res = await fetch(`${BASE}/api/learning-plan/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod1.moduleKey, completed: true })
    });
    const comp1Data = await comp1Res.json();
    const afterComp1Roadmap = comp1Data.weakSkills.find(s => s.name === skill.name).roadmap;
    assert(comp1Res.status === 200 && afterComp1Roadmap[0].status === 'completed', 'Module 1 is now Completed');
    assert(afterComp1Roadmap[1].status === 'available' && afterComp1Roadmap[1].isLocked === false, 'Module 2 automatically unlocked (Available)!');
    assert(afterComp1Roadmap[2].status === 'locked' && afterComp1Roadmap[2].isLocked === true, 'Module 3 still remains Locked until Module 2 completes');

    // Direct URL access to Module 2 now succeeds
    const directMod2UnlockedRes = await fetch(`${BASE}/api/learning-plan/module/${encodeURIComponent(mod2.id)}?role=Frontend+Developer`, {
      headers
    });
    assert(directMod2UnlockedRes.status === 200, 'Direct URL/API access to Module 2 succeeds once Module 1 is completed');

    // 4. Logout / Login + Page Refresh Persistence
    console.log('\n[Test 4] Persistence Across Page Refresh & Logout/Login (New Session Token)');
    headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${makeToken()}` // Fresh token simulating logout & re-login
    };
    const reloginRes = await fetch(`${BASE}/api/learning-plan`, { headers });
    const reloginData = await reloginRes.json();
    const reloginRoadmap = reloginData.weakSkills.find(s => s.name === skill.name).roadmap;
    assert(reloginData.targetRole === 'Frontend Developer', 'Selected role persisted after fresh login');
    assert(reloginRoadmap[0].status === 'completed', 'Module 1 remains Completed after logout/login');
    assert(reloginRoadmap[1].status === 'available', 'Module 2 remains Available after logout/login');
    assert(reloginRoadmap[2].status === 'locked', 'Module 3 remains Locked after logout/login');

    // 5. Complete Module 2 -> unlocks Module 3
    console.log('\n[Test 5] Complete Module 2 -> Unlock Module 3');
    await fetch(`${BASE}/api/learning-plan/module/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod2.moduleKey })
    });
    for (let tIdx = 0; tIdx < (mod2.topics || []).length; tIdx++) {
      await fetch(`${BASE}/api/learning-plan/module/topic`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod2.moduleKey, topicIndex: tIdx, completed: true })
      });
    }
    const comp2Res = await fetch(`${BASE}/api/learning-plan/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod2.moduleKey, completed: true })
    });
    const comp2Data = await comp2Res.json();
    const afterComp2Roadmap = comp2Data.weakSkills.find(s => s.name === skill.name).roadmap;
    assert(comp2Res.status === 200 && afterComp2Roadmap[1].status === 'completed', 'Module 2 marked Completed');
    assert(afterComp2Roadmap[2].status === 'available' && afterComp2Roadmap[2].isLocked === false, 'Module 3 automatically unlocked (Available)!');

    // Prevent reopening Module 1 while Module 2 is completed
    const reopenMod1Res = await fetch(`${BASE}/api/learning-plan/progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Frontend Developer', moduleKey: mod1.moduleKey, completed: false })
    });
    assert(reopenMod1Res.status === 409, `Prevented uncompleting Module 1 while Module 2 is completed (HTTP 409, got ${reopenMod1Res.status})`);

    // 6. Role Switching Maintains Separate Progress & Locks
    console.log('\n[Test 6] Role Isolation: Backend Developer Starts Fresh (Module 1 Available, Module 2 Locked)');
    const beRes = await fetch(`${BASE}/api/learning-plan/select-role`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetRole: 'Backend Developer' })
    });
    const be = await beRes.json();
    const beSkill = be.weakSkills[0];
    assert(beSkill.roadmap[0].status === 'available', 'Backend Developer Module 1 starts Available');
    assert(beSkill.roadmap[1].status === 'locked', 'Backend Developer Module 2 starts Locked (independent from Frontend Developer progress)');

    // Clean up test rows
    await db.query("DELETE FROM public.user_learning_plans WHERE user_id = 'student_001'");

    console.log(`\n=== SEQUENTIAL MODULE UNLOCKING TESTS COMPLETED: ${passed} PASSED, ${failed} FAILED ===`);
    if (failed > 0) process.exit(1);
    process.exit(0);
  } catch (err) {
    console.error('Unhandled test error:', err);
    process.exit(1);
  }
}

runSequentialTests();
