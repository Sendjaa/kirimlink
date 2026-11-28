export interface AutomationRule {
  /** Unique identifier for logging and debugging */
  id: string;
  /** Optional: restrict this rule to a specific Instagram Media/Reel ID */
  mediaId?: string;
  /** Case-insensitive regex pattern to match incoming comments */
  pattern: RegExp;
  /** Private DM message sent to the commenter */
  dmText: string;
  /** Optional: randomized public replies posted under the user's comment */
  publicReplies?: string[];
}

export const AUTOMATION_RULES: AutomationRule[] = [
  {
    id: 'default-link',
    pattern: /\blink\b/i,
    dmText:
      'Halo! Terima kasih sudah berkomentar. Ini link yang kamu minta: https://kirimlink.id',
    publicReplies: [
      'Sudah dikirim ke DM ya! Cek Message Requests 🙌',
      'Meluncur ke DM kakak 🚀',
      'Cek kotak masuk DM ya, link sudah dikirim ✨',
      'Halo! Link sudah terkirim ke DM kamu 📩',
    ],
  },
  {
    id: 'catalog-inquiry',
    pattern: /\b(harga|pricelist|katalog)\b/i,
    dmText:
      'Halo! Berikut informasi lengkap dan katalog kami: https://kirimlink.id/katalog',
    publicReplies: [
      'Detail lengkap sudah dikirim ke DM ya 🙌',
      'Cek DM kakak, info sudah meluncur 📩',
    ],
  },
];
