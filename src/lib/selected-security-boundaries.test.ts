import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('gifted students use only analyses allowed by caller permissions', () => {
  const source = readFileSync(new URL('./enrichment-gifted.functions.ts', import.meta.url), 'utf8');
  expect(source).toContain('.middleware([requireSupabaseAuth])');
  expect(source).toContain('context.supabase.from("result_analyses")');
  expect(source).not.toContain('supabaseAdmin');
  expect(source).toContain('wholeStudentExcellence(successTracks((mine ?? [])');
});

it('shared school reports download under current permissions without signed links', () => {
  const source = readFileSync(new URL('../routes/_authenticated/reports-center.tsx', import.meta.url), 'utf8');
  expect(source).not.toContain('createSignedUrl');
  expect(source).toContain('supabase.storage.from("school-reports").download(path)');
  expect(source).toContain('URL.revokeObjectURL(url)');
  expect(source).toContain('if (!active || error || !data) return');
});