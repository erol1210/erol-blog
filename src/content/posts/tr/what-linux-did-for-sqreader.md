---
title: Linux’un sqreader için sessizce yaptıkları
description: sqreader, Squad maçlarını oyun sunucusunun belleğini okuyarak kaydediyor ve yalnızca Linux’ta çalışıyordu. Windows’a taşımak, Linux’un kimse yazmadan onun için yaptığı her şeyi yeniden kurmak demekti.
date: 2026-12-02
tags: [sqreader, windows, unreal-engine]
---

sqreader, Çağrı Anıl Okumuş’un projesi. Çalışan bir Squad sunucusunun belleğini saniyede yaklaşık iki kez okuyor. Unreal Engine’in nesne tablolarında oyuncuları, araçları, ele geçirme bölgelerini ve işaretleri tanıyor, her maçı bir tekrar dosyasına ve bir istatistik veritabanına yazıyor. Oyuna hiçbir şey yazmıyor. Yalnızca Linux’ta çalışıyordu.

Oynadığımız sunucu Windows’ta çalışıyor, ben de onu Windows’a taşıdım. Windows desteği ana projeye henüz birleştirilmedi, ama sunucumuzda sorunsuz çalışıyor. İşin çoğu Linux çağrılarını Windows çağrılarına çevirmek değildi. Asıl iş, Linux’un okuyucu için yaptığı ama kimsenin bir yere yazmadığı şeyleri bulmaktı.

## Belleği okumak, yalnızca okumak

Linux’ta okuyucu `/proc/<pid>/mem` dosyasını açıp ondan okuyor. Hangi adres aralıklarının var olduğunu `/proc/<pid>/maps` söylüyor. Windows’ta `/proc` yok. Aynı işi bir süreç tanıtıcısı (handle) üzerinden `ReadProcessMemory` ve bölge listesi için `VirtualQueryEx` yapıyor. İkisini de mevcut `ProcessMemory` sınıfının arkasına koydum ve bölgeleri öncekiyle aynı biçimde döndürdüm. Böylece bu sınıfın üstündeki hiçbir kod hangi sistemde çalıştığını bilmiyor.

Tanıtıcı yalnızca `PROCESS_VM_READ | PROCESS_QUERY_INFORMATION` ile açılıyor. Tanıtıcıda yazma yetkisi yoksa Windows onun üzerinden yapılan her yazmayı reddediyor. Böyle bir sözü yorum satırında vermek kolay, o yüzden bir test bunu çekirdeğe soruyor: okuyucu üzerinden bir alt süreç açıyor, okuyucunun kendi tanıtıcısıyla `WriteProcessMemory` çağırıyor ve 5 numaralı hatayı, erişim reddini bekliyor.

## Aynı adlı iki süreç

