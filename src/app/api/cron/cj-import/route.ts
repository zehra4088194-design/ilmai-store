import { processBatch } from "@/services/CJImport";
export const maxDuration = 100;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  try {
    if (process.env.CJ_API_KEY?.trim()) await processBatch();
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 500 });
  }
}
