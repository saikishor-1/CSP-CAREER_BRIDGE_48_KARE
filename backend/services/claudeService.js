const Anthropic = require('@anthropic-ai/sdk');

// We can mock this if API key is not present or invalid
const getClient = () => {
    if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'mock_key') {
        return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    }
    return null;
};

const extractSkills = async (text) => {
    const client = getClient();
    if (!client) {
        const examService = require('./examService');
        const res = await examService.extractSkills(text);
        return res.map(s => s.name);
    }

    try {
        const response = await client.messages.create({
            model: 'claude-3-5-sonnet-20240620',
            max_tokens: 1000,
            system: "You are an expert HR assistant. Extract a structured list of technical skills, tools, and technologies from this resume. Return JSON ONLY: { \"skills\": [\"skill1\", \"skill2\"] }",
            messages: [{ role: 'user', content: text }]
        });
        
        let jsonStr = response.content[0].text;
        jsonStr = jsonStr.replace(/```json\n?/, '').replace(/```/, '');
        return JSON.parse(jsonStr).skills;
    } catch (error) {
        console.error('Claude API Error:', error);
        const examService = require('./examService');
        const res = await examService.extractSkills(text);
        return res.map(s => s.name);
    }
};

const generateQuestions = async (skills) => {
    const client = getClient();
    if (!client) {
        const examService = require('./examService');
        const res = await examService.generateQuestions(skills);
        return res.questions || [];
    }

    try {
        const response = await client.messages.create({
            model: 'claude-3-5-sonnet-20240620',
            max_tokens: 2500,
            system: "You are an expert technical interviewer. Generate multiple-choice questions to assess expertise in the provided skills. Each question must have strict metadata: questionId, skillId, skillName, domain, subDomain, difficulty, questionType, question, options (A/B/C/D), and correctAnswer. Return JSON ONLY as an array.",
            messages: [{ role: 'user', content: `Skills: ${skills.join(', ')}` }]
        });

        let jsonStr = response.content[0].text;
        jsonStr = jsonStr.replace(/```json\n?/, '').replace(/```/, '');
        return JSON.parse(jsonStr);
    } catch (error) {
        console.error('Claude API Error:', error);
        const examService = require('./examService');
        const res = await examService.generateQuestions(skills);
        return res.questions || [];
    }
};

const generateFeedback = async (wrongAnswers, skills) => {
    const client = getClient();
    if (!client) {
        return [
            "Practice core algorithmic patterns and data structure implementations.",
            "Review framework lifecycle hooks, asynchronous state management, and edge cases.",
            "Build real-world production projects emphasizing system optimization and test coverage."
        ];
    }

    try {
        const response = await client.messages.create({
            model: 'claude-3-5-sonnet-20240620',
            max_tokens: 1000,
            system: "Based on the list of wrong answers provided, give a exactly 3-point improvement suggestion for a developer skilled in the provided skills. Return JSON ONLY as an array of strings: [\"Point 1\", \"Point 2\", \"Point 3\"]",
            messages: [{ role: 'user', content: `Skills: ${skills.join(', ')}\nWrong Answers: ${JSON.stringify(wrongAnswers)}` }]
        });

        let jsonStr = response.content[0].text;
        jsonStr = jsonStr.replace(/```json\n?/, '').replace(/```/, '');
        return JSON.parse(jsonStr);
    } catch (error) {
        console.error('Claude API Error:', error);
        return ["Error generating feedback."];
    }
};

const generateQuestionsForSkill = async (skillName, neededCount = 1, existingQuestions = [], retryAttempt = 1) => {
    const client = getClient();
    if (!client) {
        const examService = require('./examService');
        return examService.generateLocalDynamicExactSkillQuestions(skillName, neededCount, existingQuestions, retryAttempt);
    }

    try {
        const response = await client.messages.create({
            model: 'claude-3-5-sonnet-20240620',
            max_tokens: 1500,
            system: `You are an expert technical interviewer. Generate strictly authentic, exact-skill multiple choice questions for '${skillName}'. Do NOT use template placeholders like \${skill} or {skill}. The questions MUST genuinely test real concepts, APIs, syntax, or architecture patterns of '${skillName}'. Return JSON ONLY as an array of objects with fields: questionId, skillId, skillName, domain, subDomain, difficulty, questionType, question, options (object with keys A,B,C,D), correctAnswer (A, B, C, or D).`,
            messages: [{
                role: 'user',
                content: `Generate ${neededCount} unique, authentic questions for exact skill: '${skillName}'. Do not duplicate these existing questions: ${existingQuestions.map(q => q.question).join('; ')}`
            }]
        });

        let jsonStr = response.content[0].text;
        jsonStr = jsonStr.replace(/```json\n?/, '').replace(/```/, '');
        return JSON.parse(jsonStr);
    } catch (error) {
        console.error('Claude API Error for skill generation:', error);
        const examService = require('./examService');
        return examService.generateLocalDynamicExactSkillQuestions(skillName, neededCount, existingQuestions, retryAttempt);
    }
};

module.exports = { extractSkills, generateQuestions, generateQuestionsForSkill, generateFeedback };
