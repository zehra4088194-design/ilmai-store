import { stockCJ } from "@/services/CJCatalog";
export const maxDuration = 120;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  if (!process.env.CJ_API_KEY?.trim())
    return new Response(null, { status: 204 });
  try {
    const report = await stockCJ();
    return Response.json(report, {
      status: "failed" in report && report.failed ? 502 : 200,
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
