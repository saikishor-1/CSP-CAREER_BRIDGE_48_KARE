let pipelinePromise = null;

async function getEmbeddingPipeline() {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { pipeline } = await import('@xenova/transformers');
      return await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    })();
  }
  return pipelinePromise;
}

/**
 * Generate 384-dimensional vector embedding for text
 * @param {string} text 
 * @returns {Promise<number[]>}
 */
async function embedText(text) {
  if (!text || typeof text !== 'string') {
    throw new TypeError('Text must be a non-empty string');
  }

  const cleanText = text.trim().slice(0, 2000);
  const extractor = await getEmbeddingPipeline();
  const output = await extractor(cleanText, {
    pooling: 'mean',
    normalize: true,
  });

  const embedding = Array.from(output.data);
  if (embedding.length !== 384) {
    throw new Error(`Invalid embedding length: expected 384, received ${embedding.length}`);
  }

  return embedding;
}

/**
 * Format vector array for PostgreSQL pgvector: '[0.1,0.2,...]'
 * @param {number[]} embedding 
 * @returns {string}
 */
function formatVector(embedding) {
  if (!Array.isArray(embedding) || embedding.length !== 384) {
    throw new Error('Embedding must be an array of exactly 384 numbers');
  }
  return `[${embedding.map(v => Number(v.toFixed(6))).join(',')}]`;
}

module.exports = {
  embedText,
  formatVector,
};
