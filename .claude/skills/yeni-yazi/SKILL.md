---
name: yeni-yazi
description: Bloga üç dilde (EN/DE/TR) yeni yazı hazırlar ya da yayımlanmış bir yazıyı üç dilde birlikte günceller, dillerin yapısını karşılaştırır ve commit'i hazır verir. "Yazı yaz", "blog yazısı", "bu konuyu yazalım", "yazıyı yayınla", "yazıya güncelleme ekle" denince kullan.
argument-hint: "<konu ya da yazının dosya adı>"
---

# Yeni yazı

Claude commit atmaz, push etmez, PR açmaz (`AGENTS.md`, Commit rule). Yazıyı yayımlama kararı Erol'undur.

## Önce

- **Konu Erol'dan gelir.** İstenmediyse yalnız konu öner, yazma.
- **Olgular kaynaktan çıkar:** ilgili reponun kodu, commit'leri ve testleri. Doğrulanamayan bir şey
  yazıya girmez; gerekiyorsa Erol'a sor. Teslimde neyin doğrulanamadığını yaz.
- **Bu repo ve site herkese açık.** Gerçek kişi, müşteri, sunucu adresi ve hâlâ açık olan bir güvenlik
  açığı yazılmaz. Örnek veriler uydurmadır.
- Başkasının projesiyse sahibi ve Erol'un payı açıkça yazılır.
- Üslup için `src/content/posts/` içindeki son iki yazıyı oku: birinci tekil kişi, düz anlatım, somut örnek.

## Dosyalar

Üç dosya, aynı ad: `src/content/posts/{en,de,tr}/<slug>.md`. Ad İngilizce ve kısa çizgilidir.
Yazının çizimi dosya adından üretilir; yayımlanmış bir yazının adı değiştirilmez.

```yaml
---
title: Başlık
description: Bir iki cümle; dizinde ve bağlantı önizlemesinde görünür.
date: 2026-12-15
tags: [proje, konu]
draft: true
---
```

- Yeni yazı **`draft: true`** ile başlar: `npm run dev`'de görünür, canlıda görünmez.
  Erol onaylayınca satır üç dosyadan da silinir.
- Önce İngilizce metin, sonra Almanca ve Türkçe. Kelime kelime çeviri değil, o dilde doğal anlatım;
  ama aynı bölümler, aynı kod, aynı görseller, aynı sayılar.
- Görseller `src/assets/work/` altında durur, her dilde kendi `alt` metni olur.

## Yayımlanmış yazıyı güncellemek

Yazı tarihli bir hikâyedir, baştan yazılmaz. Yanlış hâle gelen bilgi düzeltilir, yenilik sona eklenir:

| Dil | Başlık |
|---|---|
| EN | `## Update, 8 December 2026` |
| DE | `## Nachtrag, 8. Dezember 2026` |
| TR | `## Güncelleme, 8 Aralık 2026` |

## Doğrula

1. `node .claude/skills/yeni-yazi/check-posts.mjs`: üç dilin dosya, tarih, taslak durumu, etiket sayısı,
   başlık, kod, bağlantı ve görsel eşitliği. Anlamı denetlemez; sayıları ve adları üç metinde kendin karşılaştır.
2. `npm run build`, sonra `node .claude/skills/yeni-yazi/og.mjs <slug>`, sonra yeniden `npm run build`.
   Üç dilin paylaşım görselini `public/og/` altına çizer; üçüne de bak. Taslak derlemeye girmediği için
   bu adım `draft` satırı silindikten sonra yapılır. Yayımlanmış bir yazının başlığı ya da tarihi
   değişirse yeniden çalıştır: `check-posts.mjs` yalnız eksik görseli yakalar, eskimişi yakalamaz.
3. `npx astro dev --background` ile yazıyı üç dilde aç, açık ve koyu temada bak. Sonra `npx astro dev stop`.

## Teslim

Ne yazıldığını, neyin doğrulanmadığını ve commit'i ver (PowerShell 5.1, `&&` yok, mesaj İngilizce):

```powershell
git switch -c post-<slug>
git add src/content/posts src/assets/work public/og
git commit -m "Add post: <title>"
git push -u origin post-<slug>
gh pr create --title "Add post: <title>" --body "<one sentence>"
```

Birleştirme `main`'e gider ve siteyi yayımlar.
