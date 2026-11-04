export type CircularPerson = { user_id: string; name: string; kind: string };
export function recipientIds(people: CircularPerson[], audience: string, selected: string[] = []) {
  const valid = new Set(people.map((p) => p.user_id));
  return [...new Set(audience === "all" ? [...valid] : selected.filter((id) => valid.has(id)))];
}