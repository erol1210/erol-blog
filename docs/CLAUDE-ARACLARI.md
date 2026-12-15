# Claude Code araç raporu: erol-blog (15 Ara 2026)

Resmi pazar (316 plugin, ad ve açıklama düzeyinde) ve topluluk kaynakları tarandı. Öne çıkanların
skill dosyalarına bakıldı. Yıldız sayıları 15 Ara 2026, GitHub API.

## Kurulanlar (15 Ara 2026)

| Ne | Nerede |
|---|---|
| `yeni-yazi`, `repo-esitle` | Repo, `.claude/skills/` |
| Astro Docs MCP, `web-quality-skills`, `chrome-devtools-mcp` | Erol'un PC'si, yalnız bu proje (local) |

`chrome-devtools-mcp` için kullanım istatistiği `.claude/settings.local.json` içinde kapatıldı.

## Önce: blogda neyin işe yarayacağı

| Boşluk | Ölçüm | Karşılığı |
|---|---|---|
| Her yazı paylaşılınca aynı görsel çıkıyor | 28 sayfanın 28'inde `og.png` | `web-quality-skills` (seo) |
| Arama motorları için yapısal veri yok | 28 sayfada 0 JSON-LD, 0 `x-default` | `web-quality-skills` (seo) |
| Hız ve erişilebilirlik ölçülmüyor | Bu taramada da ölçülmedi | `chrome-devtools-mcp` |
| Üç dilin eşitliği elle korunuyor | 5 yazı × 3 dil, `cv.json`, `projects.ts`. Yazıların başlık, kod ve görsel sayıları ile `cv.json` yapısı şu an eşit | Kendi skill'imiz |
| Projelerle eşitleme her seferinde baştan kuruluyor | 8 Ara'da yapıldı; ekran görüntüsü betikleri saklanmadı | Kendi skill'imiz |
| Astro hızlı değişiyor | 1 haftada 7.4.14 → 7.5.1 | Astro Docs MCP |
| PR'larda kontrol çalışmıyor | Tek iş akışı `main`'e push'ta | Araç gerekmez, kısa bir iş akışı |

**15 Aralık 2026, sonradan kapatılanlar:** yazı başına paylaşım görseli, JSON-LD ve `x-default`, PR
kontrolü (`check.yml`), FF ekran görüntüsü betiği (diğer projelerinki sıraları gelince). Ölçüm de yapıldı:
dört sayfa türünde Lighthouse erişilebilirlik, iyi uygulama ve SEO puanı 100; Work sayfasında yüklenirken
içerik kayıyordu (telefon boyutunda CLS yaklaşık 0,2), düzeltildi (0,001).

Zaten iyi olanlar: sayfa başına tek `h1`, başlık atlaması yok, `alt` metni eksik görsel yok,
83 iç adreste kırık link yok.

## 1. Önerilenler

**Kendi proje skill'lerimiz** (`.claude/skills/`, repoda durur). En yüksek kazanç burada, çünkü hazır
skill'ler bu düzeni bilmiyor.
- `yeni-yazi`: konu → EN/DE/TR dosyaları → üç dilin yapı karşılaştırması → `npm run build` → commit metni.
- `repo-esitle`: repolarda son eşitlemeden beri ne değişmiş → hangi kart veya yazı etkilenmiş →
  uydurma verili ekran görüntüsü → commit metni. Görüntü betikleri de skill'in içinde saklanır.

**Astro Docs MCP**: Astro'nun resmi belge araması ([rehber](https://docs.astro.build/en/guides/build-with-ai/)).
Kurulum gerektirmeyen uzak bir sunucu, tek aracı var (`search_astro_docs`); 15 Ara'da yanıt verdi.
Arama sorguları Astro'nun sunucusuna gider.

**`web-quality-skills`**: [addyosmani/web-quality-skills](https://github.com/addyosmani/web-quality-skills)
(★3.301, MIT, `afa8da9`). SEO, erişilebilirlik ve hız için 6 skill. Tablodaki ilk iki boşluğu doğrudan
karşılıyor. Kanca yok; tek betiği yalnız HTML okuyor ve `jq` istiyor.

**`chrome-devtools-mcp`**: [Google](https://github.com/ChromeDevTools/chrome-devtools-mcp) (★63.722,
BSD-3-Clause, resmi pazarda). Sayfayı gerçek Chrome'da ölçer: Lighthouse denetimi ve hız kaydı.
Dikkat: kullanım istatistiği varsayılan olarak açık; kapatmak için
`CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS=1`. Hız ölçümünde sayfa adresi Google CrUX'a gidebilir.

## 2. Denenebilecekler

| Araç | Ne katar | Dikkat |
|---|---|---|
| `humanizer` ([blader](https://github.com/blader/humanizer), ★81.009, MIT) | Yazıdaki yapay zekâ kalıplarını bulur | Yalnız İngilizce için; DE/TR'ye uymaz. EN yazılarda kaba aramada pek kalıp çıkmadı |
| `astro-dev` ([gigio1023](https://github.com/gigio1023/astro-dev-skill), ★15, MIT) | Astro 7'ye göre yazılmış kurallar, blog tarifleri | Az bilinen kaynak; önce Docs MCP yetiyor mu bakılsın |
| `modern-web-guidance` ([Google Chrome](https://github.com/GoogleChrome/modern-web-guidance), ★30.785, Apache-2.0) | Güncel HTML/CSS rehberleri | Her seferinde `npx ...@latest` çalıştırır (sürüm sabit değil), telemetri açık gelir |

## 3. Şimdilik gerek yok

- **`typescript-lsp`**: `.astro` dosyalarını kapsamıyor, repoda 8 `.ts` dosyası var. `astro check` yeterli.
- **`context7`**: Astro için resmi belge sunucusu varken gereksiz.
- **`astro-framework-agents`** (★53): örnekleri çoğunlukla Astro 5; burada 7 var.
- **`astrolicious/agent-skills`** (★14): tek sayfalık genel özet, yeni bilgi katmıyor.
- **`withastro/astro` içindeki skill'ler**: Astro'nun kendisini geliştirenler için.
- **`web-design-guidelines`** (Vercel): `web-quality-skills` ve kurulu tasarım skill'leriyle örtüşüyor.
- **`security-guidance`**: statik site; form, giriş ve sunucu yok.
- **`claude-md-management`**: `AGENTS.md` çok kısa, bakım aracı istemiyor.
- **CMS plugin'leri** (Sanity, Wix vb.): yazılar Markdown olarak repoda duruyor.

## 4. Kurulmaması önerilenler

- **`commit-commands`**: commit, push ve PR atar; commit kuralına aykırı.
- **Küçük SEO/GEO paketleri** (çoğu 0-50 yıldız): `web-quality-skills` aynı işi daha güvenilir kaynaktan yapıyor.
- **Büyük hazır setler** (yüzlerce ajan ve skill): çoğu ilgisiz, bağlamı doldurur.

## Kurulum komutları

Hepsi yalnız bu proje için (local) kurulur:

```powershell
claude mcp add --transport http astro-docs https://mcp.docs.astro.build/mcp
claude plugin marketplace add addyosmani/web-quality-skills
claude plugin install web-quality-skills@addy-web-quality-skills --scope local
claude plugin install chrome-devtools-mcp@claude-plugins-official --scope local
```

## Topluluk skill'lerinde kural

1. Kaynak, yazarın kendi reposu olsun.
2. Kurmadan önce dosyalar okunsun; kanca ve betik varsa ayrıca bakılsın.
3. Güncellemeden önce değişiklikler okunsun.