Windows’taki bir Squad sunucusunda `SquadGameServer.exe` adlı iki program var: kurulum klasöründe bir başlatıcı ve onun `SquadGame\Binaries\Win64\` altında başlattığı asıl sunucu. İkisi de süreç listesinde görünüyor ve ikisi de `-Port=` argümanını taşıyabiliyor. Oyun yalnızca ikincisinin belleğinde. Okuyucu sadece `Binaries` altındaki süreci alıyor, komut satırında ayarlanan port olanı seçiyor ve o sunucu çalışmıyorsa bekliyor. Aynı makinedeki başka bir sunucuya asla geçmiyor.

## Unreal Engine tablolarını nerede tutuyor

Herhangi bir şeyi bulmak için okuyucunun önce motorun iki global tablosuna ihtiyacı var: her nesneyi tutan `GUObjectArray` ve her adı tutan `FNamePool`. Linux’ta ikisi de anonim, yazılabilir bellek taranarak bulunuyordu. Windows’ta bu tarama adların ilk bloğunu buluyor, ama ona işaret eden tabloyu hiç bulamıyordu. Sebebi şu: `FNamePool`, `.exe`’nin kendi veri bölümündeki statik bir değişken. Windows’ta bu bellek bir dosyaya bağlı, anonim değil, dolayısıyla tarama oraya hiç bakmıyordu.

Bulunduktan sonra da her alan yanlış okunuyordu. Ad ayırıcısı, Unreal’ın okuyucu-yazıcı kilidiyle başlıyor ve bu kilit platform ne sunuyorsa o: Linux’ta `pthread_rwlock_t`, 56 bayt; Windows’ta `SRWLOCK`, 8 bayt. Kilitten sonraki her alan 48 bayt kayıyor. Ofsetler artık sabit olarak yazılmıyor, kilidin boyutundan hesaplanıyor.

Windows ayrıca `.exe`’yi her başlangıçta rastgele bir adrese yüklüyor. Okuyucu bulduğu adresleri modülün başlangıç adresine göre önbelleğe alıyor, böylece önbellek yeniden başlatmadan sonra da geçerli kalıyor.

## Tek bir tabloyu bulmak için on dakika

Gerçek bir Windows sunucusunda `GUObjectArray`’in ilk bulunuşu on dakikadan uzun sürdü. Aynı kod Linux’ta hızlıydı.

`VirtualQueryEx` belleği `/proc/<pid>/maps`’ten çok daha ince bölgelere ayırıyor: bir Squad sunucusunda yaklaşık 45.000 bölge. Arama binlerce aday işaretçiyi kontrol ediyor ve her biri için “bu adres hangi bölgede?” sorusunu listeyi baştan yürüyerek soruyordu. Linux’un bildirdiği çok daha az bölgeyle bu önemli değildi. 45.000 bölgeyle önemliydi. Bölgeler hiçbir zaman üst üste binmiyor, dolayısıyla başlangıç adresleri üzerinde ikili arama tam olarak aynı cevabı veriyor. Bu değişiklikten sonra `GUObjectArray` 0,8 saniyede bulundu.

Aynı ince bölünme ikinci, daha sessiz bir soruna da yol açtı. `.exe`’nin veri bölümü yaklaşık 150 ayrı bölge olarak geliyordu ve bir bölge sınırından geçen tablo gözden kaçıyordu. Bitişik bölgeler artık taramadan önce birleştiriliyor.

## Kimsenin yazmadığı şeyler

- **Log döndürme.** Okuyucu, öldürme akışı için sunucunun logunu takip ediyor. Sunucu yeniden başlarken logun adını değiştiriyor. Linux’ta başka bir sürecin açık tuttuğu dosyanın adını değiştirebilirsiniz. Windows’ta Python’un `open()`’ı buna izin vermiyor, bu yüzden okuyucu logu açık tutarken sunucu `WinError 32` ile hata veriyordu. Okuyucu artık logu `FILE_SHARE_DELETE` ile açıyor ve mevcut döndürme kontrolü yeni dosyayı takip ediyor.
- **BOM’lu bir ayar dosyası.** Windows PowerShell 5.1, UTF-8’i bayt sırası işaretiyle (BOM) yazıyor. Python’un `json` modülü dosyayı reddediyordu ve okuyucu, oyun portu dahil, dosyayı sessizce yok sayıyordu. Artık dosyayı `utf-8-sig` olarak okuyor.
- **systemd yok.** Linux’ta okuyucuyu systemd yeniden başlatıyor, loglarını topluyor ve işlemci kullanımını sınırlıyor. Windows’ta bunu artık küçük bir gözetmen yapıyor. Okuyucu kapanınca onu yeniden başlatıyor, boyutla döndürülen loglar yazıyor ve her şeyi normalin altında önceliğe sahip bir Windows job object içinde çalıştırıyor. Job object, okuyucuyu tek bir çekirdeğin %50’siyle sınırlıyor; Linux servisindeki sınırla aynı. Gözetmen kapanınca job object da kapanıyor ve okuyucuyu da götürüyor, geride çalışan hiçbir şey kalmıyor.
- **Yetim süreçler.** Linux’ta ebeveyni ölen bir alt süreç başka bir sürece devrediliyor ve eski kod bunu fark ediyordu. Windows bunu hiç yapmıyor, bu yüzden işçi süreç artık ebeveyninin hayatta olup olmadığını doğrudan kontrol ediyor.
- **Kendini güncelleme.** Windows’ta çalışan bir `.exe` değiştirilemiyor, bu yüzden orada kendini güncelleme kapalı.

257.000 oyun nesnesi olan boş bir sunucuda ölçüldüğünde okuyucu tek bir çekirdeğin yaklaşık %22’sini ve 141 MB bellek kullanıyor.

## Sunucu sağlayıcısının incelemesi

Sunucumuzu barındıranlar paketi okudu ve iyi sorular sordu. İlki, neden `SeDebugPrivilege`’ı açtığıydı. Bu ayrıcalık bir sürecin makinedeki neredeyse her süreci açabilmesini sağlıyor.

Buna ihtiyacı yoktu. Okuyucu oyun sunucusuyla aynı hesapla çalışıyor ve kendi süreçlerinizi okumak özel bir yetki gerektirmiyor. Artık her komutun yaptığı ilk iş bu ayrıcalığı kendi token’ından `SE_PRIVILEGE_REMOVED` ile kaldırmak; yani bir daha açılamıyor. Başlattığı her süreç token’ı bu ayrıcalık olmadan devralıyor. Logun ilk satırları ayrıcalığın kaldırıldığını mı yoksa hiç olmadığını mı yazıyor.

İnceleme birkaç değişikliğe daha yol açtı. Port dışarıdan erişilebilir olduğunda, bellek adreslerini gösteren sağlık kontrolü adresini kapatan bir seçenek var artık. Ctrl+Break, okuyucu sessizken bile yarım saniye içinde işleniyor. Bir de paketin makinede tam olarak ne yaptığını ve ne yapmadığını anlatan bir belge var.

Daha önce bir `diagnose` komutu da eklemiştim. Hesabı, oyun sürecini, bellek erişimini, oyunun sürümünü ve logu kontrol ediyor; `--deep` ile tabloları bulup tek bir anlık görüntü okuyor. İlk hatada durmuyor, böylece tek çalıştırma bütün tabloyu veriyor. Aynı makinede başka sunucular varsa onları yalnızca sayı olarak bildiriyor: ne yol ne komut satırı.

## Bundan ne öğrendim

Bir taşıma işi, sahip olduğunuzu bilmediğiniz varsayımların listesidir. `/proc`, açık dosyaların adını değiştirmek, systemd, süreç devri: Linux sürümü bunların hepsine yaslanıyordu ve hiçbiri kodda yazmıyordu. İşin en iyi kısmı başkasının incelemesinden çıktı. “Bunun neden bu ayrıcalığa ihtiyacı var?” sorusu okuyucuya eskisinden daha az yetki bıraktı ve yaptığı hiçbir şey bozulmadı.
