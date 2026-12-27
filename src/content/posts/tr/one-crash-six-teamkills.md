---
title: Tek bir helikopter kazası altı teamkill sayıldı
description: Oyun sunucumuz bir rauntta altı teamkill yapan oyuncuyu atıyor. İçinde altı takım arkadaşıyla düşen bir pilot bu sayıya bir anda ulaştı. Eklentinin artık tek bir kazayı altı atıştan nasıl ayırdığı ve neden atmadan önce uyardığı.
date: 2026-12-26
tags: [squadjs, moderation, testing]
draft: true
---

Bir Squad oyun sunucusu için eklentiler yazıyorum. Bunlar, sunucunun logunu ve uzak konsolunu takip eden [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS)’in içinde çalışıyor. [Geçen sefer](/erol-blog/tr/posts/when-discord-was-unreachable/) Discord gidince hepsinin nasıl durduğunu yazmıştım. Bu yazı tek bir eklenti ve tek bir sayı hakkında.

Eklenti, kendi takımını tekrar tekrar öldüren oyuncuları sunucudan atıyor. Squad’da dost ateşi var, yani bazı teamkill’ler oyunun parçası. Bir rauntta birkaç tane kazadır. Bir rauntta çok sayıda olursa genelde kaza değildir. Kural basitti: bir rauntta altı teamkill, oyuncu atılır. Eğitim haritası Jensen’s Range’de sınır 20.

## Altısı birden

Her teamkill bir sayılıyordu. Eklenti her oyuncu için bir sayaç tutup sınırla karşılaştırıyordu:

```js
const count = (this.tkCounts.get(attacker.eosID) || 0) + 1;
this.tkCounts.set(attacker.eosID, count);
```

Tüfek için bu sorun değil. Helikopter için sorun. Kabini dolu bir pilot düştüğünde, her dost yolcu pilotun teamkill’i sayılabiliyor. Altı yolcu, tek bir hata ve pilot bu yüzden atılıyordu. Kısa düşen bir havan mermisi, bir topçu atışı, dolu bir odaya atılan el bombası ya da kasasında bir manga varken devrilen bir kamyon için de aynısı geçerli.

Atılma mesajı İngilizceydi, “Rejoin anytime”, üstelik diğer mesajları Türkçe olan bir sunucuda. Bir oyuncuya sınıra ne kadar yaklaştığını söyleyen hiçbir şey de yoktu.

## Tek olay, tek puan

Eklenti artık öldürmenin neyle olduğuna bakıyor. Log her teamkill için silahın adını veriyor, eklenti de bunları iki türe ayırıyor: doğrudan atış ve aynı anda birden çok kişiyi vurabilen her şey. İkinci tür, silah ve araç adları üzerinde uzun bir düzenli ifade. Kısaltılmış hâli:

```js
const AREA_WEAPON_PATTERN =
  'nullptr|Proj|Frag|Grenade|Mortar|Artillery|Rocket|Mine|Explosive|' +
  'Crash|Vehicle|Heli|UH60|Truck|Logi|BTR|BMP|LAV|Stryker|...';
```

Silah adı olmayan bir teamkill de, ki bazı kazalar böyle görünüyor, ikinci türe giriyor.

İkinci türden teamkill’ler ilkinden sonraki beş saniye içinde gelirse tek bir olay sayılıyor ve bir olay bir puan tutuyor:

```js
if (area && burstMs > 0 && last && last.area && now - last.start <= burstMs) {
  entry = last;
  entry.tks += 1;
  entry.last = now;
} else {
  entry = { start: now, last: now, tks: 1, points: 1, area, ... };
  rec.entries.push(entry);
}
```

Süre, olayın son teamkill’inden değil ilkinden ölçülüyor. Yani art arda gelen patlamalar uzun tek bir olaya dönüştürülemiyor. Her dakika kendi tarafına bir mermi düşüren bir havan ekibi yine her dakika bir puan topluyor ve yine altıda atılıyor.

