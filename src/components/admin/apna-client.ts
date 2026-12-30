export async function apnaAction<T>(
  input: Record<string, unknown>,
): Promise<T> {
  const response = await fetch("/api/admin/apna", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-store-action": "apna" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(55000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Error(
      data?.error || "Could not verify the result. Refresh before retrying.",
    );
  return data;
}
