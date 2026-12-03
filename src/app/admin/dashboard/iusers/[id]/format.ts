export function formatDateTime(value: number | string | null | undefined) {
  if (!value) return 'Nunca';
  return new Date(value).toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
