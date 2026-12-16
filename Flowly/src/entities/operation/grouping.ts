export interface OperationDateCarrier {
  dateTime?: string | null;
  date_time?: string | null;
  date?: string | null;
}

export interface OperationSectionGroup<T> {
  id: string;
  items: T[];
}

export function extractOperationDateKey(op: OperationDateCarrier): string {
  const rawDate = op?.dateTime || op?.date_time || op?.date || undefined;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  if (parsedDate && !Number.isNaN(parsedDate.getTime())) {
    const year = parsedDate.getFullYear();
    const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
    const day = String(parsedDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return rawDate ? rawDate.split('T')[0] : 'unknown';
}

export function groupOperationsIntoSections<T extends OperationDateCarrier>(
  items: readonly T[],
): OperationSectionGroup<T>[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const groups: Record<string, T[]> = {};

  items.forEach(op => {
    const dateKey = extractOperationDateKey(op);
    if (!groups[dateKey]) {
      groups[dateKey] = [];
    }
    groups[dateKey].push(op);
  });

  return Object.entries(groups)
    .sort(([dateA], [dateB]) => (dateA < dateB ? 1 : -1))
    .map(([dateKey, groupItems]) => ({
      id: dateKey,
      items: groupItems,
    }));
}

