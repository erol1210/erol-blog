---
title: Anonimleştirme betiğim bitti dedi, kimlik numaraları hâlâ oradaydı
description: Bir şirketin dosyalarından isimleri, dosyalar şirketten çıkmadan önce silmesi gereken bir betik, tanımadığı her sütunu tutuyordu. Kimlik numaraları ve maaşlar çıkış kodu 0 ile geçti. Silinecekler listesinin neden yanlış liste olduğu ve aracın artık neyi tuttuğu.
date: 2026-12-26
tags: [ff, privacy, python]
draft: true
---

FF, daha önce de yazdığım [nakit tahmin aracı](/erol-blog/tr/posts/walk-forward-not-k-fold/). Şimdiye kadar yalnızca örnek veri gördü. Sıradaki adım küçük işletmelerin gerçek dışa aktarımları: nakit akışları, alacaklar, borçlar ve maaşlar. Bu dosyalarda müşterilerin, tedarikçilerin ve çalışanların adları var, FF’nin ise hiçbirine ihtiyacı yok. Yalnızca iki satırın aynı tarafa ait olduğunu bilmesi yetiyor.

Bu yüzden dosyalar şirketten çıkmadan önce temizleniyor. `pseudonymise.py`, şirketin kendi bilgisayarında kurulum ve ağ gerektirmeden çalışan tek bir Python dosyası. Her adı sabit bir kodla değiştiriyor (müşteri için `C0001`, tedarikçi için `S0001`, çalışan için `E0001`), ad ve kod tablosunu şirkette bırakıyor, maaşları günde tek bir toplama çeviriyor ve en sonda kalan her hücrede her özgün adı arıyor. Nasıl geçtiğini çıkış kodu söylüyor: 0 bitti, 1 bitti ama bakılması gerek, 2 hiçbir şey yazılmadı.

Aralık’ta ajan tabanlı bir güvenlik taraması repoyu gözden geçirdi. 47 olası zayıflık saydı, sonra bunların hiçbirini doğrulayamadan kullanım sınırına takıldı. Ben de hepsini elle tek tek inceledim. Çoğu aynı birkaç sebebe çıkıyordu. Biri bu betikteydi ve ciddi olan oydu. Araç henüz kimseye verilmemişti.

## Silinecekler listesi

Betik birkaç sütun türü tanıyordu. Adlar kodlanıyordu. Açıklamalar siliniyordu, çünkü serbest metin betiğin tanıyamayacağı insanların adını geçirir. İletişim ve kimlik sütunları da başlığa bakılarak siliniyordu: `email`, `iban`, `tc_kimlik_no`, `vergi_no` ve otuz kadar başkası. Başlıklar, Türkçe harfler sadeleştirilip geri kalan her karakter alt çizgiye çevrildikten sonra karşılaştırılıyor. Böylece `T.C. Kimlik No`, `t_c_kimlik_no` oluyor.

O listede yok. `tc_kimlik_no` var.

Betiğin tanımadığı bir sütun ise olduğu gibi kalıyordu. Yalnızca ad içeriyor olabilecek gibi görünürse bildiriliyordu:

```python
if role is None:
    texts = {r[i].strip() for r in rows if r[i].strip()
             and not _DATE_LIKE.match(r[i].strip())
             and parse_amount(r[i], False) is None and parse_amount(r[i], True) is None}
    if len(texts) >= REVIEW_DISTINCT_TEXT:
        res.unrecognised_text[h] = len(texts)
```

On ya da daha fazla farklı metin “buna bak” demekti. Sayı olarak okunabilen bir şey metin sayılmıyordu, kimlik numarası da sayı olarak okunabiliyor. Yani kimlik numaralarıyla dolu bir sütun bildirilmiyordu bile.

Eski sürümü uydurma dört satırda çalıştırdım:

```
Tarih,Kategori,Tutar,Personel,T.C. Kimlik No,Sicil No
2025-01-31,Maaş,30001,E0001,10000000146,1001
2025-01-31,Maaş,30002,E0002,10000000146,1002
2025-01-31,Kira,20000,,,
2025-02-28,Maaş,30001,E0001,10000000146,1001
```

Adlar gitmiş. Kimlik numarası, sicil numarası ve her kişinin maaşı hâlâ orada, çıkış kodu da 0.

## Maaşlar neden kaldı

Maaşların günde tek bir toplama dönüşmesi gerekiyordu. Eski kod, yalnızca tutar, ad, referans ya da açıklamada ayrışan maaş satırlarını gruplayıp her grubu topluyordu. `Sicil No` bunların hiçbiri değil. Yani her çalışanın satırı kendi başına bir gruptu, toplanacak bir şey yoktu ve raporda “payroll already one row per day” yazıyordu.

Etrafından dolaşmanın başka yolları da vardı. Bir maaş satırı kategorisinden, hem de yalnızca `Maaş` ya da `Ücret` gibi tam kelimelerden tanınıyordu. Yani `Net Maaş` maaş sayılmıyordu. Kategori sütunu olmayan bir dosyada hiç toplama yapılmıyordu.

