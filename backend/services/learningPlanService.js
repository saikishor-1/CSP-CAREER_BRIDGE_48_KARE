const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const {
  ROLE_SKILL_MAP,
  DOMAIN_SCHEMA_MAP,
  AUTHENTIC_SKILL_QUESTION_REGISTRY,
  normalizeSkill,
  getSkillDomainInfo
} = require('./examService');
const { generateGeminiReply } = require('./geminiService');

const DEFAULT_ROLE = 'Software Engineer';

const ROLE_ALIASES = {
  'Full Stack Engineer': 'Full Stack Developer'
};

// Maps each role to the technical domains in DOMAIN_SCHEMA_MAP that are relevant
// if the candidate was assessed on additional supporting skills beyond the 4 core skills.
const ROLE_SUPPORTING_DOMAINS = {
  'Frontend Developer': {
    domains: ['Frontend Frameworks', 'Frontend Architecture', 'Frontend Libraries', 'Web Standards', 'Web Layout & Styling', 'Web Styling Tools', 'UI Frameworks', 'Software Testing'],
    threshold: 75
  },
  'Backend Developer': {
    domains: ['Backend Runtimes', 'Backend Frameworks', 'Databases & Storage', 'NoSQL Databases', 'In-Memory Caching', 'Distributed Databases', 'Cloud NoSQL Databases', 'Software Architecture'],
    threshold: 75
  },
  'Full Stack Developer': {
    domains: ['Frontend Frameworks', 'Backend Runtimes', 'Backend Frameworks', 'Databases & Storage', 'NoSQL Databases', 'Software Architecture', 'Web Standards', 'Web Layout & Styling'],
    threshold: 75
  },
  'Data Analyst': {
    domains: ['Data Science & AI/ML', 'Business Intelligence', 'Business Analytics', 'Mathematics & Analytics', 'Databases & Storage'],
    threshold: 75
  },
  'Data Scientist': {
    domains: ['Data Science & AI/ML', 'Mathematics & Analytics', 'Deep Learning & AI', 'Databases & Storage'],
    threshold: 75
  },
  'AI / ML Engineer': {
    domains: ['Artificial Intelligence', 'Deep Learning & AI', 'Data Science & AI/ML', 'Mathematics & Analytics'],
    threshold: 75
  },
  'DevOps Engineer': {
    domains: ['DevOps & Containerization', 'DevOps & Orchestration', 'DevOps & CI/CD', 'DevOps & Tooling', 'Operating Systems', 'Operating Systems & Shell', 'Infrastructure as Code', 'Configuration Management', 'Web Servers & Proxies'],
    threshold: 75
  },
  'Cloud Engineer': {
    domains: ['Cloud Platforms', 'Cloud Backend Services', 'Cloud NoSQL Databases', 'DevOps & Containerization', 'DevOps & Orchestration', 'Infrastructure as Code', 'Operating Systems'],
    threshold: 75
  },
  'Software Engineer': {
    domains: ['Software Engineering', 'Programming Languages', 'Databases & Storage', 'Software Architecture', 'DevOps & Tooling', 'Web Standards', 'Web Layout & Styling'],
    threshold: 65
  }
};

// Equivalent skills that demonstrate overlapping competency when exact skill name differs
const SKILL_EQUIVALENTS = {
  'Data Analyst': ['Data Analysis', 'Data Analyst'],
  'Data Analysis': ['Data Analyst', 'Data Analysis'],
  'SQL': ['SQL', 'MySQL', 'PostgreSQL', 'Microsoft SQL Server', 'Oracle', 'SQLite'],
  'CI/CD': ['CI/CD', 'Jenkins', 'GitLab', 'GitHub'],
  'AWS': ['AWS', 'DynamoDB']
};

function resolveCanonicalRole(roleInput) {
  if (!roleInput || typeof roleInput !== 'string') return DEFAULT_ROLE;
  const trimmed = roleInput.trim();
  const aliased = ROLE_ALIASES[trimmed] || trimmed;
  const exact = Object.keys(ROLE_SKILL_MAP).find(r => r.toLowerCase() === aliased.toLowerCase());
  return exact || DEFAULT_ROLE;
}

function getAvailableRoles() {
  return Object.entries(ROLE_SKILL_MAP).map(([role, skills]) => ({
    role,
    coreSkills: skills
  }));
}

