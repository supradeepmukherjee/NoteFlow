"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { auth } from "@/lib/auth";

export async function signIn(_: string | null, data: FormData) {
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    try {
        await auth.api.signInEmail({ body: { email, password } });
    } catch (error) {
        if (error instanceof APIError) return "Could not sign in. Check your email and password.";
        throw error;
    }
    redirect("/dashboard");
}

export async function signUp(_: string | null, data: FormData) {
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (!name) return "Enter your name.";
    try {
        await auth.api.signUpEmail({ body: { name, email, password } });
    } catch (error) {
        if (error instanceof APIError) return "Could not create an account. Check your details or try signing in.";
        throw error;
    }
    redirect("/dashboard");
}

export async function signOut() {
    await auth.api.signOut({
        headers: await headers(),
    });

    redirect("/auth/sign-in");
}

export async function requireAuth() {
    const session = await auth.api.getSession({
        headers: await headers(),
    });

    if (!session) {
        redirect("/auth/sign-in");
    }

    return session;
}

export async function requireUnauth() {
    const session = await auth.api.getSession({
        headers: await headers(),
    });

    if (session) {
        redirect("/dashboard");
    }
}

export async function getSessionUser() {
    const session = await auth.api.getSession({
        headers: await headers(),
    });

    if (!session?.user) {
        return null;
    }

    return session.user;
}