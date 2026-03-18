// src/rag/ingestDocs.js
// One-time script: reads docs/, chunks them, embeds them, and upserts to Pinecone.
//
// Run with: npm run ingest
//
// WHAT THIS DOES:
//   1. Reads all .txt and .pdf files from the /docs folder
//   2. Splits them into overlapping chunks (chunking prevents hitting token limits
//      and allows pinpointing the exact relevant section)
//   3. Embeds each chunk using the configured embedding model
//   4. Stores all chunks + their embedding vectors in Pinecone
//
// You only need to re-run this when your documentation changes.
//
// CHUNK SIZE EXPLAINED:
//   chunkSize: 500 chars ≈ ~100 tokens — enough context per chunk to be meaningful
//   chunkOverlap: 100 chars — overlap prevents answers being split across chunk boundaries

import dotenv from "dotenv";
dotenv.config();

import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { getEmbeddings } from "./embeddings.js";

const DOCS_PATH = "./docs";

/**
 * Loads all .txt and .pdf files from DOCS_PATH into LangChain Document objects.
 */
async function loadDocuments() {
  if (!fs.existsSync(DOCS_PATH)) {
    throw new Error(`Docs folder not found at: ${DOCS_PATH}. Create it and add your .txt or .pdf files.`);
  }

  const files = fs.readdirSync(DOCS_PATH).filter(
    (f) => f.endsWith(".txt") || f.endsWith(".pdf")
  );

  if (files.length === 0) {
    throw new Error(`No .txt or .pdf files found in ${DOCS_PATH}`);
  }

  const documents = [];

  for (const file of files) {
    const filePath = path.join(DOCS_PATH, file);
    console.log(`  Loading: ${file}`);

    if (file.endsWith(".txt")) {
      const text = fs.readFileSync(filePath, "utf8");
      documents.push(new Document({ pageContent: text, metadata: { source: file } }));
    }

    if (file.endsWith(".pdf")) {
      const buffer = fs.readFileSync(filePath);
      const pdfData = await pdfParse(buffer);
      documents.push(new Document({ pageContent: pdfData.text, metadata: { source: file } }));
    }
  }

  return documents;
}

async function ingest() {
  console.log("\n🏦 Banking Helpdesk — Document Ingestion\n");

  // Step 1: Load raw documents
  console.log("Step 1: Loading documents from /docs...");
  const rawDocs = await loadDocuments();
  console.log(`  ✓ Loaded ${rawDocs.length} document(s)\n`);

  // Step 2: Split into chunks
  console.log("Step 2: Splitting into chunks...");
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500,
    chunkOverlap: 100,
  });
  const chunks = await splitter.splitDocuments(rawDocs);
  console.log(`  ✓ Created ${chunks.length} chunks\n`);

  // Step 3: Connect to Pinecone
  console.log("Step 3: Connecting to Pinecone...");
  const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
  const index = pinecone.Index(process.env.PINECONE_INDEX);
  console.log(`  ✓ Connected to index: ${process.env.PINECONE_INDEX}\n`);

  // Step 4: Embed and upsert
  console.log("Step 4: Embedding chunks and upserting to Pinecone...");
  console.log("  (This may take a minute depending on document count)\n");
  const embeddings = getEmbeddings();
  await PineconeStore.fromDocuments(chunks, embeddings, { pineconeIndex: index });

  console.log("  ✓ All chunks embedded and stored in Pinecone\n");
  console.log("🎉 Ingestion complete! Your knowledge base is ready.\n");
}

ingest().catch((err) => {
  console.error("\n❌ Ingestion failed:", err.message);
  process.exit(1);
});
