"use client";

import { useState } from "react";

import { JoinForm } from "@/components/auth/join-form";
import { NewPhonePinReset } from "@/components/auth/new-phone-pin-reset";
import { RejoinForm } from "@/components/auth/rejoin-form";
import { Button } from "@/components/ui/button";

type Mode = "join" | "login" | "forgot";

function ModeLink({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <Button
      type="button"
      variant="link"
      className="h-auto p-0 text-base font-medium text-foreground underline underline-offset-4"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

// Switches the join page between joining (new member), logging in (existing member) and Forgot PIN.
export function JoinPanel({ token, storeName }: { token: string; storeName: string }) {
  const [mode, setMode] = useState<Mode>("join");

  const { title, description } = {
    join: {
      title: `Join ${storeName}`,
      description: "A manager or moderator will approve you before you can start.",
    },
    login: {
      title: `Log in to ${storeName}`,
      description: "Already a member? Use your username and PIN.",
    },
    forgot: {
      title: "Reset your PIN",
      description: "Choose a new PIN. It works once a manager or moderator approves it.",
    },
  }[mode];

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="text-base text-muted-foreground">{description}</p>
      </div>
      {mode === "join" && <JoinForm token={token} />}
      {mode === "login" && <RejoinForm token={token} />}
      {mode === "forgot" && <NewPhonePinReset token={token} />}
      <div className="flex flex-col gap-3 text-center text-base text-muted-foreground">
        {mode === "login" && (
          <p>
            <ModeLink onClick={() => setMode("forgot")}>Forgot PIN?</ModeLink>
          </p>
        )}
        <p>
          {{ join: "Already a member?", login: "New to this store?", forgot: "Remember your PIN?" }[mode]}{" "}
          <ModeLink onClick={() => setMode(mode === "login" ? "join" : "login")}>
            {mode === "login" ? "Join instead" : "Log in"}
          </ModeLink>
        </p>
      </div>
    </>
  );
}
