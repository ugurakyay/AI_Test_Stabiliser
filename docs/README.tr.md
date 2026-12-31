# @testmate-agent/core

[English](../README.md)

Kırılan Playwright selector'larını otomatik olarak tespit eden ve onaran bir sistem. Dört katmanlı bir strateji kullanır: bulanık metin eşleştirme, DOM erişilebilirlik ağacı karşılaştırması, isteğe bağlı LLM önerisi ve bunları bir araya getiren bir runtime sarmalayıcı.

---
## Nasıl çalışır

Bir Playwright locator başarısız olduğunda, healing pipeline dört stratejiyi sırayla dener ve yeterince güvenilir bir düzeltme bulur bulmaz durur:

**Katman 1 — Metin eşleştirme**
`getByText` ve `getByLabel` locator'ları için aynı metni sayfada arar. Yalnızca kelimeler aynıysa ve sadece biçim değiştiyse (büyük/küçük harf, boşluk, tırnak biçimi, kelime sonundaki noktalama) otomatik uygulanır. Benzer metin (Levenshtein 0.80 ve üzeri) insan incelemesi için kaydedilir, uygulanmaz.

**Katman 2 — DOM erişilebilirlik ağacı karşılaştırması**
Sayfanın erişilebilirlik ağacını yakalar ve her düğümü kırılan locator'ın amacına (rol ve isim) göre puanlar. Güven skoru 0.85'in üzerindeyse otomatik uygulanır; 0.65 ile 0.85 arasındaysa insan incelemesi için kaydedilir ama **uygulanmaz**; test yine başarısız olur.

**Katman 3 — LLM desteği**
İsteğe bağlıdır. Kırılan selector'ı, sayfanın erişilebilirlik ağacını ve test bağlamını healer servisine gönderir; servis bir LLM'e sorar. Aşağıdaki `HEALER_*` değişkenlerinin hepsi ayarlanmadıysa hiçbir şey gönderilmez. Önerilen selector kabul edilmeden önce canlı DOM'da doğrulanır. LLM sonuçları her zaman insan incelemesi gerektirir: kaydedilir, uygulanmaz.

**Katman 4 — Manuel**
Hiçbir şey işe yaramazsa, hata `healing-report.json` dosyasına `strategy: "manual"` olarak kaydedilir; böylece kendiniz bulup düzeltebilirsiniz.

Her healing kararı — başarılı olsun ya da olmasın — bir güven skoru, strateji ve otomatik uygulanıp uygulanmadığı bilgisiyle `healing-report.json` dosyasına yazılır.

---
## Kurulum

```bash
npm install -D @testmate-agent/core @playwright/test
npx playwright install chromium
```

---
## Hızlı başlangıç

Test dosyalarınızdaki Playwright importunu healer fixture'ı ile değiştirin:

```typescript
// Önce
import { test, expect } from '@playwright/test'

// Sonra
import { test, expect } from '@testmate-agent/core'
```

Ardından self-healing istediğiniz locator'lar için `page` yerine `healingPage` kullanın:

```typescript
import { test, expect } from '@testmate-agent/core'

test('giriş akışı', async ({ healingPage }) => {
  await healingPage.goto('https://uygulamam.com/giris')

  // Bu selector kırılırsa otomatik olarak onarılır
  const btn = await healingPage.smartLocator('getByRole("button", { name: "Giriş yap…" })')
  await btn.click()

  // Standart Playwright metodları değişmeden geçirilir
  await expect(healingPage.getByText('Hoş geldiniz')).toBeVisible()
})
```

`smartLocator`, CSS veya düz değerlerle yazılmış tek bir `getBy…` çağrısını metin olarak alır. Düzenli ifadeler, değişkenler ve zincirleme çağrılar hata verir.

Yalnızca metni olan locator'lar onarılabilir: isimli `getByRole`, `getByText` ve `getByLabel`. Kırılan CSS selector, test id, placeholder, alt metin veya title, sizin düzeltmeniz için kaydedilir.

Her testin sonunda `healing-report.json` otomatik olarak güncellenir.

İki adım da isteğe bağlıdır ama önerilir. Her koşuya yeni bir raporla başlamak ve inceleme bekleyen locator varsa koşuyu başarısız saymak için bunları `playwright.config.ts` dosyasına ekleyin:

```typescript
export default defineConfig({
  globalSetup: require.resolve('@testmate-agent/core/global-setup'),
  globalTeardown: require.resolve('@testmate-agent/core/global-teardown')
})
```

ES modülü projelerinde (`"type": "module"`) `require.resolve('…')` yerine `node:url` içindeki `fileURLToPath` ile `fileURLToPath(import.meta.resolve('…'))` kullanın.

---
## Bu projenin kendi testlerini çalıştırma

```bash
# Birim testler (tarayıcı gerekmez)
npm run test:unit

# Uçtan uca testler (Chromium gerektirir)
npm run test:e2e
```

---
## healing-report.json

Her healing denemesi buraya kaydedilir. Örnek kayıt:

