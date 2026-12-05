"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { type LoginRequest, type RegisterRequest, loginRequestSchema, registerRequestSchema } from "@nexus/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ApiError } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-destructive">{message}</p> : null;
}

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/workspaces";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginRequest>({ resolver: zodResolver(loginRequestSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await endpoints.auth.login(values);
      await qc.invalidateQueries();
      router.replace(safeNext(params.get("next")));
    } catch (e) {
      setError(e instanceof ApiError ? (e.status === 429 ? "Too many attempts. Wait a few minutes and try again." : e.message) : "Could not sign in.");
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sign in</CardTitle>
        <CardDescription>Access your team&apos;s workspaces.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" aria-invalid={!!form.formState.errors.email} {...form.register("email")} />
            <FieldError message={form.formState.errors.email?.message} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!form.formState.errors.password} {...form.register("password")} />
            <FieldError message={form.formState.errors.password?.message} />
          </div>
          {error ? <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</p> : null}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? <Loader2 className="animate-spin" /> : null} Sign in
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            New to Nexus IQ?{" "}
            <Link href="/register" className="text-primary hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<RegisterRequest>({
    resolver: zodResolver(registerRequestSchema),
    defaultValues: { email: "", password: "", displayName: "", organizationName: "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await endpoints.auth.register(values);
      await qc.invalidateQueries();
      router.replace("/workspaces");
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.length) {
        const fields: (keyof RegisterRequest)[] = ["email", "password", "displayName", "organizationName"];
        for (const fe of e.fieldErrors) {
          const key = fields.find((f) => f === fe.path);
          if (key) form.setError(key, { message: fe.message });
        }
      }
      setError(e instanceof ApiError ? e.message : "Could not create the account.");
    }
  });

  const field = (name: keyof RegisterRequest, label: string, type = "text", autoComplete?: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} type={type} autoComplete={autoComplete} aria-invalid={!!form.formState.errors[name]} {...form.register(name)} />
      <FieldError message={form.formState.errors[name]?.message} />
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Create your workspace</CardTitle>
        <CardDescription>An organization and a first workspace are created for you.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {field("displayName", "Your name", "text", "name")}
          {field("organizationName", "Organization / team", "text", "organization")}
          {field("email", "Email", "email", "email")}
          {field("password", "Password (12+ characters)", "password", "new-password")}
          {error ? <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</p> : null}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? <Loader2 className="animate-spin" /> : null} Create account
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
