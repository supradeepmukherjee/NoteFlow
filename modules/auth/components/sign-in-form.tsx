"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signIn } from "@/modules/auth/actions";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function SignInForm() {
    const [error, submit, pending] = useActionState(signIn, null);

    return (
        <Card className="w-full max-w-sm">
            <CardHeader>
                <CardTitle>Sign in</CardTitle>
                <CardDescription>Use your email and password to continue.</CardDescription>
            </CardHeader>
            <CardContent>
                <form action={submit}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor="email">Email</FieldLabel>
                            <Input
                                id="email"
                                name="email"
                                type="email"
                                placeholder="you@example.com"
                                required
                            />
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="password">Password</FieldLabel>
                            <Input id="password" name="password" type="password" autoComplete="current-password" required />
                        </Field>
                        <Field>
                            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                            <Button disabled={pending} type="submit" className="w-full">
                                Sign in
                            </Button>
                        </Field>
                        <p className="text-center text-xs text-muted-foreground">
                            No account yet?{" "}
                            <Link href="/auth/sign-up" className="underline underline-offset-4">
                                Sign up
                            </Link>
                        </p>
                    </FieldGroup>
                </form>
            </CardContent>
        </Card>
    );
}