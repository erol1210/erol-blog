---
title: Sunucumuz Discord’a ulaşamadı, bütün eklentiler de onunla gitti
description: Oyun sunucumuzun makinesi yarım saat boyunca Discord’a ulaşamadı. Discord’la hiç ilgisi olmayan takım dengeleme ve spawnkill koruması da durdu. İki ayrı hata vardı ve biri kendi koyduğum güvenlik ağının arkasına saklanmıştı.
date: 2026-12-15
tags: [squadjs, nodejs, reliability]
---

Bir Squad oyun sunucusu için eklentiler yazıyorum. Bunlar, sunucunun logunu ve uzak konsolunu takip eden açık kaynaklı bir çatının, [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS)’in içinde çalışıyor. Yeni oyuncuları karşılıyor, takımları dengeliyor, spawnkill ve teamkill durumlarında devreye giriyorlar. Birkaçı Discord’a da mesaj yazıyor.

13 ve 14 Aralık’ta makinenin discord.com bağlantısı koptu; biri 25, diğeri 8 dakika sürdü. Discord mesajlarının eksik kalmasını beklerdim. Oysa SquadJS tamamen düştü. 52 kez yeniden başlatıldı ve Discord geri gelene kadar, onunla hiç konuşmayanlar dahil, hiçbir eklenti çalışmadı.

Birbirinden ayrı iki sebep vardı.

## Kimsenin dinlemediği hata

Node.js’te dinleyicisi olmayan bir `error` olayı istisna olarak fırlatılır, kimsenin yakalamadığı bir istisna da süreci bitirir. Kütüphaneler bunu bilir ve bir dinleyici ekler. Sorun, onu fazla erken kaldırdıklarında başlıyor.

discord.js, Discord’a açık bir WebSocket tutuyor. Bir bağlantıdan vazgeçtiğinde `@discordjs/ws` paketinde, kısaltılmış hâliyle, şu oluyor:

```js
const shouldClose = this.connection.readyState === WebSocket.OPEN;
if (shouldClose) {
  // close the socket and wait for it
}
this.connection.onerror = null;
```

Hâlâ bağlanmaya çalışan bir soket açık sayılmaz, bu yüzden kapatılmıyor. Yalnızca hata dinleyicisini kaybediyor. Arka planda denemeyi sürdürüyor ve bir süre sonra `Opening handshake has timed out` diyor. O anda artık dinleyen kimse yok ve bütün süreç sona eriyor.

Discord cevap verdiği sürece bu hiç görünmüyor. Görünmesi için bağlantıyı reddetmeden yutan bir ağ gerekiyor.

## Düzgün kapanış gibi görünen çökme

Çökmeden sonra servis yöneticisi SquadJS’i yeniden başlattı. Bu kez ikinci sorun devreye girdi. SquadJS, Discord’a açılış sırasında, daha hiçbir eklenti çalışmazken giriş yapıyor. Giriş başarısız oldu ve hata en tepeye, `main()`’e kadar çıktı.

Bir eklentinin bir köşesinde başarısız olan bir promise her şeyi düşürmesin diye oraya bir süre önce bir koruma koymuştum:

```js
process.on('unhandledRejection', (reason) => {
  console.error(`Caught, keeping the process alive: ${reason}`);
});
```

Bu hatayı da yakaladı. Ama açılış çoktan yarıda kalmıştı ve ayakta tutulacak bir şey yoktu. Node’un yapacak işi kalmadı ve süreç 0 koduyla, yani “bitti, her şey yolunda” diyerek kapandı. Otuz saniye sonra servis yöneticisi yeniden denedi ve Discord dönene kadar böyle sürdü.

## Discord olmadan açılmak

İlk düzeltme küçük. Bir WebSocket hata bildirir ve dinleyicisi yoksa hata loga yazılıyor, süreç devam ediyor:

```js
const emit = WebSocket.prototype.emit;
WebSocket.prototype.emit = function (event, ...args) {
  if (event === 'error' && this.listenerCount('error') === 0) {
    log(`WebSocket error without a listener: ${args[0]?.message}`);
    return false;
  }
  return emit.call(this, event, ...args);
};
```

Dinleyicisi olan soketler eskisi gibi davranıyor. Önemli olan ayrıntı, *hangi* `WebSocket` olduğu: `ws` paketinin birkaç sürümü yan yana kurulu, bu yüzden kod, discord.js’in kendi kullandığı kopyayı bulup onu değiştiriyor. Başka birini değiştirmek hiçbir işe yaramazdı ve bunu bana söyleyen bir şey de olmazdı.

İkinci düzeltme işlerin sırasını değiştiriyor. SquadJS artık Discord’u 15 saniye bekliyor. Bu yetmezse onsuz açılıyor ve arka planda 30 saniyede bir denemeyi sürdürüyor. Giriş başarılı olunca, kanallarını bulabilsinler diye yalnızca Discord kullanan eklentiler yeniden hazırlanıyor. Diğerlerine dokunulmuyor.

İki ayrıntı, fikrin kendisinden uzun sürdü:

- **Her hata beklemeye değmez.** Yanlış bir token ya da eksik bir izin kendiliğinden düzelmez. Açılışta bunlar SquadJS’i hâlâ açık bir hatayla durduruyor, arka planda ise denemeleri bitiriyor.
- **Başarısız giriş iz bırakıyor.** Giriş başarısız olunca discord.js istemcisini yok ediyor ve sonraki başarılı girişin geri almadığı bir bayrak bırakıyor. İstemci bağlı oluyor ama sonsuza kadar hazır olmadığını söylüyor. Kod her denemeden önce bu bayrağı sıfırlıyor.

## Kesintiyi Discord olmadan test etmek

İşe yarayıp yaramadığını öğrenmek için bir sonraki kesintiyi beklemek istemedim. Test gerçek discord.js’i kullanıyor, ama onu `127.0.0.1` üzerinde açılıp kapatılabilen küçük, sahte bir Discord’a yönlendiriyor. Discord yokken başlıyor, oyun eklentilerinin yine de hazır olduğunu kontrol ediyor, Discord’u geri getiriyor ve yalnızca Discord eklentilerinin yeniden hazırlandığına bakıyor.

Çökme için başka bir yol gerekti, çünkü bir test, sınadığı şey kendisini öldürüyorsa sonucu bildiremez. Bu yüzden ikinci bir Node süreci başlatıyor, hiç cevap almayacak bir soket açıyor ve hata dinleyicisini kaldırıyor. Koruma yokken bu sürecin `Opening handshake has timed out` ile ölmesi gerekiyor. Koruma varken ayakta kalması gerekiyor. İlk yarı da ikincisi kadar önemli: süreç koruma olmadan da ayakta kalsaydı test hiçbir şey kanıtlamazdı.

Düzeltme 15 Aralık’ta canlıya geçti.

## Bundan ne öğrendim

Discord’u bir çıkış, mesajların gittiği bir yer sanıyordum. Kodda ise bir ön koşuldu: o cevap vermeden hiçbir şey başlamıyordu. Buna kimse karar vermemişti. Yalnızca işlerin yazıldığı sıra öyleydi.

Diğer ders kendi korumamla ilgili. Süreci ayakta tutmak için oradaydı, burada ise başarısız bir açılışı başarı gibi görünen bir kapanışa çevirdi. Bir hatayı yakalamak, onu çözmek demek değil.
