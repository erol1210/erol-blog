---
title: PDF çevirmenim her sayfanın fotoğrafını basıyormuş
description: PDF çevirmenimin ilk sürümü her sayfayı düşük çözünürlüklü bir görüntüye çeviriyor, metni beyaz kutularla kapatıyor ve çeviriyi üstüne 6 punto yazıyordu. Yeni sürüm metni bunun yerine vektörel sayfada nasıl değiştiriyor.
date: 2026-12-02
tags: [pdf-translator, pdf, testing]
---

PDF Translator, PDF’leri kendi bilgisayarınızda çeviriyor ve düzeni korumaya çalışıyor. Metin bloklarını PyMuPDF ile okuyor, açık Helsinki-NLP MarianMT modelleriyle çeviriyor ve çevrilmiş bir PDF ile düzenlenebilir bir Word dosyası yazıyor. Taranmış sayfalar OCR’dan geçiyor. İlk sürümü 2025’in sonlarında yazdım.

Çıktı ilk bakışta iyi görünüyordu. Bir yıl sonra projeye döndüğümde hiçbir şeyi değiştirmeden önce testler yazdım. Testler, hiç de iyi olmadığını gösterdi.

## İlk sürüm bir sayfayı nasıl çiziyordu

Eski kod her sayfa için üç şey yapıyordu:

1. orijinal sayfayı bir görüntüye çeviriyor ve bu görüntüyü yeni bir sayfanın arka planı yapıyordu;
2. her metin bloğunun üstüne beyaz bir dikdörtgen çiziyordu;
3. çeviriyi bu dikdörtgenin içine yazıyordu.

Görüntü `get_pixmap()` ile, çözünürlük belirtilmeden üretiliyordu. PyMuPDF’in varsayılanı 72 dpi. Yani çevrilmeyen her şey 72 dpi’lık bir resme dönüşüyordu: logolar, mühürler, tablo çizgileri, sayılar, imzalar. Hiçbirini seçemiyor ya da aratamıyordunuz ve yakınlaştırır yakınlaştırmaz bulanıklaşıyordu. Beyaz dikdörtgenler ayrıca metnin altında ne varsa siliyordu: renkli zeminleri, bir tablo hücresinin çizgilerini.

## Her şey 6 puntoydu

Font boyutunun da kendi hatası vardı. Kod, çevirinin kutusuna hâlâ sığdığı en büyük boyutu arıyordu:

```python
leftover = tp.insert_textbox(r, tx, fontsize=mid, ...)
if leftover == 0:
    best = mid
```

`insert_textbox`, metin sığdığında artan yüksekliği, sığmadığında negatif bir sayı döndürüyor. Bu değer neredeyse hiçbir zaman tam olarak sıfır değil. Dolayısıyla arama hiç başarılı olmuyordu ve her blok denenen en küçük boyutta çiziliyordu: 6 punto. Bir çeviri 6 puntoda da sığmıyorsa kod beyaz kutuyu zaten çizmiş oluyordu ve metnin yerinde boş, beyaz bir delik kalıyordu.

Bunu testleri önce yazarak buldum. On tanesi *katı beklenen başarısızlık* (strict xfail) olarak işaretliydi: her biri doğrulanmış bir hatayı tarif ediyor ve hata durdukça başarısız oluyordu. Font boyutu bunlardan biriydi. Diğerleri: URL’ler ve e-posta adresleri çeviriden önce yer tutucularla değiştiriliyor ama hiç geri konmuyordu, PDF satırları boşluksuz birleştiriliyordu, Word çıktısı görsel içeren her PDF’te çöküyordu. Düzeltmeler bir sonraki commit’te geldi ve her test beklenen başarısızlıktan düz geçişe döndü.

## Metni vektörel sayfada değiştirmek

Yeni sürüm fotoğraf çekmiyor. Orijinal sayfayı vektörleriyle birlikte olduğu gibi kopyalıyor, orijinal metni *redaction* ile siliyor ve çeviriyi aynı kutuya yazıyor. Redaction, PDF’te bir alandakini yalnızca örtmenin değil, gerçekten silmenin yolu. Görseller ve çizimler açıkça korunuyor, böylece tablolar, zeminler ve logolar oldukları gibi kalıyor; sayfa keskin ve aranabilir kalıyor.

İlk deneme fazla siliyordu. PyMuPDF her metin satırı için bir kutu bildiriyor ve bu kutular üstteki ve alttaki satırlarla biraz üst üste biniyor. MuPDF, bir redaction alanına değen her karakteri siliyor. Bu yüzden bir satırı silmek, altındaki satırı da siliyordu. Çözüm, her satır kutusunun yalnızca orta bandını silmek ve üstteki ve alttaki dörtte biri bırakmak. Bu bant satırdaki her karakterden hâlâ geçiyor, MuPDF’in onları silmesi için bu yeterli, ve artık komşu satırlara ulaşmıyor.

