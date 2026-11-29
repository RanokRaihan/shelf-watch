"use client";

import { RotateCw } from "lucide-react";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type ErrorStateProps = {
  error: unknown;
  retry: () => void;
};

// Fallback for the route `error.tsx` files. Server errors arrive without their message in production.
export function ErrorState({ error, retry }: ErrorStateProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Card role="alert">
      <CardHeader>
        <CardTitle className="text-xl">Something went wrong</CardTitle>
        <CardDescription className="text-base">
          We couldn&rsquo;t load this page. Check your connection and try again.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button className="h-12 w-full text-base" onClick={() => retry()}>
          <RotateCw data-icon="inline-start" aria-hidden="true" />
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
