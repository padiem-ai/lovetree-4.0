export function maskAccountEmail(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  if (!email) return '';
  const match = /^([^@\s]+)@([A-Za-z0-9.-]+)$/.exec(email);
  if (!match) return '가림';
  const letters = Array.from(match[1]);
  return (letters.length > 1 ? letters[0] : '') + '…@' + match[2];
}