```json
{
  "timestamp": "2026-04-03T10:00:00.000Z",
  "testFile": "tests/giris.spec.ts",
  "original": "Giriş yap…",
  "healed": "page.getByRole(\"button\", { name: \"Giriş yap\", exact: true })",
  "confidence": 1,
  "strategy": "dom-diff",
  "autoApplied": true
}
```

| Alan | Açıklama |
|---|---|
| `original` | Kırılan locator'ın metni veya ismi; CSS ise selector'ın kendisi |
| `healed` | Yeni veya önerilen selector; hiçbir şey bulunamazsa `null` |
| `confidence` | Kazanan stratejinin 0–1 arası güven skoru |
| `strategy` | `fuzzy-text`, `dom-diff`, `llm` veya `manual` |
| `autoApplied` | Düzeltme uygulandıysa `true`; `false` ise yalnızca kaydedildi |
| `reason` | Önerinin neden incelemeye bırakıldığı (varsa) |

---
## Otomatik uygulama kuralları

Sistem aşağıdaki durumlarda düzeltmeyi otomatik olarak uygulamaz:

- Metindeki veya erişilebilir isimdeki bir kelime değiştiyse ("Enable email alerts" / "Disable email alerts") veya anlamı değiştirebilen bir işaret değiştiyse ("Resign" / "Re-sign", "Grade B-" / "Grade B")
- Asıl locator hâlâ bir şey buluyorsa: birden fazla eşleşme belirsizliktir, kırılma değildir
- Locator'daki bir durum artık geçerli değilse (işaretsiz kutuda `checked: true`)
- Yeni selector sayfada tam olarak bir öğeyle eşleşmiyorsa
- Erişilebilirlik ağacı güven skoru 0.85'in altındaysa
- Erişilebilirlik ağacı adayının rolü farklıysa veya isim benzerliği 0.6'nın altındaysa
- Erişilebilirlik ağacındaki iki aday neredeyse eşit puana sahipse (fark < 0.05)
- Öneri LLM'den geldiyse

Planlanan, **henüz uygulanmamış** kurallar:

- Test dosyası adı `payment`, `checkout`, `auth`, `login` veya `stripe` içeriyorsa otomatik uygulamama
- Aynı selector 3'ten fazla kez healing denemesinde başarısız olduysa otomatik uygulamama

---
## ESLint kuralı

Bu depoda özel bir ESLint kuralı, kırılgan CSS selector kullanımını yazım aşamasında engeller. npm paketine dahil değildir:

```typescript
// Bu ESLint hatası verir
page.locator('div > span:nth-child(2)')

// Bunlar sorunsuz çalışır
page.getByTestId('submit-btn')
page.getByRole('button', { name: 'Gönder' })
```

Linter'ı çalıştırın:

```bash
npm run lint
```

---
## Proje yapısı

```
src/
├── ast/
│   ├── ast-extractor.ts     # AST üzerinden test dosyalarından locator çıkarır
│   ├── ast-types.ts         # Locator adayları için TypeScript tipleri
│   ├── selector-string.ts   # smartLocator()'a verilen selector metinlerini okur
│   └── ast-cli.ts           # CLI: ast-report.json üretir
├── dom/
│   ├── snapshot.ts          # Playwright erişilebilirlik ağacını yakalar
│   ├── scorer.ts            # AX düğümlerini kırılan locator'a göre puanlar
│   └── serializer.ts        # Puanlanan düğümü Playwright selector'a dönüştürür
├── healing/
│   ├── pipeline.ts          # Dört healing katmanını orkestre eder
│   ├── text-healer.ts       # Metin eşleştirme (Katman 1)
│   └── words.ts             # İki etiketin aynı kelimeler olup olmadığına karar verir
├── llm/
│   └── client.ts            # Healer servisi istemcisi (Katman 3)
├── runtime/
│   ├── SelfHealingPage.ts   # smartLocator() içeren Page sarmalayıcısı
│   ├── fixture.ts           # Playwright fixture: { healingPage }
│   ├── validator.ts         # Selector metnini locator'a çevirir ve denetler
│   ├── global-setup.ts      # Her koşuya yeni bir raporla başlar
│   └── global-teardown.ts   # Özeti yazdırır, bekleyen inceleme varsa koşuyu başarısız sayar
└── reporter/
    └── healing-log.ts       # healing-report.json biriktirir ve yazar
```

---
## Ortam değişkenleri

Hepsi isteğe bağlı healer servisi içindir. Dördü de ayarlanmadıysa hiçbir şey gönderilmez ve LLM katmanı atlanır; diğer katmanlar çalışmaya devam eder.

| Değişken | Açıklama |
|---|---|
| `HEALER_SERVICE_TOKEN` | Servis anahtarı |
| `HEALER_TENANT_ID` | Kiracı kimliği |
| `HEALER_PROJECT_ID` | Proje kimliği |
| `HEALER_API_BASE` | Healer servisinizin adresi. Varsayılanı yoktur |

Ayarlandıklarında her healing kararı da servise bildirilir.
