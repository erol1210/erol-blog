---
title: Bitirme projemdeki QR kodun süresi hiç dolmuyordu
description: QR Yoklama, yoklama kodunun içine imzasız, süresiz, düz base64 JSON koyuyordu. Yeniden yazılan sürüm kodu imzalıyor, bir dakikada geçersiz kılıyor ve her dersin kime ait olduğunu kontrol ediyor.
date: 2026-12-02
tags: [qr-yoklama, security, flask]
---

QR Yoklama, derste yoklamayı QR kodla alıyor. Öğretmen ders ve tarih seçiyor, kodu projeksiyona yansıtıyor. Öğrenciler telefonla okutuyor, yoklama listesi kendiliğinden doluyor. Bu benim bitirme projemdi. Projeye geri döndüğümde onu hiç değiştirmeden repoya aldım ve başkası yazmış gibi okudum.

Çalışıyordu. Her demo aynı şekilde geçmişti: öğretmen kodu gösterir, öğrenci okutur, isim listede belirir. Aşağıdaki hataların hiçbiri bu demolarda görünmüyordu.

## QR kodun içinde ne vardı

```python
payload = json.dumps({"ogretmen_id": ..., "tarih": tarih, "course_id": course_id})
encoded = base64.urlsafe_b64encode(payload.encode()).decode()
```

Kod, `/ogrenci/katilim?data=<bu metin>` adresine giden bir bağlantıydı: bir öğretmen numarası, bir tarih ve bir ders numarası. Base64 bir kodlama, kilit değil. Kodu bir kez okutan öğrenci onu çözebilir, üç alanı okuyabilir, tarihi değiştirip yeniden kodlayabilirdi. Sunucu yalnızca iki şeye bakıyordu: öğrenci o derse kayıtlı mı ve o tarih için zaten kaydı var mı. Yani:

- tek bir okutma, dönemin kalan bütün derslerinde kendini “geldi” yazdırmaya yetiyordu;
- evdeki bir arkadaşa gönderilen kod fotoğrafı, arkadaş ne zaman isterse çalışıyordu.

Kodun ne bir son kullanma süresi vardı ne de nereden geldiğini kanıtlayan bir şey.

## Bir dakikada geçersizleşen imzalı kod

Yeni sürüm içeriği `itsdangerous.URLSafeTimedSerializer` ve uygulamanın gizli anahtarıyla imzalıyor. İmzalı token ne zaman üretildiğini de taşıyor. Sunucu imzası yanlış olanı da, 60 saniyeden eski olanı da reddediyor. Eski imzasız kodlar kabul edilmiyor. Testlerden biri sunucuya, eski uygulamanın ürettiği içeriğin tıpatıp aynısını veriyor ve hiçbir şey elde edemediğini kontrol ediyor.

Bir dakikada geçersizleşen bir kod, ona yetişen bir ekran ister. Öğretmen sayfası her 20 saniyede yeni bir kod alıyor ve altında bir geri sayım çubuğu gösteriyor.

![Öğretmenin QR sayfası: bir dersin kodu ve bir sonrakine kadar geri sayım çubuğu.](../../../assets/work/qr-1.png)

Bir kod ekranda en fazla 20 saniye kalıyor. Kalan 40 saniye yavaş bir telefon ya da yavaş bir ağ için pay. Evdeki birine gönderilen fotoğraf bir dakika içinde işe yaramaz hâle geliyor.

Bir pürüz vardı: giriş. Giriş yapmamış bir öğrenci kodu okuttuktan sonra giriş sayfasına yönlendiriliyor. Şifre yazmak rahatlıkla bir dakikadan uzun sürebilir. Bu yüzden sunucu token’ı okutulduğu anda doğruluyor ve doğrulanmış sonucu oturumda en fazla on dakika tutuyor. Token’ı değil, sonucu tutuyor. Önemli olan girişin ne kadar sürdüğü değil, öğrencinin kodu sınıfta okuttuğu an.

## Bir dersi kim görebilir

İkinci tür hata daha sessizdi: birinin giriş yapıp yapmadığına bakan, ama dersin ona ait olup olmadığına bakmayan sayfalar.

- İki Excel dışa aktarma adresinde hiçbir kontrol yoktu. Adresi bilen herkes bir dersin bütün yoklama geçmişini indirebiliyordu; ders numaraları da sırayla artan sayılar.
- Yoklama detayı ve elle yoklama formu yalnızca *bir* öğretmenin giriş yapmış olmasına bakıyordu. Her öğretmen başka bir öğretmenin dersini okuyabiliyor, ona yazabiliyordu.

Yeni sürümde tek bir dekoratör var: `owned_course`. Dersi yüklüyor ve giriş yapmış öğretmene ait değilse isteği reddediyor. Her ders sayfası bunu kullanıyor. Testler her adresi hem giriş yapmamış bir ziyaretçi olarak hem de dersin sahibi olmayan bir öğretmen olarak çağırıyor.

## Birikince önemli olan küçük şeyler

