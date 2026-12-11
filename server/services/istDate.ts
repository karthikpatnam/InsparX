const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toISTDate(input: Date | string = new Date()): Date {
  const date = typeof input === 'string' ? new Date(input) : input;
  return new Date(date.getTime() + IST_OFFSET_MS);
}

export function getISTDateString(input: Date | string = new Date()): string {
  const ist = toISTDate(input);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getISTYearMonth(input: Date | string = new Date()): string {
  const ist = toISTDate(input);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isSameISTMonth(isoTimestamp: string | undefined, reference: Date = new Date()): boolean {
  if (!isoTimestamp) return false;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return false;
  return getISTYearMonth(parsed) === getISTYearMonth(reference);
}

export function formatISTTime(input: Date | string = new Date()): string {
  const ist = toISTDate(input);
  const hours = String(ist.getUTCHours()).padStart(2, '0');
  const minutes = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
