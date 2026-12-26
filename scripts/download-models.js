const fs = require('fs');
const https = require('https');
const path = require('path');

const modelsUrl = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/';
const files = [
    'tiny_face_detector_model-weights_manifest.json',
    'tiny_face_detector_model-shard1',
    'face_landmark_68_model-weights_manifest.json',
    'face_landmark_68_model-shard1',
    'face_recognition_model-weights_manifest.json',
    'face_recognition_model-shard1',
    'face_recognition_model-shard2'
];

const dest = path.join(__dirname, '..', 'frontend', 'public', 'models');
if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
}

console.log('Downloading face-api models...');
files.forEach(file => {
    const fileStream = fs.createWriteStream(path.join(dest, file));
    https.get(modelsUrl + file, (response) => {
        response.pipe(fileStream);
        fileStream.on('finish', () => {
            fileStream.close();
            console.log(`Downloaded ${file}`);
        });
    });
});