Adlarda daha küçük açıklar vardı. Dört harften kısa bir ad hiç aranmıyordu, yani BİM adlı bir tedarikçi bir kategorinin içinde kalıyordu. Arap ya da Kiril alfabesiyle yazılmış bir ad boş bir dizeye dönüşüyor ve bu türden bütün adlar aynı kodu alıyordu. Her müşteri için ayrı sayfası olan bir çalışma kitabı, müşterilerin adlarını çıktı dosyalarının adlarına yazıyordu.

Bunların her biri listelerin aklına gelmemiş bir durumdu. Listeler uzatılabilirdi, ama başka birinin muhasebe yazılımında yine hiç görmediğim bir başlık olurdu.

## Kalabilecekler listesi

Düzeltme kuralı tersine çeviriyor. Betik artık yalnızca çalışmanın kullanabileceğini tutuyor: tarihler, tutarlar, bakiyeler, kategoriler, durumlar, referanslar ve kodlanmış adlar. Geri kalan her sütun siliniyor:

```python
if role is None:
    if h.strip() or any(r[i].strip() for r in rows):
        res.unknown_columns.append(h)
    continue
```

Silinen başlıklar, birlikte gönderilen raporda değil, şirketin ekranında listeleniyor, çünkü bir başlık da ad olabilir. Çalışmanın bunlardan birine ihtiyacı varsa `--keep-column "Header"` onu geri getiriyor, `--party-column "Header"` de ad olarak kodluyor. Bir test, FF’nin içe aktarmasının anladığı her başlığın hâlâ bir rolü olduğunu denetliyor. Böylece içe aktarmanın ihtiyaç duyduğu hiçbir şey yanlışlıkla silinmiyor.

Kalan sütunlar hücre hücre denetleniyor. Belge numarasına benzemeyen bir referans boşaltılıyor. IBAN, telefon numarası, e-posta adresi ya da T.C. kimlik numarasının kontrol hanesini tutan on bir haneli bir sayı içeren her hücre de öyle:

```python
def _is_tckn(digits: str) -> bool:
    d = [int(c) for c in digits]
    return ((sum(d[0:9:2]) * 7 - sum(d[1:8:2])) % 10 == d[9]) and sum(d[:10]) % 10 == d[10]
```

Yalnızca kontrolü geçen sayılar boşaltılıyor, diğer on bir haneli sayılar kalıyor.

Maaşlar tarihe, duruma ve kategoriye göre gruplanıyor, başka hiçbir şeye göre değil. Maaş olan ya da bir çalışanın adını taşıyan her satır o günün toplamına giriyor ve çalışan kodu taşımıyor. `maaş`, `bordro` ya da `personel` gibi başlayan bir kelime, satırı maaş saymaya yetiyor. Aynı dört satır artık şöyle çıkıyor:

```
Tarih,Kategori,Tutar,Personel
2025-01-31,Maaş,60003,
2025-01-31,Kira,20000,
2025-02-28,Maaş,30001,
```

Şubat’ta tek bir maaş satırı vardı, yani o toplam hâlâ bir kişinin maaşı. Betik bunu düzeltemiyor ama raporda söylüyor: “1 of them had only one row, so if that row was one person’s pay, the amount is still visible.”

Kısa adlar tam kelime olarak aranıyor, başka alfabelerdeki adlar kendi harflerini koruyup kendi kodlarını alıyor, sayfalar adla değil numarayla çıkıyor, gizli sayfalar da `--include-hidden-sheets` aksini söylemedikçe atlanıyor. Silinen her sütun, boşaltılan her hücre ve atlanan her sayfa çıkış kodunu 1 yapıyor. Yani “bitti” artık bakılacak bir şey kalmadığı anlamına geliyor.

## Hâlâ yapamadığı

Kimsenin ona söylemediği bir adı bir kategorinin içinde tanıyamıyor. Kategoride “Kira, Aksoy Bey” yazıyorsa betiğin Aksoy’un bir insan olduğunu bilmesinin yolu yok. Bu yüzden tuttuğu her kategori değerini ekrana yazıyor ve dosyalar bir yere gitmeden önce şirketten biri bu listeyi okuyor. Aracın bunu da kapsıyormuş gibi yapmasındansa bunu açıkça söylemeyi tercih ederim.

## Bundan ne çıkardım

Silinecekler listesi, kafamda canlandırdığım dosyaları anlatıyor. Kalabilecekler listesi ise çalışmanın neye ihtiyacı olduğunu anlatıyor ve bu, gerçekten bilebileceğim bir liste. Üstelik daha kısa.

Öbür ders çıkış kodu 0 ile ilgili. Eski betik çökmedi, uyarmadı. Tam olarak yazıldığı işi yaptı ve kimlik numaralarıyla dolu bir dosya için başarı bildirdi. Böyle bir araç bitip bitmediğine göre değil, ondan ne çıktığına göre değerlendirilmeli.
