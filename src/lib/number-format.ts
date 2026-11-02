// Arabic locales render the decimal mark as «٫» and thousands as «٬», which read oddly.
// Normalize them platform-wide to a clear «.» and «,» while keeping Arabic digits.
export const fixSeparators = (s: string) => s.replace(/٫/g, '.').replace(/٬/g, ',');

const g = globalThis as { __numFmtPatched?: boolean };
if (!g.__numFmtPatched) {
  g.__numFmtPatched = true;
  const numLocale = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (this: number, ...args: Parameters<typeof numLocale>) {
    return fixSeparators(numLocale.apply(this, args));
  };
  const proto = Intl.NumberFormat.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'format');
  if (desc?.get) {
    const getter = desc.get;
    Object.defineProperty(proto, 'format', {
      configurable: true,
      get(this: Intl.NumberFormat) {
        const f = getter.call(this) as (n: number | bigint) => string;
        return (n: number | bigint) => fixSeparators(f(n));
      },
    });
  }
}
