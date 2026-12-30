import { runStock } from "@/services/SupplierStockService";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const results = await Promise.allSettled([
    runStock("hhc"),
    ...(process.env.APNADROPSHIP_API_KEY?.trim() ? [runStock("apna")] : []),
    runStock("gelato"),
  ]);
  const failed = results.filter(
    (r) => r.status === "rejected" || r.value.failed > 0,
  ).length;
  return Response.json({ failed }, { status: failed ? 502 : 200 });
}
