import { EmailVerificationForm } from "@/components/manage/email-verification-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getEmailVerification } from "@/lib/auth/email-verification";
import { getSession, hasManagerAccess } from "@/lib/auth/session";

// Stays on every manager tab until the email is verified. Reads the session without guarding
// (pages guard themselves), so render it inside Suspense (cacheComponents).
export async function EmailVerificationCard() {
  const auth = await getSession();
  if (!auth || !hasManagerAccess(auth)) return null;
  const verification = await getEmailVerification(auth.user.id);
  if (!verification) return null;

  const { email, hasActiveCode } = verification;
  return (
    <Card className="print:hidden">
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>{email ? "Verify your email" : "Add your email"}</h2>
        </CardTitle>
        <CardDescription className="text-base wrap-anywhere">
          {!email
            ? "We'll send a code to make sure it's yours."
            : hasActiveCode
              ? `Enter the code we sent to ${email}. It works for 15 minutes.`
              : `We'll send a code to ${email} to make sure it's yours.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmailVerificationForm email={email} hasActiveCode={hasActiveCode} />
      </CardContent>
    </Card>
  );
}
