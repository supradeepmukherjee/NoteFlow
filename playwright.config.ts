import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3197";

export default defineConfig({
    testDir: "./e2e",
    use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL },
    webServer: {
        command: "npm run start -- --hostname 127.0.0.1 --port 3197",
        url: baseURL + "/auth/sign-in",
        env: { BETTER_AUTH_URL: baseURL },
    },
});
