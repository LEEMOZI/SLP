/** 通讯录导入：解析 vCard（.vcf/.vcard）为可创建的客户条目 */

export interface ImportedContact {
  name: string;
  entityType: 'PERSON' | 'ORGANIZATION';
  phone: string;
  email: string;
  address: string;
  employer: string;
  notes: string;
}

function unfold(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
}

function decodeQuotedPrintable(value: string): string {
  const cleaned = value.replace(/=\n/g, '');
  const bytes: number[] = [];
  for (let index = 0; index < cleaned.length; index += 1) {
    const char = cleaned[index];
    if (
      char === '=' &&
      index + 2 < cleaned.length &&
      /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(index + 1, index + 3))
    ) {
      bytes.push(parseInt(cleaned.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(cleaned.charCodeAt(index) & 0xff);
    }
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  } catch {
    return value;
  }
}

function unescapeValue(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function parseCard(card: string): ImportedContact | null {
  const fields: Record<string, string> = {};
  for (const rawLine of card.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line || /^(BEGIN|END|VERSION):/i.test(line)) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) continue;

    const meta = line.slice(0, colon);
    const base = (meta.split(';')[0].split('.').pop() ?? '').toUpperCase();
    if (!base) continue;

    const params = meta.toUpperCase();
    const rawValue = line.slice(colon + 1);
    const value = (
      params.includes('QUOTED-PRINTABLE') ? decodeQuotedPrintable(rawValue) : rawValue
    ).trim();
    if (!fields[base]) {
      fields[base] = unescapeValue(value);
    }
  }

  const fn = (fields.FN ?? '').trim();
  const n = (fields.N ?? '').trim();
  let name = fn;
  if (!name && n) {
    const [family, given] = n.split(';').map(unescapeValue);
    name = [family, given].filter(Boolean).join(' ');
  }

  const org = (fields.ORG ?? '')
    .split(';')
    .map(unescapeValue)
    .find(Boolean) ?? '';
  if (!name) name = org;
  if (!name) return null;

  const showAs = (fields['X-ABSHOWAS'] ?? '').toUpperCase();
  const isOrganization = showAs.includes('COMPANY') || (!fn && !n && Boolean(org));
  const phone = (fields.TEL ?? '').replace(/^tel:/i, '').trim();
  const email = (fields.EMAIL ?? '').trim();
  const address = (fields.ADR ?? '')
    .split(';')
    .map(unescapeValue)
    .map(part => part.trim())
    .filter(Boolean)
    .join(' ');
  const title = (fields.TITLE ?? '').trim();
  const note = (fields.NOTE ?? '').trim();
  const notes = [
    title ? `职位：${title}` : '',
    note ? unescapeValue(note) : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    name: name.slice(0, 160),
    entityType: isOrganization ? 'ORGANIZATION' : 'PERSON',
    phone: phone.slice(0, 40),
    email: email.slice(0, 160),
    address: address.slice(0, 300),
    employer: isOrganization ? '' : org.slice(0, 160),
    notes: notes.slice(0, 2000),
  };
}

export function parseVCards(text: string): ImportedContact[] {
  const cards = unfold(text)
    .split(/BEGIN:VCARD/i)
    .slice(1)
    .map(part => part.split(/END:VCARD/i)[0]);

  const seen = new Set<string>();
  const result: ImportedContact[] = [];
  for (const card of cards) {
    const contact = parseCard(card);
    if (!contact) continue;
    const key = `${contact.name.toLowerCase()}|${contact.phone}|${contact.email}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(contact);
  }
  return result;
}
