export const BANNED = Object.freeze([
  /\bas an ai\b/i, /\bit'?s worth noting\b/i, /\bgreat question\b/i,
  /\blet'?s dive in\b/i, /\bi'?d recommend\b/i, /\bhowever,? it'?s important\b/i,
  /\bin today'?s\b/i, /\bi cannot\b/i, /\bgenerally speaking\b/i
]);
export function lint(output: string, {writtenAsset = false}: {writtenAsset?: boolean} = {}): string[] {
  const normalized = output.replace(/[’‘]/g,"'");
  const matches = BANNED.flatMap(pattern => normalized.match(pattern)?.[0] || []);
  if (!writtenAsset && output.trim().split(/\s+/).filter(Boolean).length >= 180) matches.push('180-word limit');
  if (/^\s{0,3}#{1,6}\s/m.test(output)) matches.push('Markdown header');
  if (/^ {4,}[-*+]\s/m.test(output)) matches.push('nested bullet list');
  return [...new Set(matches)];
}
export function correction(matches: string[]): string {
  return 'Correct the previous response once. Matched phrases or format violations: ' + JSON.stringify(matches) + '. Preserve verified facts, source references and all tool restrictions. Do not perform additional actions. Return the corrected response only.';
}
