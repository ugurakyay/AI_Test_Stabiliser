# playwright-healer

Kırılan Playwright selector'larını otomatik olarak tespit eden ve onaran bir sistem. Dört katmanlı bir strateji kullanır: bulanık metin eşleştirme, DOM erişilebilirlik ağacı karşılaştırması, Anthropic üzerinden LLM desteği ve bunları bir araya getiren bir runtime sarmalayıcı.

---
## Nasıl çalışır

Bir Playwright locator başarısız olduğunda, healing pipeline dört stratejiyi sırayla dener ve yeterince güvenilir bir düzeltme bulur bulur bulur durur:

**Katman 1 — Metin eşleştirme**
`getByText` ve `getByLabel` locator'ları için aynı metni sayfada arar. Yalnızca kelimeler aynıysa ve sadece biçim değiştiyse (büyük/küçük harf, boşluk, noktalama) otomatik uygulanır. Benzer metin (Levenshtein 0.80 ve üzeri) insan incelemesi için kaydedilir, uygulanmaz.

**Katman 2 — DOM erişilebilirlik ağacı karşılaştırması**
Sayfanın erişilebilirlik ağacını yakalar ve her düğümü kırılan locator'ın amacına (rol, isim, ARIA öznitelikleri, konum) göre puanlar. Güven skoru 0.85'in üzerindeyse otomatik uygulanır; 0.65 ile 0.85 arasındaysa insan incelemesi için kaydedilir ama **uygulanmaz**; test yine başarısız olur.

**Katman 3 — LLM desteği**
Kırılan selector, DOM anlık görüntüsü ve test bağlamını Anthropic API üzerinden Claude'a gönderir. Önerilen selector kabul edilmeden önce canlı DOM'da doğrulanır. LLM sonuçları her zaman insan incelemesi gerektirir: kaydedilir, uygulanmaz.

**Katman 4 — Manuel**
Hiçbir şey işe yaramazsa, hata `healing-report.json` dosyasına `strategy: "manual"` olarak kaydedilir; böylece kendiniz bulup düzeltebilirsiniz.

Her healing kararı — başarılı olsun ya da olmasın — bir güven skoru, strateji ve otomatik uygulanıp uygulanmadığı bilgisiyle `healing-report.json` dosyasına yazılır.

---
## Kurulum

```bash
npm install
npx playwright install chromium
```

Örnek env dosyasını kopyalayın ve Anthropic API anahtarınızı ekleyin:

```bash
cp .env.example .env
```

```
# .env
ANTHROPIC_API_KEY=sk-ant-...
```

---
## Hızlı başlangıç

Test dosyalarınızdaki Playwright importunu healer fixture'ı ile değiştirin:

```typescript
// Önce
import { test, expect } from '@playwright/test'

// Sonra
import { test, expect } from './src/runtime/fixture'
```

Ardından self-healing istediğiniz locator'lar için `page` yerine `healingPage` kullanın:

```typescript
import { test, expect } from './src/runtime/fixture'

test('giriş akışı', async ({ healingPage }) => {
  await healingPage.goto('https://uygulamam.com/giris')

  // Bu selector kırılırsa otomatik olarak onarılır
  const btn = await healingPage.smartLocator('button[data-action="submit"]')
  await btn.click()

  // Standart Playwright metodları değişmeden geçirilir
  await expect(healingPage.getByText('Hoş geldiniz')).toBeVisible()
})
```

Her testin sonunda `healing-report.json` otomatik olarak güncellenir.

---
## Testleri çalıştırma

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
  "original": "button[data-action=\"submit\"]",
  "healed": "page.getByTestId(\"submit-btn\")",
  "confidence": 0.91,
  "strategy": "dom-diff",
  "autoApplied": true
}
```

| Alan | Açıklama |
|---|---|
| `original` | Testte yazıldığı haliyle kırılan selector |
| `healed` | Yeni veya önerilen selector; hiçbir şey bulunamazsa `null` |
| `confidence` | Kazanan stratejinin 0–1 arası güven skoru |
| `strategy` | `fuzzy-text`, `dom-diff`, `llm` veya `manual` |
| `autoApplied` | Düzeltme uygulandıysa `true`; `false` ise yalnızca kaydedildi |
| `reason` | Önerinin neden incelemeye bırakıldığı (varsa) |

---
## Otomatik uygulama kuralları

Sistem aşağıdaki durumlarda düzeltmeyi otomatik olarak uygulamaz:

- Metindeki veya erişilebilir isimdeki bir kelime değiştiyse ("Enable email alerts" / "Disable email alerts")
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

Özel bir ESLint kuralı, kırılgan CSS selector kullanımını yazım aşamasında engeller:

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
│   └── ast-cli.ts           # CLI: ast-report.json üretir
├── dom/
│   ├── snapshot.ts          # Playwright erişilebilirlik ağacını yakalar
│   ├── scorer.ts            # AX düğümlerini kırılan locator'a göre puanlar
│   └── serializer.ts        # Puanlanan düğümü Playwright selector'a dönüştürür
├── healing/
│   ├── pipeline.ts          # Dört healing katmanını orkestre eder
│   └── text-healer.ts       # Bulanık metin eşleştirme (Katman 1)
├── llm/
│   └── client.ts            # Anthropic API entegrasyonu (Katman 3)
├── runtime/
│   ├── SelfHealingPage.ts   # smartLocator() içeren Page sarmalayıcısı
│   ├── fixture.ts           # Playwright fixture: { healingPage }
│   ├── validator.ts         # LLM önerilerini canlı DOM'da doğrular
│   ├── global-setup.ts      # Playwright global kurulum kancası
│   └── global-teardown.ts   # Healing özetini yazdırır, çıkış kodunu ayarlar
└── reporter/
    └── healing-log.ts       # healing-report.json biriktirir ve yazar
```

---
## Yapılandırma

Güven eşiklerini ayarlamak için `healer.config.ts` dosyasını düzenleyin:

```typescript
export const THRESHOLDS = {
  autoFix: 0.85,      // otomatik uygula
  suggestFix: 0.65,   // insan incelemesi için kaydet
  giveUp: 0.40,       // LLM katmanına geç
}
```

---
## Ortam değişkenleri

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `ANTHROPIC_API_KEY` | Evet | LLM katmanı için Anthropic API anahtarı |

`ANTHROPIC_API_KEY` eksikse LLM katmanı sessizce atlanır — diğer üç katman çalışmaya devam eder.

