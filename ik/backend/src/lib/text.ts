/** Türkçe duyarlı arama için sadeleştirme: "Ayşe ÇELİK" → "ayse celik". Böylece "ayse", "AYŞE", "ayşe" aynı sonucu verir. */
export function fold(s: string | null | undefined): string {
  return (s ?? '')
    .toLocaleLowerCase('tr')
    .replace(/[şŞ]/g, 's').replace(/[ıİ]/g, 'i').replace(/[ğĞ]/g, 'g')
    .replace(/[üÜ]/g, 'u').replace(/[öÖ]/g, 'o').replace(/[çÇ]/g, 'c')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Sorgudaki her kelime, alanlardan birinde geçiyorsa eşleşir ("can yazılım" → Can, Yazılım birimi). */
export function matchesQuery(q: string, fields: Array<string | null | undefined>): boolean {
  const hay = fold(fields.filter(Boolean).join(' '));
  return fold(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
