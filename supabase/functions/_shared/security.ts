export function normalizePseudo(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_\-]/g, "")
    .slice(0, 24);
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function parseIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (!xff) return "0.0.0.0";
  return xff.split(",")[0].trim() || "0.0.0.0";
}

export function computeSpamScore(reasoning: string): number {
  let score = 0;
  const trimmed = reasoning.trim();

  if (trimmed.length < 120) score += 1;
  if ((trimmed.match(/[!?]{3,}/g) ?? []).length > 0) score += 1;
  if ((trimmed.match(/(.)\1{5,}/g) ?? []).length > 0) score += 1;

  return score;
}

