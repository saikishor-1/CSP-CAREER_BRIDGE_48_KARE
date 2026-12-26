const db = require('../db');
const { embedText, formatVector } = require('./embeddingService');
const crypto = require('crypto');

/**
 * Retrieve relevant document chunks strictly enforcing permissions and exclusion rules.
 * Unapproved or deleted documents are filtered out before ranking.
 * Students cannot access admin-only documents.
 * 
 * @param {string} queryText 
 * @param {string} userRole - 'student' or 'admin'
 * @param {number} topK 
 * @returns {Promise<Array>}
 */
async function retrieveContext(queryText, userRole = 'student', topK = 4, options = {}) {
  if (!queryText || typeof queryText !== 'string') return [];

  const { categories = null, minSimilarity = null } = options;
  const embedding = await embedText(queryText);
  const vectorStr = formatVector(embedding);

  const params = [vectorStr, userRole, topK];
  let categoryClause = '';
  if (Array.isArray(categories) && categories.length > 0) {
    params.push(categories);
    categoryClause = `AND d.category = ANY($${params.length})`;
  }

  let thresholdClause = '';
  if (typeof minSimilarity === 'number' && !Number.isNaN(minSimilarity)) {
    params.push(minSimilarity);
    thresholdClause = `AND (1 - (c.embedding <=> $1::vector)) >= $${params.length}`;
  }

  const query = `
    SELECT 
        c.id AS chunk_id,
        c.document_id,
        c.chunk_index,
        c.content,
        c.metadata,
        d.title AS document_title,
        d.category,
        d.access_role,
        1 - (c.embedding <=> $1::vector) AS similarity
    FROM public.rag_chunks c
    JOIN public.rag_documents d ON c.document_id = d.id
    WHERE 
        d.is_approved = true
        AND d.is_deleted = false
        AND (
            d.access_role = 'student'
            OR (d.access_role = 'admin' AND $2 = 'admin')
        )
        ${categoryClause}
        ${thresholdClause}
    ORDER BY c.embedding <=> $1::vector
    LIMIT $3;
  `;

  const result = await db.query(query, params);
  return result.rows.map(row => ({
    chunkId: row.chunk_id,
    documentId: row.document_id,
    chunkIndex: row.chunk_index,
    content: row.content,
    title: row.document_title,
    category: row.category,
    similarity: parseFloat(row.similarity),
    metadata: row.metadata
  }));
}

/**
 * Ingest a verified document and its chunks into the RAG database.
 */
async function ingestDocument({ id, title, category, accessRole = 'student', isApproved = true, content, metadata = {} }) {
  const docId = id || 'doc_' + crypto.randomUUID();

  // Simple chunking by paragraph / character length (~500 chars per chunk with 50 char overlap)
  const chunks = chunkText(content, 600, 100);

  // Use a transaction
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`
      INSERT INTO public.rag_documents (id, title, category, access_role, is_approved, is_deleted, metadata, updated_at)
      VALUES ($1, $2, $3, $4, $5, false, $6, NOW())
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        category = EXCLUDED.category,
        access_role = EXCLUDED.access_role,
        is_approved = EXCLUDED.is_approved,
        is_deleted = false,
        metadata = EXCLUDED.metadata,
        updated_at = NOW();
    `, [docId, title, category, accessRole, isApproved, JSON.stringify(metadata)]);

    // Delete existing chunks for this document
    await client.query('DELETE FROM public.rag_chunks WHERE document_id = $1', [docId]);

    // Insert new chunks
    for (let i = 0; i < chunks.length; i++) {
      const chunkTextContent = chunks[i];
      const embedding = await embedText(chunkTextContent);
      const vectorStr = formatVector(embedding);
      const chunkId = `chunk_${docId}_${i}`;

      await client.query(`
        INSERT INTO public.rag_chunks (id, document_id, chunk_index, content, metadata, embedding)
        VALUES ($1, $2, $3, $4, $5, $6::vector)
      `, [chunkId, docId, i, chunkTextContent, JSON.stringify({ ...metadata, chunkIndex: i }), vectorStr]);
    }

    await client.query('COMMIT');
    return { success: true, documentId: docId, totalChunks: chunks.length };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Soft-delete a document (immediately unretrievable)
 */
async function softDeleteDocument(docId) {
  const res = await db.query(
    'UPDATE public.rag_documents SET is_deleted = true, updated_at = NOW() WHERE id = $1',
    [docId]
  );
  return res.rowCount > 0;
}

/**
 * Helper text chunker
 */
function chunkText(text, maxChars = 600, overlap = 100) {
  if (!text) return [];
  const paragraphs = text.split(/\n\s*\n/);
  const chunks = [];
  let current = '';

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if ((current + '\n\n' + trimmed).length > maxChars && current.length > 0) {
      chunks.push(current.trim());
      // carry over overlap
      const words = current.split(' ');
      const overlapText = words.slice(-Math.floor(overlap / 10)).join(' ');
      current = overlapText + '\n\n' + trimmed;
    } else {
      current = current ? current + '\n\n' + trimmed : trimmed;
    }
  }

  if (current.trim().length > 0) {
    chunks.push(current.trim());
  }

  return chunks;
}

module.exports = {
  retrieveContext,
  ingestDocument,
  softDeleteDocument,
  chunkText
};