function slugify(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

/**
 * Fetches candidate's real completed assessment records from Neon PostgreSQL (with JSON fallback).
 * Never trusts client-provided exam scores.
 */
async function fetchCandidateAssessments(userId, userEmail, preferredExamId = null) {
  let exams = [];
  try {
    const queryRes = await db.query(
      `SELECT 
         id, user_id as "userId", date, skills, total_questions as "totalQuestions",
         attempted, correct, incorrect, unanswered, percentage,
         is_terminated as "isTerminated", skill_breakdown as "skillBreakdown",
         graded_questions as "gradedQuestions"
       FROM public.exam_history
       WHERE (user_id = $1 OR LOWER(user_id) = LOWER($2))
       ORDER BY date DESC`,
      [userId || '', userEmail || '']
    );
    exams = queryRes.rows || [];
  } catch (err) {
    console.warn('LearningPlan DB query error, falling back to examHistory.json:', err.message);
  }

  if (exams.length === 0) {
    try {
      const dbPath = path.join(__dirname, '../../database/data/examHistory.json');
      if (fs.existsSync(dbPath)) {
        const all = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        exams = all
          .filter(h =>
            (h.userId && userEmail && String(h.userId).toLowerCase() === userEmail.toLowerCase()) ||
            (h.userId && userId && String(h.userId) === String(userId))
          )
          .sort((a, b) => new Date(b.date) - new Date(a.date));
      }
    } catch (jsonErr) {
      console.warn('JSON fallback failed in learningPlanService:', jsonErr.message);
    }
  }

  if (exams.length === 0) return null;

  const completedExams = exams.filter(e => !e.isTerminated);
  const preferredExam = preferredExamId ? exams.find(e => e.id === preferredExamId) : null;
  const primaryExam = preferredExam || completedExams[0] || exams[0];

  // Build latest proficiency map per canonical skill across completed exams (primaryExam takes precedence)
  const orderedExams = [];
  if (primaryExam) orderedExams.push(primaryExam);
  for (const ex of completedExams) {
    if (!primaryExam || ex.id !== primaryExam.id) {
      orderedExams.push(ex);
    }
  }

  const skillProficiency = new Map();
  for (const ex of orderedExams) {
    const breakdown = ex.skillBreakdown || {};
    const isTerm = !!ex.isTerminated;
    // Skip terminated secondary exams when aggregating real proficiency
    if (isTerm && (!primaryExam || ex.id !== primaryExam.id)) continue;

    for (const [rawSkill, stats] of Object.entries(breakdown)) {
      const canonical = normalizeSkill(rawSkill);
      if (!skillProficiency.has(canonical)) {
        const missed = (ex.gradedQuestions || [])
          .filter(q => normalizeSkill(q.skill || q.skillName) === canonical && !q.isCorrect)
          .map(q => ({
            question: q.question,
            subDomain: q.subDomain || getSkillDomainInfo(canonical).subDomain
          }));

        skillProficiency.set(canonical, {
          skill: canonical,
          score: isTerm ? 0 : Math.round(Number(stats?.percentage || 0)),
          correct: isTerm ? 0 : Number(stats?.correct || 0),
          total: Number(stats?.total || 0),
          examId: ex.id,
          examDate: ex.date,
          missedQuestions: missed
        });
      }
    }
  }

  return {
    primaryExam,
    allCompletedExamIds: completedExams.map(e => e.id),
    skillProficiency,
    // Fingerprint detects when assessment results change so cached roadmaps refresh automatically
    assessmentSignature: orderedExams.slice(0, 5).map(e => `${e.id}:${e.percentage}`).join('|')
  };
}

/**
 * Matches a candidate's assessed skills with the selected target role's competency matrix.
 */
function buildRoleCompetencyMatrix(targetRole, assessmentProfile) {
  const coreSkills = ROLE_SKILL_MAP[targetRole] || ROLE_SKILL_MAP[DEFAULT_ROLE];
  const supportingConfig = ROLE_SUPPORTING_DOMAINS[targetRole] || { domains: [], threshold: 75 };
  const skillProficiency = assessmentProfile.skillProficiency;

  const matrix = [];
  const includedSet = new Set();

  // 1. Evaluate all core skills required by the selected target role
  for (const coreSkill of coreSkills) {
    const canonicalCore = normalizeSkill(coreSkill);
    includedSet.add(canonicalCore);

    let assessed = skillProficiency.get(canonicalCore) || null;
    if (!assessed && SKILL_EQUIVALENTS[canonicalCore]) {
      for (const eq of SKILL_EQUIVALENTS[canonicalCore]) {
        const eqCanonical = normalizeSkill(eq);
        if (skillProficiency.has(eqCanonical)) {
          assessed = skillProficiency.get(eqCanonical);
          includedSet.add(eqCanonical);
          break;
        }
      }
    }

    const requiredScore = 80;
    const isAssessed = !!assessed;
    const score = isAssessed ? assessed.score : 0;
    const gap = Math.max(0, requiredScore - score);
    const domainInfo = getSkillDomainInfo(canonicalCore);

    matrix.push({
      name: canonicalCore,
      isCore: true,
      isAssessed,
      score,
      requiredScore,
      gap,
      domain: domainInfo.domain,
      subDomain: domainInfo.subDomain,
      missedQuestions: assessed?.missedQuestions || [],
      sourceSkillName: assessed?.skill || canonicalCore
    });
  }

  // 2. Include assessed skills that belong to the selected role's supporting domains
  for (const [assessedSkill, assessedData] of skillProficiency.entries()) {
    if (includedSet.has(assessedSkill)) continue;
    const domainInfo = getSkillDomainInfo(assessedSkill);
    if (supportingConfig.domains.includes(domainInfo.domain)) {
      const requiredScore = supportingConfig.threshold;
      const score = assessedData.score;
      const gap = Math.max(0, requiredScore - score);
      includedSet.add(assessedSkill);

      matrix.push({
        name: assessedSkill,
        isCore: false,
        isAssessed: true,
        score,
        requiredScore,
        gap,
        domain: domainInfo.domain,
        subDomain: domainInfo.subDomain,
        missedQuestions: assessedData.missedQuestions || [],
        sourceSkillName: assessedSkill
      });
    }
  }

  // Classify proficient vs improvement-needed skills strictly against role threshold
  const evaluatedSkills = matrix.map(s => {
    const meetsBenchmark = s.isAssessed && s.score >= s.requiredScore;
    let level = 'Not Assessed';
    let statusText = 'Missing Role Requirement – Learning Plan Recommended';
    let priority = s.isCore ? 'High' : 'Medium';

    if (meetsBenchmark) {
      level = s.score >= 80 ? 'Advanced' : 'Proficient';
      statusText = s.score >= 80
        ? 'Mastered – No Plan Required'
        : `Meets ${targetRole} Benchmark (${s.requiredScore}%) – No Plan Required`;
      priority = 'Low';
    } else if (s.isAssessed) {
      if (s.score < 60) {
        level = 'Beginner';
        statusText = 'Recommend a Learning Plan';
        priority = 'High';
      } else {
        level = 'Intermediate';
        statusText = 'Recommend an Improvement Plan';
        priority = 'Medium';
      }
    }

    return {
      ...s,
      meetsBenchmark,
      level,
      statusText,
      priority
    };
  });

  // Sort weak skills: assessed low scores & core role gaps first
  const weakSkills = evaluatedSkills
    .filter(s => !s.meetsBenchmark)
    .sort((a, b) => {
      if (a.isCore !== b.isCore) return a.isCore ? -1 : 1;
      if (a.isAssessed !== b.isAssessed) return a.isAssessed ? -1 : 1;
      return a.score - b.score;
    });

  const advancedSkills = evaluatedSkills.filter(s => s.meetsBenchmark);

  // Recalculate Job Readiness based strictly on the selected role's evaluated competencies
  const totalRequired = evaluatedSkills.reduce((acc, s) => acc + s.requiredScore, 0);
  const totalCurrent = evaluatedSkills.reduce((acc, s) => acc + Math.min(s.score, s.requiredScore), 0);
  const readinessPercent = totalRequired === 0 ? 100 : Math.round((totalCurrent / totalRequired) * 100);

  let readinessLevel = 'Needs Work';
  if (readinessPercent >= 85) readinessLevel = 'Highly Ready';
  else if (readinessPercent >= 65) readinessLevel = 'Moderately Ready';

  return {
    evaluatedSkills,
    weakSkills,
    advancedSkills,
    readinessPercent,
    readinessLevel
  };
}

/**
 * Extracts real technical topics/concepts for a skill from the question bank & DB
 * so fallback generation uses real domain knowledge without hardcoding modules.
 */
async function extractQuestionBankConcepts(skillName, targetLevel) {
  const concepts = { easy: [], medium: [], hard: [] };

  try {
    const dbRes = await db.query(
      'SELECT difficulty, question, options, correct_answer FROM public.questions WHERE LOWER(skill_name) = LOWER($1) LIMIT 30',
      [skillName]
    );
    for (const row of dbRes.rows) {
      const diff = (row.difficulty || 'medium').toLowerCase();
      if (concepts[diff]) {
        const ansKey = String(row.correct_answer || 'A').trim().toUpperCase();
        const ansText = row.options && row.options[ansKey] ? String(row.options[ansKey]) : '';
        concepts[diff].push({ q: row.question, ansText });
      }
    }
  } catch (e) {
    // ignore DB errors and use registry
  }

  const reg = AUTHENTIC_SKILL_QUESTION_REGISTRY[skillName] || [];
  for (const item of reg) {
    const diff = (item.diff || 'medium').toLowerCase();
    if (concepts[diff] && concepts[diff].length < 15) {
      const ansKey = String(item.ans || 'A').trim().toUpperCase();
      const ansText = item.opts && item.opts[ansKey] ? String(item.opts[ansKey]) : '';
      concepts[diff].push({ q: item.q, ansText });
    }
  }

  const summarizeTopic = (entry) => {
    // Prefer concise technical phrase from answer text if under 45 chars and non-trivial
    const ans = String(entry?.ansText || '').replace(/\[.*?\]/g, '').trim();
    if (ans && ans.length >= 3 && ans.length <= 42 && !/^(yes|no|true|false|all of|none of)/i.test(ans)) {
      return ans.replace(/[.;:,]+$/, '');
    }
    const qText = String(entry?.q || '');
    const cleaned = qText
      .replace(/\[.*?\]/g, '')
      .replace(/^(What is|What does|Which of the following|Which|How does|How do|In [^,]+,|When [^,]+,|Why does)\s+/i, '')
      .replace(/\?.*$/, '')
      .replace(/\b(is|are|was|were|be|to|the|a|an|in|of|for|with|on|at|used|allows|handles)\s*$/i, '')
      .trim();
    if (!cleaned || cleaned.length < 5) return null;
    // Trim cleanly to max 42 chars at word boundary
    if (cleaned.length <= 42) return cleaned;
    const words = cleaned.split(/\s+/);
    let out = '';
    for (const w of words) {
      if ((out + ' ' + w).trim().length > 42) break;
      out = (out + ' ' + w).trim();
    }
    return out.replace(/\b(is|are|to|of|for|the|a|an|in|with|on|and|or)$/i, '').trim() || null;
  };

  const extractTopics = (arr, fallbackLabel) => {
    const seen = new Set();
    const topics = [];
    for (const item of arr) {
      const t = summarizeTopic(item);
      if (t && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        topics.push(t);
      }
      if (topics.length >= 4) break;
    }
    return topics.length > 0 ? topics : [fallbackLabel];
  };

  return {
    easyTopics: extractTopics(concepts.easy, `${skillName} Core Syntax & Foundations`),
    mediumTopics: extractTopics(concepts.medium, `${skillName} Applied Patterns & Integration`),
    hardTopics: extractTopics(concepts.hard, `${skillName} Architecture & Optimization`),
    skipBeginner: targetLevel === 'Intermediate'
  };
}

/**
 * Dynamic data-driven fallback module generator (zero hardcoded skill dictionaries).
 * Adapts to targetRole, skill domain, missed assessment concepts, and candidate proficiency.
 */
async function buildDataDrivenFallbackModules(targetRole, skillEntry) {
  const roleCoreSkills = ROLE_SKILL_MAP[targetRole] || [];
  const peerSkills = roleCoreSkills.filter(s => s !== skillEntry.name).slice(0, 2).join(' & ') || targetRole;
  const bankConcepts = await extractQuestionBankConcepts(skillEntry.name, skillEntry.level);
  const roleSlug = slugify(targetRole);
  const skillSlug = slugify(skillEntry.name);

  const missedTopics = skillEntry.missedQuestions
    .map(m => {
      const cleaned = String(m.question || '')
        .replace(/\[.*?\]/g, '')
        .replace(/\?.*$/, '')
        .split(/\s+/)
        .slice(0, 6)
        .join(' ')
        .trim();
      return cleaned;
    })
    .filter(Boolean)
    .slice(0, 3);

  const modules = [];
  let modIndex = 1;

  // Beginner tier ONLY if candidate has not demonstrated >= 60% proficiency
  if (skillEntry.level === 'Beginner' || skillEntry.level === 'Not Assessed') {
    modules.push({
      id: `${roleSlug}_${skillSlug}_m${modIndex++}`,
      title: `${skillEntry.name} Foundations for ${targetRole}`,
      description: `Build core ${skillEntry.subDomain} proficiency required for ${targetRole} workflows${skillEntry.isAssessed ? ` (addressing your current ${skillEntry.score}% assessment baseline)` : ''}.`,
      difficulty: 'Beginner',
      topics: bankConcepts.easyTopics
    });
  }

  // Targeted remediation module if candidate had specific missed exam questions
  if (missedTopics.length > 0) {
    modules.push({
      id: `${roleSlug}_${skillSlug}_m${modIndex++}`,
      title: `${skillEntry.name} Gap Remediation (${skillEntry.subDomain})`,
      description: `Targeted practice covering the exact assessment concepts missed in ${skillEntry.name} to reach the ${skillEntry.requiredScore}% ${targetRole} benchmark.`,
      difficulty: skillEntry.score >= 60 ? 'Intermediate' : 'Beginner',
      topics: missedTopics
    });
  }

  // Role-integrated Intermediate module
  modules.push({
    id: `${roleSlug}_${skillSlug}_m${modIndex++}`,
    title: `Applied ${skillEntry.name} in ${targetRole} Systems`,
    description: `Bridge ${skillEntry.domain} concepts into real-world ${targetRole} workflows alongside ${peerSkills}.`,
    difficulty: 'Intermediate',
    topics: bankConcepts.mediumTopics
  });

  // Production / Advanced module tailored to target role
  modules.push({
    id: `${roleSlug}_${skillSlug}_m${modIndex++}`,
    title: `Production ${skillEntry.name} & ${targetRole} Mastery`,
    description: `Master scalability, debugging, and architectural best practices in ${skillEntry.name} to exceed the ${skillEntry.requiredScore}% ${targetRole} threshold.`,
    difficulty: 'Advanced',
    topics: bankConcepts.hardTopics
  });

  return modules;
}

/**
 * Generates personalized learning roadmaps for weak/missing skills using Gemini AI,
 * with automatic data-driven fallback if Gemini fails or times out.
 */
async function generateRoleRoadmapModules(targetRole, weakSkills) {
  if (!weakSkills || weakSkills.length === 0) {
    return { roadmapsBySkill: {}, generatedBy: 'none_required' };
  }

  const roadmapsBySkill = {};
  let geminiSuccessCount = 0;

  if (process.env.GEMINI_API_KEY) {
    const roleCore = (ROLE_SKILL_MAP[targetRole] || []).join(', ');
    const roleSlug = slugify(targetRole);

    // Generate tailored modules per skill in parallel for fast response & clean fallback isolation
    await Promise.all(
      weakSkills.map(async (s) => {
        try {
          const skillPayload = {
            skill: s.name,
            domain: s.domain,
            subDomain: s.subDomain,
            isCoreForRole: s.isCore,
            isAssessed: s.isAssessed,
            candidateScorePercent: s.score,
            requiredScorePercent: s.requiredScore,
            proficiencyLevel: s.level,
            missedAssessmentConcepts: s.missedQuestions.slice(0, 3).map(m => m.question)
          };

          const systemInstruction = `You are CareerBridge Curriculum Architect.
Generate a role-tailored learning roadmap for a single skill in valid JSON ONLY.
Rules:
1. Tailor titles, descriptions, and topics specifically to Target Job Role "${targetRole}" (core stack: ${roleCore}).
2. If proficiencyLevel is "Intermediate" (60-79%), omit "Beginner" modules and output 2-3 "Intermediate" and "Advanced" modules. Otherwise output 3 modules progressing from "Beginner" -> "Intermediate" -> "Advanced".
3. Incorporate missedAssessmentConcepts if present.
4. Output JSON schema: {"modules":[{"title":"...","description":"...","difficulty":"Beginner|Intermediate|Advanced","topics":["Topic 1","Topic 2","Topic 3","Topic 4"]}]}`;

          const userPrompt = `Target Role: ${targetRole}\nSkill Assessment Context:\n${JSON.stringify(skillPayload)}`;

          const geminiRes = await generateGeminiReply(userPrompt, systemInstruction, {
            jsonMode: true,
            disableThinking: true,
            maxOutputTokens: 1200,
            timeoutMs: 18000,
            maxModels: 2
          });

          let rawText = (geminiRes.text || '').trim()
            .replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
          const firstBrace = rawText.indexOf('{');
          const lastBrace = rawText.lastIndexOf('}');
          if (firstBrace !== -1 && lastBrace > firstBrace) {
            rawText = rawText.slice(firstBrace, lastBrace + 1);
          }

          const parsed = JSON.parse(rawText);
          const candidateModules = Array.isArray(parsed.modules) ? parsed.modules : (Array.isArray(parsed[s.name]) ? parsed[s.name] : null);

          if (Array.isArray(candidateModules) && candidateModules.length > 0) {
            const skillSlug = slugify(s.name);
            const sanitized = candidateModules
              .filter(m => m && typeof m.title === 'string' && typeof m.description === 'string')
              .slice(0, 4)
              .map((m, idx) => {
                const validDiff = ['Beginner', 'Intermediate', 'Advanced'].includes(m.difficulty)
                  ? m.difficulty
                  : (s.level === 'Intermediate' ? 'Intermediate' : 'Beginner');
                const adjustedDiff = (s.level === 'Intermediate' && validDiff === 'Beginner') ? 'Intermediate' : validDiff;
                const topics = Array.isArray(m.topics) && m.topics.length > 0
                  ? m.topics.map(t => String(t).trim()).filter(Boolean).slice(0, 5)
                  : [s.subDomain, `${s.name} for ${targetRole}`];

                return {
                  id: `${roleSlug}_${skillSlug}_mod_${idx + 1}`,
                  title: m.title.trim(),
                  description: m.description.trim(),
                  difficulty: adjustedDiff,
                  topics
                };
              });

            if (sanitized.length > 0) {
              roadmapsBySkill[s.name] = sanitized;
              geminiSuccessCount++;
            }
          }
        } catch (err) {
          console.warn(`Gemini module generation warning for ${s.name} (${targetRole}):`, err.message);
        }
      })
    );
  }

  // Fill any skills not produced by Gemini via data-driven fallback
  for (const s of weakSkills) {
    if (!roadmapsBySkill[s.name] || roadmapsBySkill[s.name].length === 0) {
      roadmapsBySkill[s.name] = await buildDataDrivenFallbackModules(targetRole, s);
    }
  }

  return {
    roadmapsBySkill,
    generatedBy: geminiSuccessCount === weakSkills.length
      ? 'gemini_ai'
      : (geminiSuccessCount > 0 ? 'gemini_and_hybrid' : 'data_driven_hybrid')
  };
}

/**
 * Computes authoritative sequential status for every module in weakSkills.
 * Enforces strict Module 1 -> Module 2 -> Module 3 -> ... sequence per skill.
 */
function annotateSequentialModules(weakSkills, completedModules = {}, moduleStates = {}) {
  const effectiveCompleted = {};

  const annotatedWeakSkills = (weakSkills || []).map(skill => {
    const roadmap = skill.roadmap || [];
    let chainIntact = true;

    const annotatedRoadmap = roadmap.map((mod, idx) => {
      const key = `${skill.name}_${mod.id}`;
      const state = moduleStates[key] || {};
      const topics = Array.isArray(mod.topics) ? mod.topics : [];
      const completedTopics = state.completedTopics || {};
      const completedTopicCount = topics.filter((_, tIdx) => !!completedTopics[String(tIdx)]).length;

      let status = 'locked';
      let isLocked = true;
      let lockReason = 'Complete the previous module to unlock this module.';

      if (idx === 0 || chainIntact) {
        isLocked = false;
        lockReason = null;

        if (completedModules[key] === true) {
          status = 'completed';
          effectiveCompleted[key] = true;
        } else {
          chainIntact = false;
          if (state.status === 'in_progress') {
            status = 'in_progress';
          } else {
            status = 'available';
          }
        }
      } else {
        chainIntact = false;
      }

      return {
        ...mod,
        moduleKey: key,
        orderIndex: idx + 1,
        status,
        isLocked,
        lockReason,
        startedAt: state.startedAt || null,
        completedTopics,
        completedTopicCount,
        totalTopicCount: topics.length
      };
    });

    return {
      ...skill,
      roadmap: annotatedRoadmap
    };
  });

  return {
    annotatedWeakSkills,
    effectiveCompleted
  };
}

/**
 * Helper to locate a module inside plan_data.weakSkills by moduleKey or (skillName + moduleId) or moduleId alone.
 */
function findModuleLocation(weakSkills, { moduleKey = null, skillName = null, moduleId = null }) {
  for (const skill of (weakSkills || [])) {
    if (skillName && skill.name !== skillName) continue;
    const roadmap = skill.roadmap || [];
    for (let idx = 0; idx < roadmap.length; idx++) {
      const mod = roadmap[idx];
      const key = `${skill.name}_${mod.id}`;
      if (
        (moduleKey && key === moduleKey) ||
        (moduleId && mod.id === moduleId && (!skillName || skill.name === skillName))
      ) {
        return { skill, mod, modIdx: idx, moduleKey: key, roadmap };
      }
    }
  }
  return null;
}

/**
 * Main entry point: Retrieves or generates the personalized learning plan for (user, targetRole).
 * Persists selected role and per-role progress in PostgreSQL.
 */
async function getOrGenerateLearningPlan({ userId, userEmail, requestedRole = null, examId = null, forceRefresh = false }) {
  const assessmentProfile = await fetchCandidateAssessments(userId, userEmail, examId);
  if (!assessmentProfile || !assessmentProfile.primaryExam) {
    return {
      hasAssessmentData: false,
      availableRoles: getAvailableRoles(),
      targetRole: resolveCanonicalRole(requestedRole)
    };
  }

  // Determine target role: explicit request -> persisted is_selected in DB -> default
  let targetRole = requestedRole ? resolveCanonicalRole(requestedRole) : null;
  if (!targetRole) {
    try {
      const selRes = await db.query(
        'SELECT target_role FROM public.user_learning_plans WHERE user_id = $1 AND is_selected = true ORDER BY updated_at DESC LIMIT 1',
        [userId]
      );
      if (selRes.rows.length > 0) {
        targetRole = resolveCanonicalRole(selRes.rows[0].target_role);
      }
    } catch (e) {
      // ignore
    }
  }
  if (!targetRole) targetRole = DEFAULT_ROLE;

  const currentExamId = assessmentProfile.primaryExam.id;
  const currentSignature = assessmentProfile.assessmentSignature;

  // Check if we already have a persisted plan for (userId, targetRole) matching the current assessment
  let existingRow = null;
  try {
    const rowRes = await db.query(
      'SELECT * FROM public.user_learning_plans WHERE user_id = $1 AND target_role = $2',
      [userId, targetRole]
    );
    existingRow = rowRes.rows[0] || null;
  } catch (e) {
    console.warn('Error checking existing user_learning_plans row:', e.message);
  }

  // Update is_selected flag in DB so role selection persists cleanly across page refreshes
  const markSelectedInDb = async () => {
    try {
      await db.query('UPDATE public.user_learning_plans SET is_selected = false WHERE user_id = $1 AND target_role <> $2', [userId, targetRole]);
      await db.query('UPDATE public.user_learning_plans SET is_selected = true, updated_at = NOW() WHERE user_id = $1 AND target_role = $2', [userId, targetRole]);
    } catch (e) {
      // ignore if row not yet created
    }
  };

  if (
    !forceRefresh &&
    existingRow &&
    existingRow.plan_data &&
    existingRow.plan_data.assessmentSignature === currentSignature &&
    Array.isArray(existingRow.plan_data.weakSkills)
  ) {
    await markSelectedInDb();
    const { annotatedWeakSkills, effectiveCompleted } = annotateSequentialModules(
      existingRow.plan_data.weakSkills,
      existingRow.completed_modules || {},
      existingRow.module_states || {}
    );
    return {
      hasAssessmentData: true,
      targetRole,
      availableRoles: getAvailableRoles(),
      examId: currentExamId,
      examDate: assessmentProfile.primaryExam.date,
      readinessPercent: existingRow.readiness_percent,
      readinessLevel: existingRow.readiness_level,
      weakSkills: annotatedWeakSkills,
      advancedSkills: existingRow.plan_data.advancedSkills || [],
      progress: effectiveCompleted,
      moduleStates: existingRow.module_states || {},
      generatedBy: existingRow.generated_by || 'cached',
      cached: true
    };
  }

  // Compute role evaluation + generate fresh personalized modules
  const evaluation = buildRoleCompetencyMatrix(targetRole, assessmentProfile);
  const { roadmapsBySkill, generatedBy } = await generateRoleRoadmapModules(targetRole, evaluation.weakSkills);

  const weakSkillsWithRoadmaps = evaluation.weakSkills.map(s => ({
    name: s.name,
    isCore: s.isCore,
    isAssessed: s.isAssessed,
    score: s.score,
    requiredScore: s.requiredScore,
    gap: s.gap,
    level: s.level,
    statusText: s.statusText,
    priority: s.priority,
    domain: s.domain,
    subDomain: s.subDomain,
    roadmap: roadmapsBySkill[s.name] || []
  }));

  const advancedSkillsSummary = evaluation.advancedSkills.map(s => ({
    name: s.name,
    isCore: s.isCore,
    score: s.score,
    requiredScore: s.requiredScore,
    level: s.level,
    statusText: s.statusText
  }));

  const planData = {
    assessmentSignature: currentSignature,
    weakSkills: weakSkillsWithRoadmaps,
    advancedSkills: advancedSkillsSummary
  };

  const completedModules = existingRow?.completed_modules || {};
  const moduleStates = existingRow?.module_states || {};

  // Persist in PostgreSQL (separate row per user + targetRole)
  try {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE public.user_learning_plans SET is_selected = false WHERE user_id = $1',
        [userId]
      );

      const recordId = existingRow?.id || `lp_${crypto.randomUUID()}`;
      await client.query(
        `INSERT INTO public.user_learning_plans (
          id, user_id, user_email, exam_id, target_role, readiness_percent, readiness_level,
          plan_data, completed_modules, module_states, is_selected, generated_by, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11, NOW())
        ON CONFLICT (user_id, target_role) DO UPDATE SET
          exam_id = EXCLUDED.exam_id,
          readiness_percent = EXCLUDED.readiness_percent,
          readiness_level = EXCLUDED.readiness_level,
          plan_data = EXCLUDED.plan_data,
          is_selected = true,
          generated_by = EXCLUDED.generated_by,
          updated_at = NOW()`,
        [
          recordId,
          userId,
          userEmail || '',
          currentExamId,
          targetRole,
          evaluation.readinessPercent,
          evaluation.readinessLevel,
          JSON.stringify(planData),
          JSON.stringify(completedModules),
          JSON.stringify(moduleStates),
          generatedBy
        ]
      );
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      console.warn('Error saving learning plan transaction:', txErr.message);
    } finally {
      client.release();
    }
  } catch (connErr) {
    console.warn('DB connect warning saving learning plan:', connErr.message);
  }

  const { annotatedWeakSkills, effectiveCompleted } = annotateSequentialModules(
    weakSkillsWithRoadmaps,
    completedModules,
    moduleStates
  );

  return {
    hasAssessmentData: true,
    targetRole,
    availableRoles: getAvailableRoles(),
    examId: currentExamId,
    examDate: assessmentProfile.primaryExam.date,
    readinessPercent: evaluation.readinessPercent,
    readinessLevel: evaluation.readinessLevel,
    weakSkills: annotatedWeakSkills,
    advancedSkills: advancedSkillsSummary,
    progress: effectiveCompleted,
    moduleStates,
    generatedBy,
    cached: false
  };
}

