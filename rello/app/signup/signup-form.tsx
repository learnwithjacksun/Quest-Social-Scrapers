"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CodeInput } from "@/components/ui/code-input";
import { ErrorNote } from "@/components/ui/error-note";
import { inputClass } from "@/components/ui/field";
import { requestCode, verifyCode } from "@/lib/auth/actions";
import { CODE_LENGTH } from "@/lib/auth/constants";
import type { Delivery } from "@/lib/auth/email";

const RESEND_COOLDOWN_S = 60;

/** Email, then the code from it. The same two steps sign up a new email and sign in an existing one. */
export function SignupForm() {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [delivery, setDelivery] = useState<Delivery>("email");
  const [error, setError] = useState<string>();
  const [cooldown, setCooldown] = useState(0);
  // changes after a wrong code, so the boxes start over with the cursor in the first one
  const [round, setRound] = useState(0);
  const [sending, startSending] = useTransition();
  const [checking, startChecking] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = () =>
    startSending(async () => {
      setError(undefined);
      const res = await requestCode(email);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEmail(res.email);
      setDelivery(res.delivery);
      setCode("");
      setRound((r) => r + 1);
      setCooldown(RESEND_COOLDOWN_S);
      setStep("code");
      if (step === "code") toast.success("New code sent");
    });

  const check = (value: string) =>
    startChecking(async () => {
      setError(undefined);
      // signing in redirects to the dashboard, so an answer that comes back is always a refusal
      const res = await verifyCode(email, value);
      setError(res.error);
      setCode("");
      setRound((r) => r + 1);
    });

  return (
    <Card className="space-y-5 p-6 sm:p-8">
      {step === "email" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div>
            <h1 className="text-2xl font-bold">Sign up or sign in</h1>
            <p className="mt-1 text-muted">
              New here or coming back, it works the same way: enter your email and we’ll send you a <span className="whitespace-nowrap">{CODE_LENGTH}-digit</span> code. No password, and no separate sign-in page.
            </p>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Email</span>
            <input
              className={inputClass}
              type="email"
              name="email"
              autoComplete="email"
              required
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {error && <ErrorNote message={error} />}
          <Button type="submit" size="lg" className="w-full" busy={sending}>
            Email me a code
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === CODE_LENGTH && !checking) check(code);
          }}
        >
          <div>
            <h1 className="text-2xl font-bold">Check your email</h1>
            <p className="mt-1 text-muted">
              {delivery === "terminal" ? (
                "Development mode: there is no email service set up, so the code is in the terminal running the app."
              ) : (
                <>
                  We sent a code to <b className="break-all text-ink">{email}</b>. It works for 10 minutes.
                </>
              )}
            </p>
          </div>
          <CodeInput
            key={round}
            value={code}
            onChange={setCode}
            onComplete={(c) => !checking && check(c)}
            invalid={!!error}
          />
          {error && <ErrorNote message={error} />}
          <Button type="submit" size="lg" className="w-full" busy={checking} disabled={code.length !== CODE_LENGTH}>
            Continue
          </Button>
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" disabled={cooldown > 0 || sending} onClick={send}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setStep("email");
                setCode("");
                setError(undefined);
              }}
            >
              Use another email
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
