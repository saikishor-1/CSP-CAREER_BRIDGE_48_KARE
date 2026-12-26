const express = require("express");
const fs = require("fs");
const path = require("path");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

const db = require("../db");

router.get("/history", protect, async (req, res) => {
    const userEmail = req.user?.email || "student@email.com";
    const userId = req.user?.id || "";
    
    try {
        // Query Neon PostgreSQL first
        try {
            const queryRes = await db.query(
                `SELECT 
                    id, user_id as "userId", date, skills, 
                    question_ids as "questionIds", question_keys as "questionKeys",
                    total_questions as "totalQuestions", attempted, correct, incorrect, unanswered,
                    percentage, is_terminated as "isTerminated", termination_reason as "terminationReason",
                    warnings, skill_breakdown as "skillBreakdown", graded_questions as "gradedQuestions",
                    grading_debug_log as "gradingDebugLog"
                 FROM public.exam_history 
                 WHERE LOWER(user_id) = LOWER($1) OR user_id = $2
                 ORDER BY date DESC`,
                [userEmail, userId]
            );
            if (queryRes.rows && queryRes.rows.length > 0) {
                return res.json(queryRes.rows);
            }
        } catch (dbErr) {
            console.warn("Neon DB query error in /history, falling back to JSON:", dbErr.message);
        }

        // Fallback to JSON file
        const dbPath = path.join(__dirname, "../../database/data/examHistory.json");
        if (!fs.existsSync(dbPath)) {
            return res.json([]);
        }
        const history = JSON.parse(fs.readFileSync(dbPath));
        const userHistory = history.filter(h => 
            (h.userId && h.userId.toLowerCase() === userEmail.toLowerCase()) ||
            h.userId === userId
        ).sort((a, b) => new Date(b.date) - new Date(a.date));
        
        res.json(userHistory);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Error fetching results" });
    }
});

// To generate feedback based on real performance instead of Claude
router.post("/feedback", protect, async (req, res) => {
    const { percentage } = req.body;
    
    let feedback = [];
    if (percentage >= 90) {
        feedback = [
            "Excellent mastery of core concepts.",
            "Ready for advanced level challenges.",
            "Keep up the perfect accuracy."
        ];
    } else if (percentage >= 75) {
        feedback = [
            "Very good understanding of the topics.",
            "Review a few minor mistakes to achieve perfection.",
            "You are well prepared for most interviews."
        ];
    } else if (percentage >= 60) {
        feedback = [
            "Good effort, but improvement is recommended.",
            "Focus on strengthening fundamentals.",
            "Practice more hands-on coding exercises."
        ];
    } else {
        feedback = [
            "Needs significant improvement.",
            "Revisit basic concepts and documentation.",
            "Take more practice tests before the real interview."
        ];
    }
    
    res.json({ feedback });
});

module.exports = router;

