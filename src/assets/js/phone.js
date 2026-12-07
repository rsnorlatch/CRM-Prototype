// Nomor HP khusus WhatsApp: dinormalisasi ke format E.164 (+62...) dan divalidasi.
export const WA_PHONE_ERROR = 'Masukkan nomor HP aktif WhatsApp yang valid, misalnya 0812 3456 7890.';

export function normalizeWaPhone(raw) {
  const text = String(raw ?? '').trim();
  const digits = text.replace(/\D/g, '');
  if (!digits) return '';
  if (text.startsWith('+') && !digits.startsWith('62')) return `+${digits}`; // nomor luar negeri
  if (digits.startsWith('62')) return `+${digits}`;
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `+62${digits}`;
  return `+${digits}`;
}

export function isValidWaPhone(phone) {
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return false;
  // Nomor Indonesia harus nomor seluler (08xx), bukan telepon rumah.
  if (phone.startsWith('+62')) return /^\+628[1-9]\d{7,10}$/.test(phone);
  return true;
}

export function maskPhone(phone) {
  if (!phone || phone.length < 8) return '—';
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}
