---
name: repo-esitle
description: Blogdaki proje kartlarını, yazıları ve ekran görüntülerini projelerin GitHub'daki güncel hâliyle karşılaştırır, geride kalanı üç dilde günceller ve commit'i hazır verir. "Repolarla eşitle", "kartları güncelle", "blog geride mi", "projelerde ne değişti" denince kullan.
argument-hint: "[proje adı]"
---

# Repo eşitleme

**Son eşitleme: 2026-12-08.** İş bitince bu tarihi güncelle. Yalnız tek proje eşitlendiyse tarihi
değiştirme, altına `<proje>: <tarih>` satırı ekle.

- FF: 2026-12-15

Claude commit atmaz, push etmez, PR açmaz (`AGENTS.md`, Commit rule).

## Kurallar (Erol, 8 Ara 2026)

- Doğru kaynak, GitHub'daki **varsayılan dal**. Push edilmemiş yerel iş karta girmez.
- Ekran görüntüsü yalnız arayüzü **gözle görülür** değişen projede yeniden çekilir.
- Yayımlanmış yazı tarihli bir hikâyedir: yanlış hâle gelen düzeltilir, yenilik sona tarihli bölüm
  olarak eklenir (biçim `yeni-yazi` skill'inde).
- Yeni yazı yazılmaz, yalnız konu önerilir.
- `src/data/cv.json` değişmez; satırları PDF CV'lerle aynı olmalı.
- Repo ve site herkese açık: özel repo adı, gerçek veri, sunucu adresi ve açık güvenlik sorunu yazılmaz.

## Adımlar

1. **Ne değişmiş?** `node .claude/skills/repo-esitle/changes.mjs <son eşitleme tarihi>`
   Repoları ve o tarihten sonraki commit'leri listeler; yalnız okur. Hangi reponun hangi kart olduğu
   adından belli değilse hafıza notlarına bak, orada da yoksa Erol'a sor.
2. **Karta yansır mı?** Kart metnini (`src/data/projects.ts`) ve varsa yazıyı commit'lerle karşılaştır.
   Commit başlığı yetmezse içeriğini ve README'yi oku. CI, paket, doküman ve iç güvenlik
   düzeltmeleri genelde karta girmez. Her proje için tek satır: değişecek / aynı kalacak, neden.
3. **Metin.** `text` ve `alt` üç dilde birlikte değişir. Kart kısa kalır: yeni özellik eklenirken
   önemsizleşen bir şey çıkarılır. `stack` filtreyi besler, ayırıcı ` · `.
4. **Görüntü.** Nasıl çekildiği proje proje `README.md`, "Project images" bölümünde. Uygulama yerelde,
   uydurma veriyle çalışır; canlı veritabanına bağlanılmaz. Eski görüntüyle aynı boyut kullanılır.
   Çekim betiği `.claude/skills/repo-esitle/shots/<proje-id>.mjs` olarak saklanır ki bir dahaki sefere
   baştan yazılmasın; tarayıcı ve yerel sunucu yardımcıları `shots/browser.mjs`'te, örnek `shots/ff.mjs`.
   Görünen her sayı aynı uydurma veriden hesaplanır, elle yazılmaz. Yöntem değiştiyse README de güncellenir.
   Bir görseli silmeden önce yazılarda kullanılıyor mu bak.
5. **Doğrula.** `npm run build`, `node .claude/skills/yeni-yazi/check-posts.mjs`, sonra Work sayfasını
   üç dilde aç; yeni görüntüleri tek tek gözle kontrol et (gerçek ad ya da adres kalmasın).

Heimdall'ın canlı harita görüntüsü bilerek yok: başkasının izleyicisini içeriyor, Erol istemedikçe eklenmez.

## Teslim

Proje proje ne değişti, ne aynı kaldı, ne denenmedi. Ardından commit (PowerShell 5.1, mesaj İngilizce):

```powershell
git switch -c sync-repos-<ay>-<yil>
git add src README.md .claude/skills/repo-esitle
git commit -m "Sync work cards with the current repos"
git push -u origin sync-repos-<ay>-<yil>
gh pr create --title "Sync work cards with the current repos" --body "<what changed>"
```
