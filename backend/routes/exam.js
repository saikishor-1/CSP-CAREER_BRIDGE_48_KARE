const express = require("express");
const fs = require("fs");
const path = require("path");
const { generateQuestions, normalizeQuestionText } = require("../services/examService");
const { protect } = require("../middleware/authMiddleware");
const { createStagedExam, startExam, submitExamSession } = require("../services/examLifecycleService");

const router = express.Router();

router.post("/generate", protect, async (req, res) => {
    const { skills, targetRole, role, customQuestionsPerSkill } = req.body;
    const userId = req.user?.id || req.user?.email || "student@email.com";
    const userEmail = req.user?.email || "student@email.com";
    if (!skills || !Array.isArray(skills)) {
        return res.status(400).json({ message: "Skills array is required" });
    }

    try {
        const result = await generateQuestions(skills, userId, targetRole || role, customQuestionsPerSkill);
        const questions = Array.isArray(result) ? result : (result.questions || []);

        // Server-side stage the genuine generated exam
        let examReferenceId = null;
        try {
            examReferenceId = await createStagedExam(req.user.id, userEmail, questions, skills);
        } catch (stageErr) {
            if (stageErr.statusCode === 409) {
                return res.status(409).json({ message: stageErr.message });
            }
            console.warn("Exam staging warning:", stageErr.message);
        }

        if (Array.isArray(result)) {
            res.json({ examReferenceId, questions: result, detectedSkills: skills, evaluatedSkills: skills });
        } else {
            res.json({ examReferenceId, ...result });
        }
    } catch (err) {
        console.error("Error in /generate:", err);
        res.status(500).json({ message: err.message || "Error generating questions", error: err.message });
    }
});

