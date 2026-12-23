import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Pinecone } from "@pinecone-database/pinecone";

export type ChunkMetadata = {
    workspaceId: string;
    sourceId: string;
    sourceTitle: string;
    chunkIndex: number;
    text: string;
};

export type RetrievedChunk = Omit<ChunkMetadata, "workspaceId"> & {
    id: string;
    score: number;
};

let client: Pinecone | undefined;

export function workspaceNamespace(workspaceId: string) {
    if (!workspaceId?.trim()) throw new Error("Missing workspaceId");
    return `workspace_${workspaceId}`;
}

function workspaceDocuments(workspaceId: string) {
    const apiKey = process.env.PINECONE_API_KEY;
    const name = process.env.PINECONE_INDEX;
    if (!apiKey || !name) {
        throw new Error("Set PINECONE_API_KEY and PINECONE_INDEX");
    }
    client ??= new Pinecone({ apiKey });
    return client.index({ name, namespace: workspaceNamespace(workspaceId) }).documents;
}

// A missing index or invalid schema should still surface as an error.
function missingNamespace(error: unknown) {
    return error instanceof Error &&
        /\bnamespace\b[^\n]{0,200}(?:not found|does not exist)|(?:not found|could not find) namespace\b/i.test(error.message);
}

export async function upsertSourceChunks(input: {
    workspaceId: string;
    sourceId: string;
    sourceTitle: string;
    extractedText: string;
}) {
    const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 1000,
        chunkOverlap: 150,
    });
    const chunks = await splitter.splitText(input.extractedText);
    if (!chunks.length) throw new Error("No chunks produced from source text");

    const docs = workspaceDocuments(input.workspaceId);
    const batchSize = 64;
    for (let start = 0; start < chunks.length; start += batchSize) {
        await docs.upsert({
            documents: chunks.slice(start, start + batchSize).map((text, offset) => ({
                _id: `${input.sourceId}_${start + offset}`,
                title: input.sourceTitle,
                chunk_text: text,
                workspaceId: input.workspaceId,
                sourceId: input.sourceId,
                chunkIndex: start + offset,
            })),
        });
    }
}

export async function deleteSourceVectors(workspaceId: string, sourceId: string) {
    if (!sourceId?.trim()) throw new Error("Missing sourceId");
    try {
        await workspaceDocuments(workspaceId).delete({
            filter: { sourceId: { $eq: sourceId } },
        });
    } catch (error) {
        if (!missingNamespace(error)) throw error;
    }
}

export async function deleteWorkspaceVectors(workspaceId: string) {
    try {
        await workspaceDocuments(workspaceId).delete({ deleteAll: true });
    } catch (error) {
        if (!missingNamespace(error)) throw error;
    }
}

export async function retrieveChunks(input: {
    workspaceId: string;
    sourceIds: string[];
    question: string;
}): Promise<RetrievedChunk[]> {
    if (!input.sourceIds.length || !input.question.trim()) return [];

    try {
        const response = await workspaceDocuments(input.workspaceId).search({
            topK: 4,
            scoreBy: [{ type: "embed", fields: ["chunk_text"], query: input.question }],
            filter: { sourceId: { $in: input.sourceIds } },
            includeFields: ["chunk_text", "title", "sourceId", "chunkIndex"],
        });

        const chunks: RetrievedChunk[] = [];
        for (const match of response.matches) {
            const row: Record<string, unknown> = { ...match };
            if (typeof row.chunk_text !== "string" || !row.chunk_text ||
                typeof row.sourceId !== "string" || typeof row._id !== "string" ||
                typeof row.chunkIndex !== "number") continue;
            chunks.push({
                id: row._id,
                score: typeof row._score === "number" ? row._score : 0,
                text: row.chunk_text,
                sourceId: row.sourceId,
                sourceTitle: typeof row.title === "string" ? row.title : "",
                chunkIndex: row.chunkIndex,
            });
        }
        return chunks;
    } catch (error) {
        if (missingNamespace(error)) return [];
        throw error;
    }
}
