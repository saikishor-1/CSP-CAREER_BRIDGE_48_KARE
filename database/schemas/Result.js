const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    skills: [String],
    score: { type: Number, required: true },
    totalQuestions: { type: Number, required: true },
    timeTaken: { type: Number, required: true },
    malpracticeLog: [{
        type: { type: String },
        timestamp: { type: Date },
        questionNumber: { type: Number }
    }],
    status: { type: String, enum: ['PASSED', 'FAILED', 'FLAGGED'], required: true },
    aiAnalysis: [String]
});

module.exports = mongoose.model('Result', resultSchema);
