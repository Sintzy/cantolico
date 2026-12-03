/** Validation of the text fields of a mass. */
import { LITURGICAL_COLORS } from '../types/mass';
import { MAX_AUTHOR_LENGTH, ValidationError, parseOptionalText } from './song-payload';

const COLORS = new Set<string>(LITURGICAL_COLORS);
const TEXT_FIELDS = [
  ['description', 'Descrição', 2000],
  ['parish', 'Paróquia', MAX_AUTHOR_LENGTH],
  ['celebrant', 'Celebrante', MAX_AUTHOR_LENGTH],
  ['celebration', 'Celebração', 300],
] as const;

const fail = (message: string): never => { throw new ValidationError(message); };

/** With `partial`, only the keys present in the body are returned. */
export function parseMassFields(body: Record<string, unknown>, { partial = false } = {}) {
  const fields: Record<string, string | null> = {};
  const wanted = (key: string) => !partial || body[key] !== undefined;

  if (wanted('name')) {
    const name = parseOptionalText(body.name, 'Nome', 200);
    if (!name) fail('Nome da missa é obrigatório');
    fields.name = name;
  }
  for (const [key, label, maxLength] of TEXT_FIELDS) {
    if (wanted(key)) fields[key] = parseOptionalText(body[key], label, maxLength);
  }
  if (wanted('date')) {
    const date = parseOptionalText(body.date, 'Data', 40);
    if (date && (!/^\d{4}-\d{2}-\d{2}/.test(date) || Number.isNaN(Date.parse(date)))) fail('Data inválida');
    fields.date = date;
  }
  if (wanted('liturgicalColor')) {
    const color = parseOptionalText(body.liturgicalColor, 'Cor litúrgica', 20);
    if (color && !COLORS.has(color)) fail('Cor litúrgica inválida');
    fields.liturgicalColor = color;
  }
  return fields;
}
