/**
 * جلب كل الصفوف بصفحات range بدل الاعتماد على سقف PostgREST الافتراضي (1000 صف)
 * الذي كان يقتطع البيانات بصمت في المدارس الكبيرة. أي خطأ يُرمى للمستدعي ليعرضه.
 */
export async function fetchAllRows<T>(
  makeQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await makeQuery(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
}
