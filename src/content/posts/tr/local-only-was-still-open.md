---
title: Yalnızca benim bilgisayarımda, ama başka sitelere de açık
description: FF kendi bilgisayarımda çalışıyor ve ağdan kimse ona ulaşamıyor. Unuttuğum şey tarayıcıydı; açtığım her sayfanın kodunu çalıştırıyor. İki eski numara, onları durduran iki kontrol ve neden birbirlerine ihtiyaç duydukları.
date: 2026-12-15
tags: [ff, security, browser]
---

FF, daha önce de yazdığım [nakit tahmin aracı](/erol-blog/tr/posts/walk-forward-not-k-fold/). Kendi bilgisayarımda çalışıyor ve henüz girişi yok: her istek yerel yönetici sayılıyor. Bu beni rahatsız etmiyordu, çünkü sunucu yalnızca `127.0.0.1`’i dinliyor. Ağdaki başka hiçbir makine ona bağlanamıyor.

Aralık’ta kimin hangi şirketi görebileceğine karar veren kodu inceledim ve o kodda sorun yoktu. Bulduğum iki sorun onun önündeydi. Başka makineler `127.0.0.1`’e ulaşamıyor ama tarayıcım ulaşabiliyor ve tarayıcım açtığım her sayfanın kodunu çalıştırıyor.

FF’te şimdiye kadar yalnızca örnek veri vardı, yani kaybedilen bir şey olmadı. İçinde gerçek bir şirketin hesapları olsaydı bu başka bir yazı olurdu.

## Okuyamadan göndermek

İlk numara için herhangi bir sitede birkaç satır yetiyor:

```js
const form = new FormData();
form.append('file', new Blob(['date,amount\n2026-12-01,1']), 'x.csv');
fetch('http://127.0.0.1:8000/companies/<id>/uploads', { method: 'POST', body: form });
```

Eskiden bunu CORS’un engellediğini sanıyordum. Engellemiyor. CORS, sayfanın cevabı *okuyup* okuyamayacağına karar veriyor. Bazı isteklerde, örneğin JSON gönderenlerde, tarayıcı önce sunucudan izin istiyor. Dosya yükleme bunlardan değil: web sayfaları başka sitelere CORS’tan çok önce de form gönderebiliyordu, bu yüzden istek sorulmadan yola çıkıyor.

Küçük bir test sunucusunda denedim. Sayfa `Failed to fetch` görüyor, yani reddedilmiş gibi duruyor. Dosya yine de kaydedilmişti.

FF’te sayfanın bir de şirketin kimliğini bilmesi gerekirdi ve bu uzun, rastgele bir değer. Bu, ikinci numaraya kadar insanın içini rahatlatıyor.

## Aynı site olmak

Tarayıcılar siteleri kökenlerine göre ayırıyor: protokol, ad ve port. Ad DNS’ten soruluyor ve DNS’in ne cevap vereceğine alan adının sahibi karar veriyor.

Yani kötü niyetli bir sayfa `evil.example` adresinden yüklenebilir, sahibi de sonradan `evil.example`’ın adresini `127.0.0.1` yapabilir. Sayfanın bir sonraki isteği benim bilgisayarıma gelir. Tarayıcı için değişen bir şey yok. Hâlâ aynı site kendisiyle konuşuyor, bu yüzden CORS devreye girmiyor ve sayfa her şeyi okuyabiliyor: şirket listesini, kimliklerini ve bakiyelerini. Buna DNS rebinding deniyor.

## İki kontrol

İstek kendini ele veriyor. Tarayıcı hâlâ `evil.example` ile konuştuğunu sanıyor ve bunu `Host` başlığında söylüyor. FF artık yalnızca tanıdığı adlara cevap veriyor. FastAPI’nin üzerine kurulduğu Starlette’te bu kontrol hazır:

```python
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost"],
)
```

Yükleme için ikinci bir başlık var. Bir sayfa başka bir siteye böyle bir istek gönderdiğinde tarayıcı, sayfanın kendi adresini taşıyan bir `Origin` ekliyor ve sayfa bunu değiştiremiyor. FF, bir şeyi değiştirecek her istekte buna bakıyor; `Origin` ne FF’in kendisi ne de kısa bir listedeki adreslerden biriyse isteği reddediyor:

```python
own = urlsplit(origin).netloc == host
if own or origin in allowed_origins:
    return await self.app(scope, receive, send)
```

İki kontrolün birbirine ihtiyacı var. Rebinding’den sonra `Origin` de `Host` da `evil.example` diyor, yani ikinci kontrol buna itiraz etmezdi. Onu yalnızca tanınan adlar listesi durduruyor. Liste de yüklemeye karşı işe yaramıyor, çünkü o istek gerçekten `127.0.0.1`’e gönderiliyor.

`Origin` taşımayan istekler hâlâ geçiyor. Bunlar betiklerden ve komut satırı araçlarından geliyor; tarayıcımdaki bir web sayfası değiller.

Bir test zor durumları gönderiyor: `127.0.0.1.evil.example`, yerel ağdan bir adres, doğru ad ama yanlış port ve `null` olan bir `Origin`.

## Tarayıcı artık ne yapıyor

Tarayıcılar bu boşluğu kendileri de kapatmaya başladı. [Chrome 142’den beri](https://developer.chrome.com/blog/local-network-access), herkese açık bir site yerel ağa ya da bilgisayarın kendisine bağlanmadan önce izin soruyor. Bu iyi bir değişiklik, yine de kontrollerin FF’te olmasına seviniyorum. O soru hangi tarayıcının kullanıldığına ve birinin neye tıkladığına bağlı. Sunucu ise doğrudan hayır diyebiliyor.

## Düzeltmenin kendi tuzağı vardı

Adlar listesi gerçek bir sunucu için `FF_ALLOWED_HOSTS` adlı bir ayarla değiştirilebiliyor. İlk yazdığım yönerge, oraya sunucunun adını koymayı söylüyordu. Oysa bu ayar varsayılan listenin *yerine geçiyor*; yönergeye uyan bir sunucu `127.0.0.1`’i reddederdi. Sunucunun kendi sağlık kontrolü, izlemesi ve yedekleme betiği de tam bu adresi kullanıyor. Sunucu çalışıyor olacak ama kendini bozuk diye bildirecekti.

Yönergeyi henüz kimse uygulamamıştı. Artık `127.0.0.1` ve `localhost`’un listede kalması gerektiğini söylüyor ve kopyalanacak bir örnek veriyor.

## Bundan ne öğrendim

“Yalnızca yerelde çalışıyor” ağı anlatan bir cümle. Aynı bilgisayardaki programlar hakkında bir şey söylemiyor ve onlardan birinin işi başkalarının kodunu çalıştırmak. FF’in başka bir yere gitmeden önce hâlâ bir girişe ihtiyacı var, bu iki kontrol o zaman da kalacak.

`localhost`’ta parolasız çalışan bir aracınız varsa soru basit: `Host` başlığında hiç duymadığı bir ad gelince ne cevap veriyor?