- **Girişlerde** deneme sınırı yoktu. Şimdi bir hesapta 15 dakika içinde 5, bir IP adresinden 20 başarısız deneme olursa, en eski hata 15 dakikayı geçene kadar yeni deneme kabul edilmiyor. Sayaç işlemin belleğinde duruyor. Yani her worker kendi başına sayıyor ve yeniden başlatınca sayım sıfırlanıyor. Kodda bu açıkça yazıyor.
- **Hata mesajları** kullanıcıya ham istisnaları gösteriyordu (`flash(f"Beklenmeyen hata: {e}")`). Şimdi neyin ters gittiğini bir öğretmenin bir şey yapabileceği bir dille söylüyorlar.
- **Çift okutma**: uygulama önce mevcut bir kayıt var mı diye bakıyor, sonra yenisini ekliyordu. Aynı anda gelen iki istek kontrolü birlikte geçebilirdi. Tabloda artık ders, tarih ve öğrenci üzerinde tekil kısıt var. İki istek yarışırsa ikinci ekleme düzgünce başarısız oluyor.
- **Veritabanı şeması** repoda hiç yoktu. Koddaki sorgulardan yeniden çıkardım. Satır düzeyi güvenlik (RLS) artık açık ve herkese açık rolün hiçbir yetkisi yok. Böylece tarayıcıya sızabilecek anonim anahtar şifre hash’lerini okuyamıyor.
- **Tarayıcı**, `'unsafe-inline'` içermeyen bir Content Security Policy alıyor. Bütün betikler dosyalara taşındı, QR okuyucu kütüphanesi uygulamanın kendisinden sunuluyor. Token adreste taşındığı için `Referrer-Policy: same-origin` onun başka sitelere sızmasını önlüyor.

## Yapı ve testler

Orijinali 615 satırlık tek bir `routes.py` idi. Şimdi giriş, öğretmen, öğrenci ve dersler için ayrı blueprint’lere bölünmüş durumda. Bütün veritabanı sorguları repository’lerde. QR kodlar, Excel, şifreler ve deneme sınırı servislerde. Servisler Flask’ı içe aktarmıyor, onları kolay test edilir kılan da bu.

Test paketinde 374 test var. Supabase istemcisinin bellekte çalışan bir taklidine karşı koşuyorlar. Taklit, gerçek hataları yakalayacak kadar gerçek API gibi davranıyor: yalnızca istenen sütunları döndürüyor, gömülü tabloları birleştiriyor ve değerleri sorgu dizelerinde olduğu gibi metin olarak karşılaştırıyor. Arayüz Flask-Babel ile Türkçe ve İngilizce; eksik bir çeviri testi düşürüyor.

## Bundan ne öğrendim

Demoda yalnızca dürüst kullanıcılar vardır. Orijinal uygulama, kimse bir şey denemediği sürece söz verdiğini yapıyordu. Asıl işe yarayan soru “çalışıyor mu?” değil, “bu özellik ne iddia ediyor?” oldu. QR kodun iddiası *bu öğrenci sınıftaydı*. Ardından: bu iddianın doğru olması için neyin doğru olması gerekir? Bu soruyu sormak, sorunsuz senaryoyu ne kadar tıklarsam tıklayayım bulamayacağım şeyleri buldu.

## Güncelleme, 8 Aralık 2026

Bu yazıdaki iki şey o günden beri değişti.

- **Giriş sınırları** artık her worker’ın kendi belleğinde değil. Sayaçlar bütün worker’ların paylaştığı bir Supabase tablosunda duruyor. Anahtar olarak okul numarasının, öğretmen kodunun ya da IP adresinin HMAC’i kullanılıyor; ham değer hiç saklanmıyor. Tabloya ulaşılamazsa uygulama girişi bozmak yerine yeniden bellekte sayıyor ve bir uyarı logluyor.
- **Eve gönderilen fotoğrafın** önünde artık ikinci bir engel var. Öğretmen QR kodu açarken konum doğrulamasını açabiliyor. Dersliğin konumu imzalı token’a giriyor ve okutma ancak öğrencinin telefonu dersliğe yaklaşık 150 metre artı iki cihazın konum hassasiyeti kadar yakınsa sayılıyor. Öğrencinin konumu saklanmıyor.

## Güncelleme, 15 Aralık 2026

İkinci bir güvenlik incelemesi iki sorun daha buldu. İkisi de düzeldi.

- **Giriş sınırı öğrenciye karşı kullanılabiliyordu.** Beş yanlış şifre hesabı herkese kilitliyordu. Bir okul numarasını bilen herkes, numaranın sahibini örneğin dersten hemen önce dışarıda bırakabilirdi. Artık beş hatalı deneme, hesabı yalnızca denemelerin geldiği IP adresi için kilitliyor. Ayrı bir sınır da bütün adreslerden gelen hataları birlikte sayıyor ve 30’da duruyor; böylece çok sayıda yerden tahmin etmek de engelleniyor. Yayındaki sürümde IP adresi başına sınır 20’den 100’e çıktı, çünkü bütün bir sınıf aynı adresi paylaşabiliyor.
- **Excel dışa aktarımı isimlere güveniyordu.** Öğrenciler kayıt olurken adlarını kendileri yazıyor. Dosyayı yazan kütüphane, `=` ile başlayan metni formüle çeviriyor; yani `=HYPERLINK(...)` gibi bir ad, öğretmenin tablosunda çalışan bir formüle dönüşürdü. Artık metin metin olarak kalıyor. Bir test de böyle adları dışa aktarıp dosyada hiç formül olmadığını kontrol ediyor.

İlki, yukarıdaki sorunun benim kendi düzeltmeme sorulmuş hâli: dürüst olmayan biri bu özellikle ne yapabilir?
