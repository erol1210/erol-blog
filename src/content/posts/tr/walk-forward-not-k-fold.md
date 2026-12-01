---
title: Modelim 0,994 aldı ve hiçbir şeyi tahmin etmiyordu
description: Bir nakit açığı sınıflandırıcısı k-katlı çapraz doğrulamada neredeyse kusursuz görünüyordu. İleriye dönük (walk-forward) değerlendirme, modelin sadece bugünkü bakiyeyi bir eşikle karşılaştırdığını gösterdi. Neyi değiştirdim, şimdi neyi raporluyorum.
date: 2026-12-01
tags: [ff, machine-learning, evaluation]
draft: true
---

FF, küçük işletmeleri nakitleri tükenmeden önce uyarmak için yaptığım bir araç. Şirketin kendi dışa aktarımlarını okuyor — nakit akışları, alacaklar, borçlar, sabit yükümlülükler —, günlük bakiyeyi yeniden kuruyor ve her gün için tek bir soru soruyor: *Önümüzdeki 30 gün içinde bakiye güvenlik tamponunun altına düşecek mi?*

İlk model on dört özellikli sade bir lojistik regresyondu. Çoğu eğitimde gösterildiği gibi, katmanlı k-katlı çapraz doğrulamayla değerlendirdim ve ROC-AUC olarak **0,994** aldım.

Bu sayı projedeki ilk gerçek hataydı.

## K-fold zaman serilerinde neden yanıltır

K-fold satırları karıştırır ve birbirinden bağımsız olduklarını varsayar. Benimkiler değildi. Her satır bir takvim günü ve etiketi *sonraki 30 günden* hesaplanıyor. Aralarında bir gün olan iki satır bu 30 günün 29’unu paylaşıyor. Bunları karıştırıp katmanlara dağıttığınızda neredeyse aynı gelecek her bölmenin iki tarafına da düşüyor: model, cevabını aslında zaten görmüş olduğu günlerde test ediliyor.

İkinci sorun daha sinsiydi. Örnek şirketin nakdi yıl boyunca düzenli olarak artıyordu; yani “nakit açığı” ile “serinin başı” aynı şeydi. Tek bir özelliğin neler yapabildiğine baktım:

| Ölçüm | Değer |
|---|---|
| ROC-AUC, karıştırılmış k-fold, 14 özellik | 0,994 |
| ROC-AUC, yalnızca güncel bakiye | 0,9926 |

On dört özellik vardı ama puanın neredeyse tamamı bir tanesinden geliyordu. Model, bugünkü bakiyeyi tamponla karşılaştırmayı öğrenmişti. Bu bir eşik, tahmin değil. Karıştırılmış k-fold bunu gizledi, çünkü her bölmenin iki tarafı da aynı yükselen eğilimi görüyordu.

## Walk-forward: sadece o gün bilinebileni kullan

Yerine koyduğum yöntem, canlı bir sistemin zaten uymak zorunda olduğu kural. `d` gününü puanlamak için model, yalnızca 30 günlük sonucu `d` gününde zaten belli olan satırlarla eğitilebilir:

```text
as_of_date + horizon_days <= d
```

Geçmiş boyunca ilerledikçe eğitim penceresi büyüyor. Puanlanan her gün için tahmin edilen olasılık, gerçekleşen sonuç ve gerçekten oluşan bakiye kaydediliyor. Puanlanamayan günler — geçmiş yetersizse ya da pencerede henüz tek bir sınıf varsa — sessizce atılmıyor, sayılıp raporlanıyor. Çalışamayan bir backtest de bir bulgudur.

Motorun kendisini sınamak kolay: tekrar eden, öğrenilebilir bir örüntüsü olan sentetik bir seride 159 günü %100 doğrulukla puanlıyor. Yani bir modele zayıf diyorsa, model gerçekten zayıf.

## Bir temel çizgiyi geçmek de yetmiyor

Walk-forward hazır olunca, nakdi gerçekten inip çıkan üç örnek şirket daha ekledim, ufku ve tamponu her şirkete göre ayarladım ve üçünün de temel çizgisini “büyük farkla” geçtiğini yazdım.

O cümle ikinci bakışa dayanamadı. Temel çizgim, her *eğitim* penceresindeki çoğunluk sınıfıydı. Şirketlerden ikisinin sıkıntısı serinin başındaydı; erken pencereleri çoğunlukla açıktan oluşuyordu ve temel çizgi sakin bir geleceğe doğru “açık var” demeyi sürdürdü. %42 ve %4 aldı; geçmesi kolay. Dürüst çıta basitçe *“hiç açık yok”* demek ve aynı günlerde ölçülünce %92, %96 ve %87 ediyor. Buna karşı modelin farkı gerçekti ama küçüktü: +7,4, +2,4 ve +7,2 puan. Raporu düzelttim.

Sonra en başta yapmam gereken karşılaştırmayı ekledim: hiç model kullanmayan bir kural. **Bakiye bugün zaten tamponun altındaysa açık var de.** Bu kuralı geçemeyen bir model, açığı tahmin etmiyor, olmuş açığı fark ediyor. Üç şirketten birinde kural doğrulukta (%96,6’ya karşı %94,2) ve F1’de kazandı. Arayüz bunu o şirketin sayfasında açıkça söylüyor.

## FF şimdi neyi raporluyor

Uygulamadaki her sayı walk-forward değerlendirmesinden geliyor; eski k-fold sonuçları yalnızca “iyimser” diye etiketlenmiş bir referans olarak duruyor. Her sonucun yanında şunlar var:

- aynı günlerde ölçülen “hiç açık yok” oranı ve “zaten tamponun altında” kuralı;
- sonucun kesin sayılıp sayılmadığı — her iki sonuçtan da en az on puanlanmış gün; şirketlerden biri buna ulaşmıyor;
- her risk yüzdesi için, o aralığın backtest’te güvenilir çıkıp çıkmadığı.

Bunların hepsi örnek ve stres testi verisiyle çalışıyor. Gerçek şirket verisi için nelerin gerektiği, projede ayrı bir rapor olarak yazılı.

## Bundan ne öğrendim

Fazla iyi görünen bir puan bir sonuç değil, bir sorudur. İşe yarayan şey daha iyi bir model değildi — lojistik regresyon, denediğim random forest ve gradient boosting’i hâlâ geçiyor —; geleceği görmeyi reddeden bir değerlendirme ve modelin gerçekten geçmesi gereken temel çizgilerdi. 0,994 projedeki en kendinden emin sayıydı ve en az doğru olanıydı.
