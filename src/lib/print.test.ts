import { afterEach, describe, expect, it, vi } from 'vitest';
const stamp = vi.hoisted(() => ({ choose: vi.fn(), add: vi.fn(), signature: vi.fn() }));
vi.mock('./school-stamp', () => ({ chooseSchoolStamp: stamp.choose, addSchoolStamp: stamp.add }));
vi.mock('./school-signature', () => ({ loadSignatureUrl: stamp.signature }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
import { openPreparedUrl, printPageWithOptions, readyPrintDocument, reservePrintWindow } from './print';
function setup(targets: unknown[] = []) {
  const print = vi.fn(), open = vi.fn(() => null);
  const w = { self: {}, top: {}, matchMedia: () => ({ matches: true }), open, print };
  vi.stubGlobal('window', w);
  vi.stubGlobal('navigator', { userAgent: 'iPhone' });
  vi.stubGlobal('document', { querySelectorAll: () => targets });
  return { print, open };
}
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe('mobile print delivery', () => {
  it('on a phone (not the preview frame) never opens a new tab, even when a section asks for one', async () => {
    const { open } = setup([{ contains: () => false, closest: () => null }]);
    const same = {};
    (window as unknown as { self: unknown; top: unknown }).self = same; (window as unknown as { top: unknown }).top = same;
    stamp.choose.mockResolvedValue(null);
    await printPageWithOptions({ separateWindow: true });
    expect(open).not.toHaveBeenCalled();
    expect(stamp.choose).toHaveBeenCalledOnce();
    const confirm = stamp.choose.mock.calls[0]?.[0] as () => void; confirm();
    expect(open).not.toHaveBeenCalled();
  });
  it('reports a blocked popup rather than silently printing inside an iframe', async () => {
    const { print, open } = setup();
    await expect(printPageWithOptions()).rejects.toThrow('حجب المتصفح');
    expect(open).toHaveBeenCalledOnce(); expect(print).not.toHaveBeenCalled();
  });
  it('dismissal cancels without opening or printing', async () => {
    const { open, print } = setup([{ contains: () => false, closest: () => null }]);
    stamp.choose.mockResolvedValue(null);
    await printPageWithOptions();
    expect(open).not.toHaveBeenCalled(); expect(print).not.toHaveBeenCalled();
  });
  it('reserves the window during seal confirmation before any fitting', async () => {
    const { open } = setup([{ contains: () => false, closest: () => null }]);
    stamp.choose.mockImplementation(async (confirm: () => void) => { confirm(); return { stamp: false, signature: false }; });
    const fit = vi.fn();
    await expect(printPageWithOptions({ beforePrint: fit })).rejects.toThrow('حجب المتصفح');
    expect(open).toHaveBeenCalledOnce(); expect(fit).not.toHaveBeenCalled();
  });
  it('waits for readiness, then prints synchronously only on the fresh mobile tap', async () => {
    setup();
    const nodes: { textContent: string; onclick?: () => void }[] = [];
    const doc = { readyState: 'complete', fonts: { ready: Promise.resolve() }, images: [], getElementById: () => null,
      createElement: () => { const node = { textContent: '', setAttribute: vi.fn(), append: vi.fn(), remove: vi.fn() }; nodes.push(node); return node; },
      head: { append: vi.fn() }, body: { append: vi.fn() } };
    const print = vi.fn(), focus = vi.fn();
    const target = { document: doc, print, focus } as unknown as Window;
    await readyPrintDocument(target, false);
    expect(print).not.toHaveBeenCalled();
    const button = nodes.find(node => node.textContent === 'طباعة الآن');
    expect(button?.onclick).toBeTypeOf('function');
    button?.onclick?.();
    expect(print).toHaveBeenCalledOnce(); expect(focus).toHaveBeenCalledOnce();
  });
  it('on a phone a prepared file opens only from a fresh tap on the ready button, never a reserved blank tab', async () => {
    const { open } = setup();
    const same = {};
    (window as unknown as { self: unknown; top: unknown }).self = same; (window as unknown as { top: unknown }).top = same;
    expect(reservePrintWindow()).toBeUndefined();
    const nodes: { textContent: string; onclick?: () => void; remove: () => void }[] = [];
    vi.stubGlobal('document', { getElementById: () => null, body: { append: vi.fn() },
      createElement: () => { const node = { textContent: '', style: {}, setAttribute: vi.fn(), append: vi.fn(), remove: vi.fn() }; nodes.push(node); return node; } });
    await openPreparedUrl(async () => 'https://files.example/report.pdf', 'فتح الملف');
    expect(open).not.toHaveBeenCalled();
    open.mockReturnValue({} as never);
    nodes.find(node => node.textContent === 'فتح الملف')?.onclick?.();
    expect(open).toHaveBeenCalledExactlyOnceWith('https://files.example/report.pdf', '_blank');
  });
  it('off phones the tab is reserved on the tap and closed when nothing is prepared', async () => {
    const close = vi.fn();
    const { open } = setup();
    (window as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({ matches: false });
    vi.stubGlobal('navigator', { userAgent: 'Windows' });
    open.mockReturnValue({ close, location: {} } as never);
    await openPreparedUrl(async () => null);
    expect(open).toHaveBeenCalledOnce(); expect(close).toHaveBeenCalledOnce();
  });
});