## Atmak yerine adminlere sormak

Dört ya da daha fazla takım arkadaşını aynı anda öldüren bir kaza yine de bakılmaya değer. Bir kaza olabilir, ya da biri kendi mangasının üstüne bilerek sürmüş olabilir. Eklenti bu farkı anlayamıyor, o yüzden denemiyor da. Kimseyi atmıyor, onun yerine adminler için Discord’a bir mesaj gönderiyor: kim olduğu, hangi silah ya da araç, kaç takım arkadaşı ve bunun tek olay sayıldığı. Kararı bir insan veriyor.

Eklenti birini attığında da Discord raporu artık puanların nasıl biriktiğini gösteriyor: kaç doğrudan atış, içinde kaç teamkill olan kaç patlayıcı ya da araç olayı ve kaçı için özür dilendiği.

## Özür yarım sayılıyor

Sunucudaki başka bir eklenti, teamkill’den sonra oyuncudan zaten özür istiyor. Oyuncu sohbete `!srytk` yazıyor ve bu kurbana iletiliyor. Bir teamkill anlaşmalı olarak da işaretlenebiliyor. İkisi de artık atma eklentisine bir olay olarak ulaşıyor ve henüz affedilmemiş son teamkill yarım puan sayılıyor:

```js
entry.forgiven = true;
entry.points = entry.points * (Number.isFinite(w) ? w : 0.5);
```

İki özürlü altı doğrudan teamkill beş puan ediyor, yani atılma yok. Yedincisinde var.

İki değişiklik daha uzun bir rauntun tuzağa dönüşmesini engelliyor. Yalnızca son 20 dakika sayılıyor ve her yeni rauntta sayaç sıfırdan başlıyor. Ayrıca atılmaya yol açacak teamkill’den önce oyuncu ekranında bir kez Türkçe bir uyarı görüyor: sınıra geldi, altıda beş, bir teamkill daha atılmak demek. Atılma mesajı da artık Türkçe ve geri gelebileceğini söylüyor.

## Sunucusuz test

Bunların hepsi olaylarla çalıştığı için testin bir oyuna ihtiyacı yok. Node’un `EventEmitter`’ından sahte bir sunucu kuruyor, eklentinin konsoldan ve Discord’a ne göndereceğini kaydediyor ve ona silah adı ve zamanıyla teamkill’ler veriyor. Sekiz durum:

- iki saniye içinde bir `BP_UH60_C` içindeki altı yolcu: atılma yok, adminlere tek mesaj;
- havan, el bombası, Hydra roketi, C4 ve hiç silah adı olmadan üçer teamkill: her seferinde bir puan;
- yirmi saniye arayla altı tüfek teamkill’i: beşte bir uyarı, altıda atılma ve mesajda artık “Rejoin” yok;
- birer dakika arayla altı havan teamkill’i: yine atılma;
- beş teamkill, 25 dakika sonra bir altıncı: bir puan, atılma yok;
- iki özürlü altı teamkill: atılma yok, yedincide atılma;
- Jensen’s Range’de on teamkill: atılma yok, yeni raunt sayacı temizliyor;
- sekiz teamkill yapan bir admin: eskisi gibi yok sayılıyor.

Testler her push’ta GitHub Actions’ta, sunucudakiyle aynı sürümde temiz bir SquadJS kopyasına karşı çalışıyor.

## Bundan ne çıkardım

“Altı teamkill” adil bir kural gibi gelmişti, çünkü aklımda altı atış vardı. Sayı doğruydu. Sayılan şey yanlıştı. Tek bir olay altı karar gibi sayılıyordu.

Öbür değişiklik daha küçük ve oynayanlar için muhtemelen daha önemli. Uyarmadan atan bir kural, sayı ne kadar adil olursa olsun rastgele hissettiriyor. Sınırdan bir adım önce gelen bir uyarı, onu uyulabilecek bir kurala dönüştürüyor.