/**
 * Starts an unlocked module (Available -> In Progress).
 * Blocks locked modules with 403 Forbidden.
 */
async function startRoleModule({ userId, targetRole, moduleKey = null, skillName = null, moduleId = null }) {
  const canonicalRole = resolveCanonicalRole(targetRole);
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    const res = await client.query(
      'SELECT * FROM public.user_learning_plans WHERE user_id = $1 AND target_role = $2 FOR UPDATE',
      [userId, canonicalRole]
    );
    if (res.rows.length === 0) {
      const err = new Error('Learning plan not found for selected role');
      err.statusCode = 404;
      throw err;
    }

    const row = res.rows[0];
    const weakSkills = row.plan_data?.weakSkills || [];
    const completedModules = row.completed_modules || {};
    const moduleStates = row.module_states || {};

    const loc = findModuleLocation(weakSkills, { moduleKey, skillName, moduleId });
    if (!loc) {
      const err = new Error('Module not found in selected role roadmap');
      err.statusCode = 404;
      throw err;
    }

    // Sequential unlock enforcement
    if (loc.modIdx > 0) {
      const prevKey = `${loc.skill.name}_${loc.roadmap[loc.modIdx - 1].id}`;
      if (completedModules[prevKey] !== true) {
        const err = new Error('Complete the previous module to unlock this module.');
        err.statusCode = 403;
        err.code = 'MODULE_LOCKED';
        throw err;
      }
    }

    const updatedStates = { ...moduleStates };
    if (completedModules[loc.moduleKey] !== true) {
      const prevState = updatedStates[loc.moduleKey] || {};
      updatedStates[loc.moduleKey] = {
        ...prevState,
        status: 'in_progress',
        startedAt: prevState.startedAt || new Date().toISOString(),
        completedTopics: prevState.completedTopics || {}
      };
      await client.query(
        'UPDATE public.user_learning_plans SET module_states = $1, updated_at = NOW() WHERE id = $2',
        [JSON.stringify(updatedStates), row.id]
      );
    }

    await client.query('COMMIT');
    const { annotatedWeakSkills, effectiveCompleted } = annotateSequentialModules(weakSkills, completedModules, updatedStates);

    return {
      targetRole: canonicalRole,
      moduleKey: loc.moduleKey,
      weakSkills: annotatedWeakSkills,
      progress: effectiveCompleted,
      moduleStates: updatedStates
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Updates topic completion within an active (In Progress) unlocked module.
 */
async function updateModuleTopicProgress({ userId, targetRole, moduleKey, topicIndex, completed }) {
  const canonicalRole = resolveCanonicalRole(targetRole);
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    const res = await client.query(
      'SELECT * FROM public.user_learning_plans WHERE user_id = $1 AND target_role = $2 FOR UPDATE',
      [userId, canonicalRole]
    );
    if (res.rows.length === 0) {
      const err = new Error('Learning plan not found for selected role');
      err.statusCode = 404;
      throw err;
    }

    const row = res.rows[0];
    const weakSkills = row.plan_data?.weakSkills || [];
    const completedModules = row.completed_modules || {};
    const moduleStates = row.module_states || {};

    const loc = findModuleLocation(weakSkills, { moduleKey });
    if (!loc) {
      const err = new Error('Module not found in selected role roadmap');
      err.statusCode = 404;
      throw err;
    }

    // Sequential unlock enforcement
    if (loc.modIdx > 0) {
      const prevKey = `${loc.skill.name}_${loc.roadmap[loc.modIdx - 1].id}`;
      if (completedModules[prevKey] !== true) {
        const err = new Error('Complete the previous module to unlock this module.');
        err.statusCode = 403;
        err.code = 'MODULE_LOCKED';
        throw err;
      }
    }

    const prevState = moduleStates[loc.moduleKey] || {};
    if (prevState.status !== 'in_progress' && completedModules[loc.moduleKey] !== true) {
      const err = new Error('Start this module before completing its topics.');
      err.statusCode = 400;
      err.code = 'MODULE_NOT_STARTED';
      throw err;
    }

    const idxNum = Number(topicIndex);
    const totalTopics = Array.isArray(loc.mod.topics) ? loc.mod.topics.length : 0;
    if (!Number.isInteger(idxNum) || idxNum < 0 || idxNum >= totalTopics) {
      const err = new Error('Invalid topic index');
      err.statusCode = 400;
      throw err;
    }

    const updatedTopics = { ...(prevState.completedTopics || {}), [String(idxNum)]: !!completed };
    const updatedStates = {
      ...moduleStates,
      [loc.moduleKey]: {
        ...prevState,
        status: completedModules[loc.moduleKey] === true ? 'completed' : 'in_progress',
        completedTopics: updatedTopics
      }
    };

    await client.query(
      'UPDATE public.user_learning_plans SET module_states = $1, updated_at = NOW() WHERE id = $2',
      [JSON.stringify(updatedStates), row.id]
    );
    await client.query('COMMIT');

    const { annotatedWeakSkills, effectiveCompleted } = annotateSequentialModules(weakSkills, completedModules, updatedStates);
    return {
      targetRole: canonicalRole,
      moduleKey: loc.moduleKey,
      weakSkills: annotatedWeakSkills,
      progress: effectiveCompleted,
      moduleStates: updatedStates
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Updates module completion progress strictly for (userId, targetRole).
 * Enforces sequential unlocking AND module completion requirements (must be In Progress + all topics completed).
 */
async function updateRoleModuleProgress({ userId, targetRole, moduleKey, completed }) {
  const canonicalRole = resolveCanonicalRole(targetRole);
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');
    const res = await client.query(
      'SELECT id, plan_data, completed_modules, module_states FROM public.user_learning_plans WHERE user_id = $1 AND target_role = $2 FOR UPDATE',
      [userId, canonicalRole]
    );

    if (res.rows.length === 0) {
      const err = new Error('Learning plan not found for selected role');
      err.statusCode = 404;
      throw err;
    }

    const row = res.rows[0];
    const weakSkills = row.plan_data?.weakSkills || [];
    const currentProgress = row.completed_modules || {};
    const currentStates = row.module_states || {};

    const loc = findModuleLocation(weakSkills, { moduleKey });
    if (!loc) {
      const err = new Error('Invalid module key for selected target role');
      err.statusCode = 404;
      throw err;
    }

    // 1. Sequential Lock Check: previous module must be completed
    if (loc.modIdx > 0) {
      const prevKey = `${loc.skill.name}_${loc.roadmap[loc.modIdx - 1].id}`;
      if (currentProgress[prevKey] !== true) {
        const err = new Error('Complete the previous module to unlock this module.');
        err.statusCode = 403;
        err.code = 'MODULE_LOCKED';
        throw err;
      }
    }

    const updatedProgress = { ...currentProgress };
    const updatedStates = { ...currentStates };
    const modState = currentStates[loc.moduleKey] || {};

    if (completed) {
      // 2. Completion Requirements Check: must be In Progress and all topics completed
      if (modState.status !== 'in_progress' && currentProgress[loc.moduleKey] !== true) {
        const err = new Error('Start the module first before marking it completed.');
        err.statusCode = 400;
        err.code = 'REQUIREMENTS_NOT_MET';
        throw err;
      }

      const topics = Array.isArray(loc.mod.topics) ? loc.mod.topics : [];
      const completedTopics = modState.completedTopics || {};
      const missingTopics = topics.filter((_, idx) => !completedTopics[String(idx)]);
      if (missingTopics.length > 0) {
        const err = new Error(`Complete all ${topics.length} module topics before marking this module completed.`);
        err.statusCode = 400;
        err.code = 'TOPICS_INCOMPLETE';
        throw err;
      }

      updatedProgress[loc.moduleKey] = true;
      updatedStates[loc.moduleKey] = {
        ...modState,
        status: 'completed',
        completedAt: new Date().toISOString()
      };
    } else {
      // Prevent uncompleting if next module has already been started or completed
      if (loc.modIdx + 1 < loc.roadmap.length) {
        const nextKey = `${loc.skill.name}_${loc.roadmap[loc.modIdx + 1].id}`;
        if (currentProgress[nextKey] === true || currentStates[nextKey]?.status === 'in_progress') {
          const err = new Error('Cannot reopen this module while the next module is already in progress or completed.');
          err.statusCode = 409;
          err.code = 'NEXT_MODULE_ACTIVE';
          throw err;
        }
      }
      updatedProgress[loc.moduleKey] = false;
      updatedStates[loc.moduleKey] = {
        ...modState,
        status: 'in_progress'
      };
    }

    await client.query(
      'UPDATE public.user_learning_plans SET completed_modules = $1, module_states = $2, updated_at = NOW() WHERE id = $3',
      [JSON.stringify(updatedProgress), JSON.stringify(updatedStates), row.id]
    );
    await client.query('COMMIT');

    const { annotatedWeakSkills, effectiveCompleted } = annotateSequentialModules(weakSkills, updatedProgress, updatedStates);
    return {
      targetRole: canonicalRole,
      progress: effectiveCompleted,
      moduleStates: updatedStates,
      weakSkills: annotatedWeakSkills
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Validates direct URL/API access to a specific module by moduleId.
 * Rejects locked modules with 403 Forbidden.
 */
async function accessRoleModule({ userId, userEmail, requestedRole = null, moduleId }) {
  const plan = await getOrGenerateLearningPlan({ userId, userEmail, requestedRole });
  if (!plan.hasAssessmentData) {
    const err = new Error('No assessment data found');
    err.statusCode = 404;
    throw err;
  }

  const loc = findModuleLocation(plan.weakSkills, { moduleId });
  if (!loc) {
    const err = new Error('Module not found in your current role roadmap');
    err.statusCode = 404;
    throw err;
  }

  if (loc.mod.isLocked) {
    const err = new Error(loc.mod.lockReason || 'Complete the previous module to unlock this module.');
    err.statusCode = 403;
    err.code = 'MODULE_LOCKED';
    throw err;
  }

  return {
    targetRole: plan.targetRole,
    skill: loc.skill.name,
    module: loc.mod
  };
}

module.exports = {
  getOrGenerateLearningPlan,
  startRoleModule,
  updateModuleTopicProgress,
  updateRoleModuleProgress,
  accessRoleModule,
  annotateSequentialModules,
  getAvailableRoles,
  resolveCanonicalRole,
  buildRoleCompetencyMatrix,
  fetchCandidateAssessments
};
