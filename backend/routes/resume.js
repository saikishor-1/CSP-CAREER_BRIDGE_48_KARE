const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { protect } = require('../middleware/authMiddleware');
const {
    extractTextFromResume,
    extractRelevantSkillsOnly
} = require('../services/resumeExtractionService');

const router = express.Router();

const upload = multer({
    dest: path.join(__dirname, '../uploads'),
    limits: { fileSize: 10 * 1024 * 1024 } // 10 MB safety limit
});

router.post('/upload', protect, (req, res, next) => {
    upload.single('resume')(req, res, (err) => {
        if (err) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({ message: 'Resume file exceeds the 10 MB size limit.' });
            }
            return res.status(400).json({ message: err.message || 'File upload failed.' });
        }
        next();
    });
}, async (req, res) => {
    const uploadedFilePath = req.file?.path;

    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const dataBuffer = fs.readFileSync(uploadedFilePath);
        if (!dataBuffer || dataBuffer.length === 0) {
            return res.status(400).json({ message: 'Uploaded resume file is empty.' });
        }

        // Extract text from PDF (native selectable + automatic OCR fallback for scanned/mixed pages) or DOCX
        const extraction = await extractTextFromResume(dataBuffer, req.file);
        const text = extraction?.text || '';

        if (text.trim().length < 20) {
            return res.status(400).json({
                message: 'No readable text could be extracted from this resume. Please upload a clearer PDF or Word document.'
            });
        }

        // Skills-only extraction: excludes PII, education, hobbies, strengths, declarations, and ordinary prose words
        const skills = await extractRelevantSkillsOnly(text);
        if (skills.length === 0) {
            return res.status(400).json({
                message: 'No supported technical or professional skills were detected in the resume.'
            });
        }

        res.json({ skills });
    } catch (err) {
        console.error('Resume upload processing error:', err.message);
        const status = err.statusCode || 500;
        res.status(status).json({
            message: status < 500 ? err.message : 'Error processing resume'
        });
    } finally {
        if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
            fs.unlink(uploadedFilePath, () => {});
        }
    }
});

module.exports = router;
