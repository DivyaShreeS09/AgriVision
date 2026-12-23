/** Answers already received in this tab, in memory only. Cleared whenever the session changes. */
type Entry = { data: unknown; nextCursor?: string | null };
const answers = new Map<string, Entry>();
export const saved = <T>(path: string) =>
  answers.get(path) as { data: T; nextCursor?: string | null } | undefined;
export function remember(path: string, entry: Entry) {
  answers.delete(path);
  answers.set(path, entry);
  if (answers.size > 60) answers.delete(answers.keys().next().value!);
}
export const forgetAll = () => answers.clear();
