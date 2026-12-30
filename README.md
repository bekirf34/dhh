# DHF-109 Mikrobiyoloji — Deneme Sınavı & Öğrenci Takip Sistemi (Vercel)

İstanbul Gelişim Üniversitesi Diş Hekimliği Fakültesi **DHF-109 Mikrobiyoloji** dersi için hazırlanmış, **Google ile Giriş**, **Firestore Öğrenci Takibi**, **Hoca Paneli** ve **isteğe bağlı Gemini API soru üretimi** destekleyen Vercel uyumlu React uygulamasıdır.

- **13 Hafta × 2 Sınav (A ve B)** = 26 haftalık sınav (**8. hafta** sunumu yüklenmediği için hariçtir; *Antimikrobik Maddeler* tarih sırasına göre **11. Hafta\*** olarak yer alır)
- **10 Genel Bütünleme Sınavı** (tüm dönem karma)
- Her sınav **25 soru**, orta-zor / zor ve diş hekimliği klinik vaka ağırlıklı
- Sınav sonunda: puan, konu bazlı başarı analizi, **çalışılması gereken konular ve ilgili PDF/slayt bölümü yönlendirmesi**, yanlış/boş filtreli çözüm inceleme
- **Geçmiş Sonuçlarım**: öğrencinin tüm önceki sınavları
- **Hoca Takip Paneli**: `VITE_ADMIN_EMAILS` listesindeki Google hesapları tüm öğrencilerin sonuçlarını, ortalamalarını ve sınıfın en zayıf konularını görebilir, **CSV olarak dışa aktarabilir**

---

## 1. Hızlı Kurulum: Firebase (Google ile Giriş + Takip)

1. [Firebase Console](https://console.firebase.google.com/) adresinde yeni bir proje oluşturun.
2. Sol menüden **Build → Authentication → Sign-in method** → **Google** sağlayıcısını etkinleştirin.
3. Sol menüden **Build → Firestore Database** → **Create database** (Production mode) seçin.
4. Firestore → **Rules** sekmesine bu projedeki `firestore.rules` içeriğini yapıştırıp **Publish** edin (e-posta adresini kendi Google hesabınızla güncelleyin).
5. **Project Settings → General → Your apps → Web (`</>`)** ile bir web uygulaması ekleyin ve çıkan `firebaseConfig` değerlerini not alın.

---

## 2. GitHub'a Yükle ve Vercel'de Yayınla

1. Bu klasörü GitHub'da yeni bir repository'ye yükleyin.
2. [Vercel](https://vercel.com/new) üzerinden bu GitHub reposunu seçin (Framework Preset: **Vite** otomatik algılanır).
3. **Environment Variables** bölümüne aşağıdaki değişkenleri ekleyin:

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_ADMIN_EMAILS=hdegirmenci@gelisim.edu.tr
GEMINI_API_KEY=   # İsteğe bağlı: her sınavda yeni 25 soru üretmek için
```

4. **Deploy** düğmesine basın.
5. Vercel'in verdiği `https://proje-adi.vercel.app` alan adını Firebase Console → **Authentication → Settings → Authorized domains** listesine ekleyin. (Bunu yapmazsanız Google giriş penceresi açılmaz.)

---

## 3. Notlar

- `VITE_FIREBASE_*` değişkenleri eklenmeden de uygulama **Demo / Yerel Mod**da (`localStorage` ile) eksiksiz çalışır.
- `GEMINI_API_KEY` yalnızca `/api/generate-exam.js` Vercel Serverless Function içinde kullanılır; tarayıcıya asla açılmaz.
