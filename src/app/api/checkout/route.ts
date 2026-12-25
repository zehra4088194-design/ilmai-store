// Retired store checkout endpoint. Existing orders retain their payment history.
export function POST() {
  return Response.json({ error: "Use cash on delivery at /checkout." }, { status: 410 });
}
