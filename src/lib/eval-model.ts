export type EvalModel = { path: string; name: string; kind: "model" | "example" };
export function readEvalModel(value: unknown): EvalModel | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  return typeof v["path"] === "string" && typeof v["name"] === "string" && (v["kind"] === "model" || v["kind"] === "example")
    ? { path: v["path"], name: v["name"], kind: v["kind"] } : null;
}
/** Write only model metadata, never evidence, status or approval. */
export const evalModelUpdate = (model: EvalModel | null) => ({ model_file: model });
