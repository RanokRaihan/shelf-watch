import { isCronRequest } from "@/lib/core/cron-secret";
import { sendDuePullTexts } from "@/lib/sms/pull-texts";

// Called every 15 minutes by a cron (docs/setup/sms.md). Returns counts only, never names or phones.
export async function GET(request: Request) {
  if (!isCronRequest(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json(await sendDuePullTexts(new Date()));
}