router.post("/start", protect, async (req, res) => {
    const { examReferenceId } = req.body;
    const userId = req.user?.id;
    const userEmail = req.user?.email || "";

    if (!examReferenceId) {
        return res.status(400).json({ message: "examReferenceId is required to start the assessment" });
    }

    try {
        const startResult = await startExam(userId, userEmail, examReferenceId);
        res.json(startResult);
    } catch (err) {
        console.error("Error in /start:", err.message);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

router.post("/diagnostic", protect, async (req, res) => {
    const { skill, requiredCount } = req.body;
    const userId = req.user?.email || "student@email.com";
    if (!skill) {
        return res.status(400).json({ message: "Skill parameter is required" });
    }

    try {
        const result = await generateQuestions([{ name: skill }], userId, null, requiredCount || 5);
        res.json({
            success: true,
            diagnostic: result.perSkillMetrics ? Object.values(result.perSkillMetrics)[0] : result
        });
    } catch (err) {
        console.error("Error in /diagnostic:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

const evaluateAnswerMatch = (clientQ, rawStudentAns) => {
  if (!rawStudentAns && rawStudentAns !== 0) return false;

  const targetCorrectKey = String(clientQ.correctAnswer || clientQ.correct || clientQ.ans || "").trim().toUpperCase();
  if (!targetCorrectKey) return false;

  const rawAnsStr = String(rawStudentAns).trim();
  const rawAnsUpper = rawAnsStr.toUpperCase();

  // 1. Direct letter key match ('A', 'B', 'C', 'D')
  if (['A', 'B', 'C', 'D'].includes(rawAnsUpper)) {
    if (rawAnsUpper === targetCorrectKey) return true;
  }

  // 2. Prefix match like "A) Option text" or "A. Option text"
  const prefixMatch = rawAnsUpper.match(/^([A-D])[\):\.\s]/);
  if (prefixMatch && prefixMatch[1] === targetCorrectKey) return true;

  // 3. Option value text match
  if (clientQ.options && typeof clientQ.options === "object") {
    const correctOptionText = String(clientQ.options[targetCorrectKey] || "").trim().toLowerCase();
    const studentAnsText = rawAnsStr.toLowerCase();

    if (correctOptionText && studentAnsText === correctOptionText) return true;

    for (const [key, val] of Object.entries(clientQ.options)) {
      if (String(val).trim().toLowerCase() === studentAnsText) {
        if (key.toUpperCase() === targetCorrectKey) return true;
      }
    }
  }

  return false;
};

router.post("/submit", protect, async (req, res) => {
    const { answers, questions, warnings, isTerminated, reason, skills, examReferenceId } = req.body;
    const userId = req.user?.id || req.user?.email || "student@email.com";

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
        return res.status(400).json({ message: "Questions array is required for submission." });
    }

    try {
        let correctCount = 0;
        let incorrectCount = 0;
        let unansweredCount = 0;
        let skillBreakdown = {};
        
        const totalQuestions = questions.length;

        // Initialize skill breakdown
        if (skills && Array.isArray(skills)) {
            skills.forEach(s => {
                const sName = typeof s === "object" ? (s.name || String(s)) : String(s);
                skillBreakdown[sName] = { total: 0, correct: 0, percentage: 0 };
            });
        }
        
        const gradedQuestions = [];
        const questionIds = [];
        const questionKeys = [];
        const gradingDebugLog = [];
        
        // Grade each question directly against its stored correctAnswer from the delivered question object
        questions.forEach((clientQ, index) => {
            const studentAns = (answers && typeof answers === "object")
                ? (answers[index] !== undefined ? answers[index] : (answers[clientQ.questionId] !== undefined ? answers[clientQ.questionId] : answers[clientQ.id]))
                : null;
            
            const skill = clientQ.skillName || clientQ.skill || "General";
            
            if (!skillBreakdown[skill]) {
                skillBreakdown[skill] = { total: 0, correct: 0, percentage: 0 };
            }
            skillBreakdown[skill].total += 1;

            const targetCorrectKey = String(clientQ.correctAnswer || clientQ.correct || clientQ.ans || "").trim().toUpperCase();
            const isCorrect = evaluateAnswerMatch(clientQ, studentAns);

            if (!studentAns && studentAns !== 0) {
                unansweredCount++;
            } else if (isCorrect) {
                correctCount++;
                skillBreakdown[skill].correct += 1;
            } else {
                incorrectCount++;
            }
            
            const qId = clientQ.questionId || clientQ.id || `q_${index}`;
            const qKey = clientQ.questionKey || normalizeQuestionText(clientQ.question);

            questionIds.push(qId);
            questionKeys.push(qKey);

            const debugRecord = {
                questionId: qId,
                selectedAnswer: studentAns || null,
                correctAnswer: targetCorrectKey,
                isCorrect: isCorrect,
                questionSource: clientQ.source || "Delivered Question Object"
            };
            gradingDebugLog.push(debugRecord);

            gradedQuestions.push({
                questionId: qId,
                questionKey: qKey,
                question: clientQ.question,
                skill: skill,
                domain: clientQ.domain || "General",
                subDomain: clientQ.subDomain || "General",
                options: clientQ.options,
                selectedAnswer: studentAns || null,
                correctAnswer: targetCorrectKey,
                isCorrect: isCorrect,
                source: clientQ.source || "Delivered Question Object",
                debug: debugRecord
            });
        });
        
        const percentage = totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 100);
        
        // Calculate percentages per skill
        Object.keys(skillBreakdown).forEach(s => {
            const sb = skillBreakdown[s];
            sb.percentage = sb.total === 0 ? 0 : Math.round((sb.correct / sb.total) * 100);
        });

        const examRecord = {
            id: "EXAM_" + Date.now(),
            userId,
            date: new Date().toISOString(),
            skills,
            questionIds,
            questionKeys,
            totalQuestions,
            attempted: totalQuestions - unansweredCount,
            correct: correctCount,
            incorrect: incorrectCount,
            unanswered: unansweredCount,
            percentage: isTerminated ? 0 : percentage,
            isTerminated,
            terminationReason: reason || null,
            warnings: warnings || [],
            skillBreakdown,
            gradedQuestions,
            gradingDebugLog
        };

        // 1. Save to Neon PostgreSQL
        try {
            const db = require('../db');
            await db.query(`
                INSERT INTO public.exam_history (
                    id, user_id, date, skills, question_ids, question_keys,
                    total_questions, attempted, correct, incorrect, unanswered,
                    percentage, is_terminated, termination_reason, warnings,
                    skill_breakdown, graded_questions, grading_debug_log
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
                ON CONFLICT (id) DO NOTHING
            `, [
                examRecord.id,
                examRecord.userId,
                new Date(examRecord.date),
                JSON.stringify(examRecord.skills),
                JSON.stringify(examRecord.questionIds),
                JSON.stringify(examRecord.questionKeys),
                examRecord.totalQuestions,
                examRecord.attempted,
                examRecord.correct,
                examRecord.incorrect,
                examRecord.unanswered,
                examRecord.percentage,
                examRecord.isTerminated,
                examRecord.terminationReason,
                JSON.stringify(examRecord.warnings),
                JSON.stringify(examRecord.skillBreakdown),
                JSON.stringify(examRecord.gradedQuestions),
                JSON.stringify(examRecord.gradingDebugLog)
            ]);

            // Save violations to Neon PostgreSQL
            if (Array.isArray(examRecord.warnings) && examRecord.warnings.length > 0) {
                for (let i = 0; i < examRecord.warnings.length; i++) {
                    const w = examRecord.warnings[i];
                    const wType = w.type || String(w);
                    const wTime = w.timestamp ? new Date(w.timestamp) : new Date(examRecord.date);
                    const wConfidence = typeof w.confidence === 'number' ? w.confidence : null;
                    const wLabel = w.label || wType;

                    await db.query(`
                        INSERT INTO public.violations (exam_id, user_id, type, timestamp, confidence, warning_number, label)
                        VALUES ($1, $2, $3, $4, $5, $6, $7)
                    `, [examRecord.id, examRecord.userId, wType, wTime, wConfidence, i + 1, wLabel]);
                }
            }
        } catch (dbErr) {
            console.warn("Neon DB exam submit insertion error, keeping JSON store:", dbErr.message);
        }

        // 2. Save to JSON file as reliable backup
        const dbPath = path.join(__dirname, "../../database/data/examHistory.json");
        let history = [];
        if (fs.existsSync(dbPath)) {
            history = JSON.parse(fs.readFileSync(dbPath));
        }
        history.push(examRecord);
        fs.writeFileSync(dbPath, JSON.stringify(history, null, 2));

        // 3. Mark active exam session as submitted or terminated authoritatively
        try {
            await submitExamSession(req.user?.id, req.user?.email, examReferenceId, isTerminated);
        } catch (sessionErr) {
            console.warn("Active exam session state transition warning:", sessionErr.message);
        }

        res.json({ success: true, result: examRecord });
    } catch (err) {
        console.error("Error submitting exam:", err);
        res.status(500).json({ message: "Error submitting exam", error: err.message });
    }
});

module.exports = router;
