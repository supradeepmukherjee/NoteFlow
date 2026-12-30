# NoteFlow

NoteFlow turns files, pasted text and web pages into searchable workspaces. Ask questions with citations or generate summaries, flashcards, quizzes, glossaries and study guides.

## Local setup

Use Node.js 22.12+ or Node.js 24, npm and a PostgreSQL database.

1. Copy `.env.example` to `.env`. Set `DATABASE_URL` to your development database and `BETTER_AUTH_URL` to the browser origin. Generate a unique `BETTER_AUTH_SECRET` with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
2. Set the OpenAI key and chat model for chat and study materials. Set the Pinecone key and index for retrieval. Use a document index with integrated embedding search on `chunk_text`, filterable `sourceId`, and fields for `title`, `workspaceId` and numeric `chunkIndex`. Firecrawl is required for web imports.
3. Run the following commands from the project root. The install script generates the Prisma client.

```sh
npm ci
npx prisma migrate deploy --config prisma7.config.ts
npm run dev
```

Open [NoteFlow](http://localhost:3000) and register. After changing the Prisma schema, run `npm run postinstall` to regenerate the client.

## Verification

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright launches a production server on 127.0.0.1 port 3197. To use installed Chrome instead of downloading Chromium, set `PLAYWRIGHT_CHANNEL=chrome`. The browser suite covers anonymous navigation and form validation. API tests mock the database and external services.

For a live check, use a test account and a separate database and Pinecone index. Create a workspace, add a text source and wait for it to be ready. Ask a question, open a citation and generate a quiz. Repeat on a narrow screen using the Sources, Chat and Artifacts buttons. Verify that another account cannot open the workspace. Live AI and web imports may incur charges.

## Deployment

Set the production HTTPS origin in `BETTER_AUTH_URL` and supply secrets through the hosting environment. Keep the Prisma CLI available during installation. Run migrations once per release, build with `npm run build` and serve with `npm start`. Use a Node.js host that supports streamed responses.

Each workspace accepts five sources. Uploads support TXT, Markdown, PDF and DOCX up to 5 MiB each. Enforce a request body limit at the gateway for chunked uploads. Allow multipart overhead for five files. Chat, retrieval, artifact generation and source processing each have a per-user limit of 30 requests per operation per minute per process. Use a shared rate limiter across replicas.
