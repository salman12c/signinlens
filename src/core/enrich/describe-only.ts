/**
 * Microsoft's error descriptions mix what happened with what to do about it ("Contact your
 * admin", "Open a support ticket"). SignInLens only describes, so the sentences that instruct, or
 * that point to an article, are left out of what it quotes.
 */
const STARTS =
  /^["'(]*(please|contact|try|retry|ask|make sure|ensure|see|check|open|sign (in|out) (to|and)|use|refer|correct the|fix|provide|create|enable|have the user|have user|as a resolution|or, sign-in was|under |also, prior|otherwise, please|to (learn|determine|add|avoid|redeem|sign)|for (more|further|additional)|if (you|this user|this is|it continues|the app supports))\b/i;
const CONTAINS =
  /\bplease\b|\b(contact|ask) (your|the|with|an?)\b|\bshould\b|\bmake sure\b|\btry again\b|https?:\/\/|\bmalicious\b|\bcompromised?\b|\b(must|needs? to) be added\b|\bmust (move|refresh)\b|\byou (can|might need)\b/i;

/** The describing sentences of `text`, or null when nothing is left. */
export function describeOnly(text: string): { text: string | null; shortened: boolean } {
  const sentences = text.split(/(?<=[.!?])\s+(?=["'[(]?[A-Z])/);
  const kept = sentences.filter((s) => !STARTS.test(s) && !CONTAINS.test(s));
  return {
    text: kept.length ? kept.join(' ') : null,
    shortened: kept.length < sentences.length,
  };
}