![Uydurma bir Türkçe faaliyet belgesi ve aracın ondan ürettiği İngilizce PDF: başlık, renkler, tablo ve imza yerinde kalıyor.](../../../assets/work/pdf-1.png)

Sonucu orijinale benzeten birkaç ayrıntı daha var:

- **Renk ve boyut.** Çeviri orijinal metin rengini koruyor ve hiçbir zaman orijinal boyuttan büyük çizilmiyor.
- **Tablo hücreleri.** PyMuPDF bazen bütün bir tablo satırını tek blok olarak döndürüyor. Satırları yan yana duran ya da aralarında büyük boşluk olan bloklar artık bölünüyor; böylece her hücre ayrı çevrilip yerine konuyor.
- **Hiçbir şey kaybolmuyor.** Bir çeviri sığmazsa boyut önce 6, sonra 4 puntoya iniyor. Hâlâ sığmıyorsa kutu önce sağa, sonra aşağı doğru büyüyor. Araç yalnızca bu da işe yaramazsa uyarı veriyor.
- **Daha küçük dosyalar.** Yalnızca gerçekten kullanılan glifler gömülüyor. Örnek belge 227 KB’tan 25 KB’a indi.

İki durum hâlâ eski yöntemi kullanıyor. OCR metni bir görüntünün içinde, silinecek bir şey yok, o yüzden beyaz bir kutu alıyor. Döndürülmüş sayfalar arka plan görüntüsüne geri düşüyor, artık 150 dpi’da.

## Testlerin bulamadıkları

Test paketi çeviri modelini taklit ediyor, böylece hiçbir şey indirmeden saniyeler içinde koşuyor. İlk gerçek uçtan uca çalıştırma ise başka türden hatalar buldu:

- İngilizceden Türkçeye çeviri hiç çalışmamıştı. `Helsinki-NLP/opus-mt-en-tr` diye bir model yok; doğrusu `opus-mt-tc-big-en-tr`.
- Ağ ve disk hataları “model bulunamadı” olarak bildiriliyordu.
- Aracın kendi ürettiği bir PDF’i yeniden çevirmek boş karakterler üretiyordu. İki dosya da aynı font adını kullanıyordu, PyMuPDF de eski, kırpılmış fontu yeniden kullanıyordu; o fontta yeni glifler yoktu. Her sayfa artık kullanılmayan bir font adı alıyor.
- Neredeyse hiç metni olmayan bir sayfa OCR’a gönderiliyordu ve Tesseract kurulu değilse bütün dosya çöküyordu. Şimdi bir uyarı yazıp o sayfayı atlıyor.

Bazı şeyler hâlâ yanlış. Bütün metin tek bir font dosyasıyla yazılıyor, bu yüzden başlıklar kalınlığını kaybediyor ve orijinalden küçük çıkıyor. Bir e-posta adresinin önünde hâlâ fazladan bir `_____.` görünebiliyor. Sıradaki işler bunlar.

## Bundan ne öğrendim

Bir sayfanın fotoğrafı, sayfanın kendisi değildir. Eski çıktı bir görüntüleyicide doğru görünüyordu ve geçtiği tek test buydu. Sahte modelle çalışan testler kodumdaki hataları buldu. Gerçek çalıştırma ise dünya hakkındaki varsayımlarımdaki hataları buldu: model adları, fontlar, eksik araçlar. İkisine de ihtiyacım vardı.

## Güncelleme, 8 Aralık 2026

Hâlâ yanlış olan şeylerin çoğu düzeldi. Metin artık paragraf paragraf çevriliyor ve stil parçası başına geri yazılıyor; böylece kalın, italik ve renk doğru kelimelerde kalıyor. Başlıklar belgenin kendi font ailesini ya da aynı ölçülere sahip bir sistem fontunu kullanıyor. Yukarıdakiyle aynı türden bir deneme belgesinde başlıklar artık kalın ve orijinal boyutunda çıkıyor, e-posta adresi de bozulmadan geliyor. Döndürülmüş sayfalar arka plan görüntüsüne dönüşmek yerine vektörel kalıyor; OCR metni beyaz kutu yerine sayfanın kendi zemin rengiyle kapatılıyor.

Araca ayrıca kaynakla çeviriyi yan yana gösterip çevrilmemiş ya da küçülmüş satırları işaretleyen bir kontrol raporu, korunacak ya da değişecek terimler için bir sözlük ve yerel bir sürükle-bırak sayfası eklendi.
