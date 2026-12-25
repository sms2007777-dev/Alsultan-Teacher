/** Accepted directory links project identity without rewriting historical source names or signed plans. */
export function resultDirectoryName(analysis: { wizard?: unknown }, sourceName: string): string {
 const wizard=analysis.wizard as {distribution?:{matches?:{sourceName:string;name:string}[]}}|null|undefined;
 const rows=wizard?.distribution?.matches??[];
 const found=rows.filter(m=>m.sourceName===sourceName);
 return found.length===1 && rows.filter(m=>m.name===found[0]?.name).length===1 ? found[0]!.name : sourceName;
}
