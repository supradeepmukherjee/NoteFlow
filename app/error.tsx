"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { retry: () => void }) {
    return (
        <main className="space-y-4 p-8 text-center">
            <h1 className="text-xl font-semibold">We couldn?t load this page</h1>
            <Button onClick={retry}>Try again</Button>
        </main>
    );
}
