// Retired store checkout endpoint. Existing orders retain their payment history.
export function GET() {
  return Response.json({ error: "Use cash on delivery at /checkout." }, { status: 410 });
}
