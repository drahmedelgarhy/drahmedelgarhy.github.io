/* GOLDPRICE Live Real-Data Staging Preview Shim
 * - Live real-time market prices directly in browser via CORS-enabled public feeds:
 *   * Gold / Silver / Platinum / Palladium: api.gold-api.com (live every 15s)
 *   * 160+ FX rates (EGP, SAR, AED, ...): open.er-api.com (live)
 *   * Crypto (BTC, ETH, SOL, BNB, ...): data-api.binance.vision (live every 15s)
 * - Real public content (News, Encyclopedia, Indices, Real Signals) synced read-only from goldprice.day
 * - Instant toggle between Real goldprice.day Signals and 5-State QA Test Signals (LIVE/PENDING/HIT TP/STOPPED/CLOSED)
 * - Strict read-only security guard: blocks all payments, checkout, auth, admin & write calls (HTTP 403)
 */
(function () {
  if (window.__GP_PREVIEW_SHIM_INSTALLED__) return;
  window.__GP_PREVIEW_SHIM_INSTALLED__ = true;

  var OUNCE_GRAMS = 31.1034768;
  var origFetch = window.fetch.bind(window);

  // Determine Signals Mode: ?signalsMode=test|real overrides saved preference; default = 'real' (100% authentic site)
  function resolveSignalsMode() {
    try {
      var params = new URLSearchParams(window.location.search);
      var q = params.get('signalsMode');
      if (q === 'test' || q === 'real') {
        localStorage.setItem('gp_preview_signals_mode', q);
        return q;
      }
      var saved = localStorage.getItem('gp_preview_signals_mode');
      if (saved === 'test' || saved === 'real') return saved;
    } catch (_) {}
    return 'real';
  }
  var SIGNALS_MODE = resolveSignalsMode();

  // Live reactive market state seeded with today's real goldprice.day values
  var LIVE = {
    xau: 3653.49,
    xag: 43.752,
    xpt: 1312.4,
    xpd: 891,
    rates: {"EGP":54.822326,"AED":3.6725,"SAR":3.75,"JOD":0.709,"KWD":0.312234,"QAR":3.64,"BHD":0.376,"OMR":0.384497,"IQD":1513.934906,"MAD":10.024694,"DZD":137.093452,"TND":3.071398,"LYD":6.477461,"SDG":509.074738,"YER":236.409834,"ILS":3.321544,"SYP":121.803054,"LBP":89500,"SOS":571.433486,"MRU":40.716732,"EUR":0.913638,"GBP":0.76313,"CHF":0.835922,"TRY":50.793836,"RUB":82.142513,"SEK":10.249962,"NOK":9.789148,"DKK":6.818362,"PLN":4.08161,"CNY":6.674992,"JPY":159.51762,"KRW":1335.523444,"INR":92.944558,"SGD":1.290683,"MYR":4.120579,"IDR":18323.389391,"PKR":276.533737,"THB":33.956269,"VND":25831.459495,"PHP":63.755001,"BDT":125.336727,"ZAR":17.367302,"NGN":1363.101799,"KES":130.066421,"GHS":11.90377,"ETB":161.158052,"USD":1,"CAD":1.42427,"MXN":19.627867,"BRL":5.586927,"ARS":1600.8752,"COP":3574.686737,"CLP":1040.345644,"AUD":1.502995,"NZD":1.828136,"ISK":125.022147,"UYU":40.499814},
    cryptoTickers: {},
    metalsProvider: 'gold-api.com (Live)',
    fxProvider: 'open.er-api.com (Live)',
    lastLiveUpdate: new Date().toISOString()
  };

  function r2(n) { return Math.round(n * 100) / 100; }

  // Cache loader for synced public /preview-data/*.json snapshots
  var snapshotPromises = {};
  function loadSnapshot(name) {
    if (!snapshotPromises[name]) {
      snapshotPromises[name] = origFetch('/preview-data/' + name)
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; });
    }
    return snapshotPromises[name];
  }

  // Kick off background real-time browser fetches from CORS-enabled public feeds
  function refreshLiveMetals() {
    var syms = [['XAU', 'xau'], ['XAG', 'xag'], ['XPT', 'xpt'], ['XPD', 'xpd']];
    return Promise.all(syms.map(function (pair) {
      return origFetch('https://api.gold-api.com/price/' + pair[0])
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && typeof d.price === 'number' && d.price > 0) {
            LIVE[pair[1]] = d.price;
            LIVE.lastLiveUpdate = d.updatedAt || new Date().toISOString();
          }
        })
        .catch(function () {});
    }));
  }

  function refreshLiveFx() {
    return origFetch('https://open.er-api.com/v6/latest/USD')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.rates && typeof d.rates.EGP === 'number') {
          LIVE.rates = Object.assign({}, LIVE.rates, d.rates);
          LIVE.lastLiveUpdate = new Date().toISOString();
        }
      })
      .catch(function () {});
  }

  function refreshLiveCrypto() {
    var symbols = encodeURIComponent('["BTCUSDT","ETHUSDT","SOLUSDT","BNBUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","AVAXUSDT","LINKUSDT","TRXUSDT"]');
    return origFetch('https://data-api.binance.vision/api/v3/ticker/24hr?symbols=' + symbols)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (arr) {
        if (Array.isArray(arr)) {
          for (var i = 0; i < arr.length; i++) {
            var t = arr[i];
            if (t && t.symbol && t.lastPrice) {
              var sym = t.symbol.replace(/USDT$/, '');
              LIVE.cryptoTickers[sym] = {
                price: parseFloat(t.lastPrice),
                changePercent: parseFloat(t.priceChangePercent || '0')
              };
            }
          }
          LIVE.lastLiveUpdate = new Date().toISOString();
        }
      })
      .catch(function () {});
  }

  // Trigger initial live market refresh right away and poll every 15s
  var initialLiveReady = Promise.all([refreshLiveMetals(), refreshLiveFx(), refreshLiveCrypto()]);
  setInterval(function () {
    refreshLiveMetals();
    refreshLiveCrypto();
  }, 15000);
  setInterval(refreshLiveFx, 300000);

  function buildLiveMetalsPayload() {
    var g24Usd = LIVE.xau / OUNCE_GRAMS;
    var egp = Number(LIVE.rates.EGP || 54.82);
    var sar = Number(LIVE.rates.SAR || 3.75);
    var aed = Number(LIVE.rates.AED || 3.6725);
    return {
      goldOunceUsd: r2(LIVE.xau),
      silverOunceUsd: Number(LIVE.xag.toFixed(3)),
      platinumOunceUsd: r2(LIVE.xpt),
      palladiumOunceUsd: r2(LIVE.xpd),
      currencies: { EGP: egp, SAR: sar, AED: aed },
      gramsUsd: {
        k24: r2(g24Usd), k22: r2(g24Usd * (22 / 24)), k21: r2(g24Usd * (21 / 24)),
        k18: r2(g24Usd * (18 / 24)), k14: r2(g24Usd * (14 / 24)), k12: r2(g24Usd * (12 / 24)), k9: r2(g24Usd * (9 / 24))
      },
      gramsEgp: {
        k24: Math.round(g24Usd * egp), k22: Math.round(g24Usd * (22 / 24) * egp),
        k21: Math.round(g24Usd * (21 / 24) * egp), k18: Math.round(g24Usd * (18 / 24) * egp),
        k14: Math.round(g24Usd * (14 / 24) * egp), k12: Math.round(g24Usd * (12 / 24) * egp),
        k9: Math.round(g24Usd * (9 / 24) * egp), pound: Math.round(g24Usd * (21 / 24) * 8 * egp)
      },
      activeProvider: LIVE.metalsProvider,
      isFallback: false,
      lastUpdated: LIVE.lastLiveUpdate
    };
  }

  function buildCountryGoldQuote(slug, countriesMap) {
    var key = String(slug || 'egypt').toLowerCase();
    var c = (countriesMap && countriesMap[key]) || {
      slug: key, nameAr: key === 'egypt' ? 'مصر' : key.toUpperCase(), nameEn: key.toUpperCase(),
      flag: '🌍', region: 'rest-of-world', currencyCode: 'USD', currencyNameAr: 'دولار أمريكي',
      currencyNameEn: 'US Dollar', symbolNative: '$', defaultExchangeRate: 1
    };
    var rate = Number(LIVE.rates[c.currencyCode] || c.defaultExchangeRate || 1);
    var g24Usd = LIVE.xau / OUNCE_GRAMS;
    var g24 = g24Usd * rate;
    var nowIso = LIVE.lastLiveUpdate || new Date().toISOString();
    return {
      ok: true,
      country: {
        slug: c.slug, nameAr: c.nameAr, nameEn: c.nameEn, flag: c.flag,
        region: c.region, currencyCode: c.currencyCode,
        currencyNameAr: c.currencyNameAr, currencyNameEn: c.currencyNameEn, symbolNative: c.symbolNative
      },
      currency: c.currencyCode,
      fxRate: rate,
      fxRateSource: LIVE.fxProvider,
      fxRateIsLive: true,
      spotUsdPerOunce: r2(LIVE.xau),
      prices: {
        k24: r2(g24), k22: r2(g24 * (22 / 24)), k21: r2(g24 * (21 / 24)), k18: r2(g24 * (18 / 24)),
        k14: r2(g24 * (14 / 24)), k12: r2(g24 * (12 / 24)), k9: r2(g24 * (9 / 24)),
        pound: r2(g24 * (21 / 24) * 8), ounce: r2(LIVE.xau * rate)
      },
      pricesUsd: {
        k24: r2(g24Usd), k22: r2(g24Usd * (22 / 24)), k21: r2(g24Usd * (21 / 24)), k18: r2(g24Usd * (18 / 24)),
        k14: r2(g24Usd * (14 / 24)), pound: r2(g24Usd * (21 / 24) * 8), ounce: r2(LIVE.xau)
      },
      units: { gram: 'g', ounceGrams: OUNCE_GRAMS, goldPound: '8g of 21K' },
      source: 'GOLDPRICE Live Spot + Live FX',
      stale: false,
      updatedAt: nowIso, fxUpdatedAt: nowIso, timestamp: nowIso
    };
  }

  // 5-State QA Test Signals (anchored around today's live market levels, strictly isolated)
  function buildQaTestSignals() {
    var xau = r2(LIVE.xau || 3668.5);
    var xag = Number((LIVE.xag || 43.7).toFixed(3));
    var btc = r2((LIVE.cryptoTickers.BTC && LIVE.cryptoTickers.BTC.price) || 58930);
    return [
      {
        id: 'test_sig_live_buy_xau', source: 'auto-engine', instrumentId: 'XAU_USD', asset: 'XAU/USD', symbol: 'XAU/USD',
        category: 'metals', marketCategory: 'metals', pricePrecision: 2, timeframe: 'H1', tradingStyle: 'SWING',
        type: 'BUY', direction: 'BUY', entryPrice: r2(xau - 4.5), entryZoneMin: r2(xau - 7.0), entryZoneMax: r2(xau - 2.0),
        stopLoss: r2(xau - 22.0), takeProfit1: r2(xau + 14.0), takeProfit2: r2(xau + 32.0), takeProfit3: r2(xau + 54.0),
        targets: [
          { id: 't1', label: 'TP1', price: r2(xau + 14.0), hit: false },
          { id: 't2', label: 'TP2', price: r2(xau + 32.0), hit: false },
          { id: 't3', label: 'TP3', price: r2(xau + 54.0), hit: false }
        ],
        riskReward: '1:2.09', qualityScore: 91, confidenceScore: 91,
        lifecycleState: 'ENTRY_TRIGGERED', lifecycleStatus: 'ENTRY_TRIGGERED', status: 'active',
        isClosed: false, closedAt: null, entryTriggeredAt: '2026-11-29T09:15:00.000Z', entryFilledAt: '2026-11-29T09:15:00.000Z',
        maxTpReached: 0, outcome: 'OPEN', isLockedPreview: false, isFreeDailyPick: true, accessPolicy: 'free_growth',
        priceSource: 'live_spot_bbo', referenceMarketPrice: xau,
        currentMarketQuote: { bid: r2(xau - 0.2), ask: r2(xau + 0.2), mid: xau, spread: 0.40, validityStatus: 'VALID', sessionState: 'OPEN' },
        reasonAr: '[بيانات اختبار QA] توافق صاعد عبر الأطر العليا مع ارتداد واضح من منطقة طلب مؤسسية ودعم EMA 50.',
        invalidationAr: 'إغلاق شمعة H1 أسفل مستوى وقف الخسارة يبطل السيناريو الصاعد.',
        createdAt: '2026-11-29T09:05:00.000Z', updatedAt: LIVE.lastLiveUpdate,
        lifecycleHistory: [
          { eventId: 'e1', state: 'PUBLISHED', at: '2026-11-29T09:05:00.000Z', publicNoteAr: 'تم نشر الإشارة وبانتظار وصول السعر إلى منطقة الدخول' },
          { eventId: 'e2', state: 'ENTRY_TRIGGERED', at: '2026-11-29T09:15:00.000Z', publicNoteAr: 'تم تفعيل الصفقة بعد وصول السعر التنفيذي إلى منطقة الدخول' }
        ]
      },
      {
        id: 'test_sig_live_sell_btc', source: 'auto-engine', instrumentId: 'BTC_USD', asset: 'BTC/USD', symbol: 'BTC/USD',
        category: 'crypto', marketCategory: 'crypto', pricePrecision: 2, timeframe: 'M15', tradingStyle: 'SCALPING',
        type: 'SELL', direction: 'SELL', entryPrice: r2(btc + 180), entryZoneMin: r2(btc + 120), entryZoneMax: r2(btc + 240),
        stopLoss: r2(btc + 620), takeProfit1: r2(btc - 420), takeProfit2: r2(btc - 950), takeProfit3: r2(btc - 1550),
        targets: [
          { id: 't1', label: 'TP1', price: r2(btc - 420), hit: false },
          { id: 't2', label: 'TP2', price: r2(btc - 950), hit: false },
          { id: 't3', label: 'TP3', price: r2(btc - 1550), hit: false }
        ],
        riskReward: '1:2.23', qualityScore: 88, confidenceScore: 88,
        lifecycleState: 'ENTRY_TRIGGERED', lifecycleStatus: 'ENTRY_TRIGGERED', status: 'active',
        isClosed: false, closedAt: null, entryTriggeredAt: '2026-11-29T09:30:00.000Z', entryFilledAt: '2026-11-29T09:30:00.000Z',
        maxTpReached: 0, outcome: 'OPEN', isLockedPreview: false, isFreeDailyPick: true, accessPolicy: 'free_growth',
        priceSource: 'binance_live', referenceMarketPrice: btc,
        currentMarketQuote: { bid: r2(btc - 5), ask: r2(btc + 5), mid: btc, spread: 10.0, validityStatus: 'VALID', sessionState: 'OPEN' },
        reasonAr: '[بيانات اختبار QA] كسر هيكل هابط على إطار 15 دقيقة بعد سحب سيولة القمة اليومية.',
        createdAt: '2026-11-29T09:22:00.000Z', updatedAt: LIVE.lastLiveUpdate,
        lifecycleHistory: [
          { eventId: 'b1', state: 'PUBLISHED', at: '2026-11-29T09:22:00.000Z', publicNoteAr: 'تم نشر الإشارة وبانتظار التفعيل' },
          { eventId: 'b2', state: 'ENTRY_TRIGGERED', at: '2026-11-29T09:30:00.000Z', publicNoteAr: 'تم تفعيل صفقة البيع داخل منطقة الدخول' }
        ]
      },
      {
        id: 'test_sig_pending_buy_eur', source: 'auto-engine', instrumentId: 'EUR_USD', asset: 'EUR/USD', symbol: 'EUR/USD',
        category: 'forex', marketCategory: 'forex', pricePrecision: 5, timeframe: 'H4', tradingStyle: 'SWING',
        type: 'BUY', direction: 'BUY', entryPrice: 1.09280, entryZoneMin: 1.09220, entryZoneMax: 1.09340,
        stopLoss: 1.08900, takeProfit1: 1.09820, takeProfit2: 1.10300, takeProfit3: 1.10850,
        targets: [
          { id: 't1', label: 'TP1', price: 1.09820, hit: false },
          { id: 't2', label: 'TP2', price: 1.10300, hit: false },
          { id: 't3', label: 'TP3', price: 1.10850, hit: false }
        ],
        riskReward: '1:2.68', qualityScore: 84, confidenceScore: 84,
        lifecycleState: 'PUBLISHED', lifecycleStatus: 'PUBLISHED', status: 'published',
        isClosed: false, closedAt: null, entryTriggeredAt: null, entryFilledAt: null,
        maxTpReached: 0, outcome: 'OPEN', isLockedPreview: false, isFreeDailyPick: true, accessPolicy: 'free_growth',
        priceSource: 'fx_live', referenceMarketPrice: 1.09450,
        currentMarketQuote: { bid: 1.09445, ask: 1.09455, mid: 1.09450, spread: 0.00010, validityStatus: 'VALID', sessionState: 'OPEN' },
        reasonAr: '[بيانات اختبار QA] بانتظار إعادة اختبار منطقة الطلب الصاعدة قبل تفعيل أمر الشراء.',
        createdAt: '2026-11-29T08:40:00.000Z', updatedAt: LIVE.lastLiveUpdate,
        lifecycleHistory: [
          { eventId: 'p1', state: 'PUBLISHED', at: '2026-11-29T08:40:00.000Z', publicNoteAr: 'تم نشر الإشارة وبانتظار وصول السعر التنفيذي إلى منطقة الدخول' }
        ]
      },
      {
        id: 'test_sig_hittp_buy_xag', source: 'auto-engine', instrumentId: 'XAG_USD', asset: 'XAG/USD', symbol: 'XAG/USD',
        category: 'metals', marketCategory: 'metals', pricePrecision: 3, timeframe: 'H1', tradingStyle: 'SWING',
        type: 'BUY', direction: 'BUY', entryPrice: Number((xag - 0.85).toFixed(3)), entryZoneMin: Number((xag - 0.92).toFixed(3)), entryZoneMax: Number((xag - 0.78).toFixed(3)),
        stopLoss: Number((xag - 1.35).toFixed(3)), takeProfit1: Number((xag - 0.35).toFixed(3)), takeProfit2: Number((xag + 0.05).toFixed(3)), takeProfit3: Number((xag + 0.65).toFixed(3)),
        targets: [
          { id: 't1', label: 'TP1', price: Number((xag - 0.35).toFixed(3)), hit: true },
          { id: 't2', label: 'TP2', price: Number((xag + 0.05).toFixed(3)), hit: true },
          { id: 't3', label: 'TP3', price: Number((xag + 0.65).toFixed(3)), hit: false }
        ],
        riskReward: '1:2.49', qualityScore: 92, confidenceScore: 92,
        lifecycleState: 'TP2_HIT', lifecycleStatus: 'CLOSED', terminalSubstate: 'TP2_HIT', status: 'tp2_hit',
        isClosed: true, closedAt: '2026-11-29T06:25:00.000Z', entryTriggeredAt: '2026-11-28T22:10:00.000Z', entryFilledAt: '2026-11-28T22:10:00.000Z',
        maxTpReached: 2, outcome: 'WIN', realizedR: 1.24, isLockedPreview: false, isFreeDailyPick: false, accessPolicy: 'free_growth',
        priceSource: 'live_spot_bbo', referenceMarketPrice: xag,
        reasonAr: '[بيانات اختبار QA] تحقق الهدف الأول والثاني بنجاح مع إغلاق الجزء المتبقي على نقطة الدخول.',
        createdAt: '2026-11-28T21:55:00.000Z', updatedAt: '2026-11-29T06:25:00.000Z',
        lifecycleHistory: [
          { eventId: 'x1', state: 'PUBLISHED', at: '2026-11-28T21:55:00.000Z', publicNoteAr: 'تم نشر الإشارة' },
          { eventId: 'x2', state: 'ENTRY_TRIGGERED', at: '2026-11-28T22:10:00.000Z', publicNoteAr: 'تم تفعيل الدخول' },
          { eventId: 'x3', state: 'TP1_HIT', at: '2026-11-29T01:40:00.000Z', publicNoteAr: 'تحقق الهدف الأول TP1' },
          { eventId: 'x4', state: 'TP2_HIT', at: '2026-11-29T04:15:00.000Z', publicNoteAr: 'تحقق الهدف الثاني TP2' },
          { eventId: 'x5', state: 'CLOSED', at: '2026-11-29T06:25:00.000Z', publicNoteAr: 'إغلاق الجزء المتبقي على نقطة الدخول بعد TP2' }
        ]
      },
      {
        id: 'test_sig_stopped_sell_usdjpy', source: 'auto-engine', instrumentId: 'USD_JPY', asset: 'USD/JPY', symbol: 'USD/JPY',
        category: 'forex', marketCategory: 'forex', pricePrecision: 3, timeframe: 'M15', tradingStyle: 'SCALPING',
        type: 'SELL', direction: 'SELL', entryPrice: 152.450, entryZoneMin: 152.380, entryZoneMax: 152.520,
        stopLoss: 152.890, takeProfit1: 151.920, takeProfit2: 151.480, takeProfit3: 150.950,
        targets: [
          { id: 't1', label: 'TP1', price: 151.920, hit: false },
          { id: 't2', label: 'TP2', price: 151.480, hit: false },
          { id: 't3', label: 'TP3', price: 150.950, hit: false }
        ],
        riskReward: '1:2.20', qualityScore: 81, confidenceScore: 81,
        lifecycleState: 'STOP_LOSS_HIT', lifecycleStatus: 'CLOSED', terminalSubstate: 'STOP_LOSS_HIT', status: 'sl_hit',
        isClosed: true, closedAt: '2026-11-29T04:10:00.000Z', entryTriggeredAt: '2026-11-29T01:45:00.000Z', entryFilledAt: '2026-11-29T01:45:00.000Z',
        maxTpReached: 0, outcome: 'LOSS', realizedR: -1, isLockedPreview: false, isFreeDailyPick: false, accessPolicy: 'free_growth',
        priceSource: 'fx_live', referenceMarketPrice: 152.450,
        reasonAr: '[بيانات اختبار QA] تم تفعيل وقف الخسارة عند اختراق المقاومة الصاعدة وتثبيت النتيجة في السجل.',
        createdAt: '2026-11-29T01:30:00.000Z', updatedAt: '2026-11-29T04:10:00.000Z',
        lifecycleHistory: [
          { eventId: 's1', state: 'PUBLISHED', at: '2026-11-29T01:30:00.000Z', publicNoteAr: 'تم نشر الإشارة' },
          { eventId: 's2', state: 'ENTRY_TRIGGERED', at: '2026-11-29T01:45:00.000Z', publicNoteAr: 'تم تفعيل الدخول' },
          { eventId: 's3', state: 'STOP_LOSS_HIT', at: '2026-11-29T04:10:00.000Z', publicNoteAr: 'وصل السعر إلى وقف الخسارة وأُغلقت الصفقة' }
        ]
      },
      {
        id: 'test_sig_closed_sell_gbp', source: 'auto-engine', instrumentId: 'GBP_USD', asset: 'GBP/USD', symbol: 'GBP/USD',
        category: 'forex', marketCategory: 'forex', pricePrecision: 5, timeframe: 'H1', tradingStyle: 'SWING',
        type: 'SELL', direction: 'SELL', entryPrice: 1.31050, entryZoneMin: 1.30990, entryZoneMax: 1.31110,
        stopLoss: 1.31420, takeProfit1: 1.30520, takeProfit2: 1.30080, takeProfit3: 1.29560,
        targets: [
          { id: 't1', label: 'TP1', price: 1.30520, hit: false },
          { id: 't2', label: 'TP2', price: 1.30080, hit: false },
          { id: 't3', label: 'TP3', price: 1.29560, hit: false }
        ],
        riskReward: '1:2.62', qualityScore: 82, confidenceScore: 82,
        lifecycleState: 'EXPIRED', lifecycleStatus: 'CLOSED', terminalSubstate: 'EXPIRED', status: 'expired',
        isClosed: true, closedAt: '2026-11-28T20:00:00.000Z', entryTriggeredAt: null, entryFilledAt: null,
        maxTpReached: 0, outcome: 'NO_FILL', realizedR: 0, isLockedPreview: false, isFreeDailyPick: false, accessPolicy: 'free_growth',
        priceSource: 'fx_live', referenceMarketPrice: 1.30920,
        reasonAr: '[بيانات اختبار QA] انتهت صلاحية الإشارة قبل وصول السعر التنفيذي إلى منطقة الدخول.',
        createdAt: '2026-11-28T14:00:00.000Z', updatedAt: '2026-11-28T20:00:00.000Z',
        lifecycleHistory: [
          { eventId: 'c1', state: 'PUBLISHED', at: '2026-11-28T14:00:00.000Z', publicNoteAr: 'تم نشر الإشارة' },
          { eventId: 'c2', state: 'EXPIRED', at: '2026-11-28T20:00:00.000Z', publicNoteAr: 'انتهت صلاحية الإشارة دون تفعيل' }
        ]
      }
    ];
  }

  function jsonResponse(payload, status) {
    return new Response(JSON.stringify(payload), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  function overlayLiveCrypto(data) {
    if (!data || typeof data !== 'object') return data;
    var clone = JSON.parse(JSON.stringify(data));
    var lists = [clone.items, clone.coins].filter(Array.isArray);
    for (var l = 0; l < lists.length; l++) {
      for (var i = 0; i < lists[l].length; i++) {
        var item = lists[l][i];
        var sym = String(item && item.symbol || '').toUpperCase();
        var liveT = LIVE.cryptoTickers[sym];
        if (liveT && liveT.price > 0) {
          item.price = liveT.price;
          if (typeof liveT.changePercent === 'number') item.changePercent = liveT.changePercent;
        }
      }
    }
    clone.lastUpdated = LIVE.lastLiveUpdate;
    return clone;
  }

  async function handlePreviewApi(u, method) {
    var p = u.pathname;

    // Strictly block real purchases, checkout, subscriptions, auth, admin, or ANY mutations
    if (
      /^\/api\/(payments|orders|checkout|tokens\/purchase|subscriptions\/(create|cancel|activate)|auth\/|admin\/|upload|newsletter|push)/.test(p) ||
      (method !== 'GET' && method !== 'HEAD')
    ) {
      return jsonResponse({
        success: false, previewSandbox: true,
        error: 'Staging Preview Sandbox: real payments, auth, admin, and write operations are disabled.'
      }, 403);
    }

    // Give initial live browser feeds up to 1.2s on very first call so first render gets LIVE spot prices
    await Promise.race([initialLiveReady, new Promise(function (r) { setTimeout(r, 1200); })]);

    if (p === '/api/markets/metals') return jsonResponse(buildLiveMetalsPayload());
    if (p === '/api/markets/fx-rates') {
      return jsonResponse({
        ok: true, base: 'USD', rates: LIVE.rates, source: LIVE.fxProvider, updatedAt: LIVE.lastLiveUpdate
      });
    }
    if (p.indexOf('/api/markets/gold-country/') === 0) {
      var slug = decodeURIComponent(p.slice('/api/markets/gold-country/'.length).replace(/\/+$/, '')) || 'egypt';
      var cmap = await loadSnapshot('countries.json');
      return jsonResponse(buildCountryGoldQuote(slug, cmap));
    }
    if (p === '/api/markets/indices') {
      var idx = await loadSnapshot('indices.json');
      return jsonResponse(idx || { success: true });
    }
    if (p === '/api/markets/crypto') {
      var cr = await loadSnapshot('crypto.json');
      return jsonResponse(overlayLiveCrypto(cr) || { items: [] });
    }
    if (p === '/api/markets/cryptocurrencies' || p.indexOf('/api/markets/cryptocurrencies/') === 0) {
      var crAll = await loadSnapshot('cryptocurrencies.json');
      var merged = overlayLiveCrypto(crAll) || { ok: true, coins: [], items: [] };
      if (p.indexOf('/api/markets/cryptocurrencies/') === 0) {
        var cid = decodeURIComponent(p.slice('/api/markets/cryptocurrencies/'.length)).toLowerCase();
        var list = merged.coins || merged.items || [];
        var found = list.find(function (c) {
          return String(c.id || '').toLowerCase() === cid || String(c.symbol || '').toLowerCase() === cid || String(c.slug || '').toLowerCase() === cid;
        });
        return jsonResponse({ ok: Boolean(found), coin: found || list[0] || null });
      }
      return jsonResponse(merged);
    }
    if (p === '/api/markets/history') {
      var hist = await loadSnapshot('history-xau.json');
      return jsonResponse(hist || { success: true, points: [] });
    }
    if (p === '/api/markets/technical-summary') {
      var tech = await loadSnapshot('technical-summary.json');
      if (tech) {
        tech = Object.assign({}, tech, { currentPrice: r2(LIVE.xau) });
      }
      return jsonResponse(tech || { success: true, currentPrice: r2(LIVE.xau) });
    }
    if (p === '/api/markets/monitoring') {
      var mon = await loadSnapshot('monitoring.json');
      return jsonResponse(mon || { timestamp: LIVE.lastLiveUpdate, providers: [] });
    }
    if (p === '/api/news/feed') {
      var news = await loadSnapshot('news-feed.json');
      return jsonResponse(news || { success: true, items: [] });
    }
    if (p === '/api/encyclopedia/categories') {
      var ec = await loadSnapshot('encyclopedia-categories.json');
      return jsonResponse(ec || { success: true, categories: [] });
    }
    if (p === '/api/encyclopedia/articles' || p.indexOf('/api/encyclopedia/articles/') === 0) {
      var ea = await loadSnapshot('encyclopedia-articles.json');
      if (p.indexOf('/api/encyclopedia/articles/') === 0 && ea && Array.isArray(ea.items)) {
        var artSlug = decodeURIComponent(p.slice('/api/encyclopedia/articles/'.length));
        var art = ea.items.find(function (a) { return a.slug === artSlug || a.id === artSlug; });
        return jsonResponse({ success: Boolean(art), article: art || ea.items[0] || null });
      }
      return jsonResponse(ea || { success: true, items: [] });
    }
    if (p === '/api/signals') {
      if (SIGNALS_MODE === 'test') {
        var testSigs = buildQaTestSignals();
        return jsonResponse({
          success: true, previewSandbox: true, signalsMode: 'test', signals: testSigs, authorizedTier: 'free',
          entitlement: { callerType: 'visitor', planId: 'QA Test Mode', isPaidEntitled: false },
          dailyQuota: {
            policy: 'free_growth', accessMode: 'free_growth', isUnlimitedFree: true,
            timezone: 'Africa/Cairo', cairoDate: '2026-11-29', dailyQuotaMax: null,
            dailyFreeSignalIds: testSigs.map(function (s) { return s.id; })
          }
        });
      }
      var realSigs = await loadSnapshot('real-signals.json');
      return jsonResponse(realSigs || { success: true, signals: [] });
    }
    if (p === '/api/signals/history') {
      if (SIGNALS_MODE === 'test') {
        var ts = buildQaTestSignals();
        return jsonResponse({
          success: true,
          stats: {
            totalSignals: 18, open: 3, closedSignals: 15, closedAfterEntry: 12, noFill: 3,
            wins: 8, losses: 4, breakeven: 0, unresolved: 0, winRate: 66.7, minSampleForWinRate: 10,
            isWinRateReliable: true, profitFactor: 2.15, profitFactorNote: null, totalR: 6.4, avgR: 0.53,
            tpHits: { tp1: 8, tp2: 5, tp3: 2 },
            byAsset: {
              'XAU/USD': { total: 6, wins: 5, losses: 1, unresolved: 0, r: 3.8, winRate: 83.3 },
              'XAG/USD': { total: 4, wins: 3, losses: 1, unresolved: 0, r: 2.1, winRate: 75.0 },
              'BTC/USD': { total: 4, wins: 2, losses: 2, unresolved: 0, r: 1.2, winRate: 50.0 },
              'USD/JPY': { total: 4, wins: 2, losses: 2, unresolved: 0, r: -0.7, winRate: 50.0 }
            },
            methodology: 'بيانات اختبار الحالات الـ5 (معزولة عن الإنتاج).'
          },
          filteredStats: {}, total: ts.length, ledger: ts
        });
      }
      var realHist = await loadSnapshot('real-signals-history.json');
      return jsonResponse(realHist || { success: true, ledger: [], stats: { byAsset: {} } });
    }
    if (p === '/api/signals/assets') {
      var assets = await loadSnapshot('real-signals-assets.json');
      return jsonResponse(assets || { success: true, assets: [] });
    }

    return jsonResponse({ success: true, previewSandbox: true });
  }

  window.fetch = function (input, init) {
    try {
      var rawUrl = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url ? input.url : ''));
      var u = new URL(rawUrl, window.location.origin);
      if (u.origin === window.location.origin && u.pathname.indexOf('/api/') === 0) {
        var method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
        return handlePreviewApi(u, method);
      }
    } catch (_) {}
    return origFetch(input, init);
  };

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      try {
        var u = new URL(String(url || ''), window.location.origin);
        if (u.origin === window.location.origin && u.pathname.indexOf('/api/') === 0) {
          return true;
        }
      } catch (_) {}
      return origBeacon(url, data);
    };
  }

  // Intercept /api/signals/stream EventSource with either real signals or 5-state QA signals
  if (typeof window.EventSource !== 'undefined') {
    var NativeES = window.EventSource;
    function PreviewEventSource(url, opts) {
      var strUrl = String(url || '');
      if (strUrl.indexOf('/api/signals/stream') === -1) {
        return new NativeES(url, opts);
      }
      var self = this;
      this.url = strUrl;
      this.withCredentials = Boolean(opts && opts.withCredentials);
      this.readyState = 0;
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this._listeners = {};
      this.addEventListener = function (type, fn) {
        if (!self._listeners[type]) self._listeners[type] = [];
        self._listeners[type].push(fn);
      };
      this.removeEventListener = function (type, fn) {
        if (!self._listeners[type]) return;
        self._listeners[type] = self._listeners[type].filter(function (f) { return f !== fn; });
      };
      this.dispatchEvent = function (ev) {
        var list = self._listeners[ev.type] || [];
        for (var i = 0; i < list.length; i++) {
          try { list[i].call(self, ev); } catch (_) {}
        }
        return true;
      };
      this.close = function () { self.readyState = 2; };

      (async function () {
        await Promise.race([initialLiveReady, new Promise(function (r) { setTimeout(r, 800); })]);
        if (self.readyState === 2) return;
        self.readyState = 1;
        var openEv = new Event('open');
        if (typeof self.onopen === 'function') try { self.onopen(openEv); } catch (_) {}
        self.dispatchEvent(openEv);

        var sigs = [];
        if (SIGNALS_MODE === 'test') {
          sigs = buildQaTestSignals();
        } else {
          var realData = await loadSnapshot('real-signals.json');
          sigs = (realData && Array.isArray(realData.signals)) ? realData.signals : [];
        }
        var snapPayload = JSON.stringify({
          seq: 1, type: 'INITIAL_SNAPSHOT', at: new Date().toISOString(),
          cairoDate: '2026-11-29', accessMode: 'free_growth',
          dailyFreeSignalIds: sigs.map(function (s) { return s.id; }),
          callerType: 'visitor', signals: sigs
        });
        var snapEv = new MessageEvent('snapshot', { data: snapPayload, lastEventId: '1' });
        self.dispatchEvent(snapEv);
      })();
    }
    PreviewEventSource.CONNECTING = 0;
    PreviewEventSource.OPEN = 1;
    PreviewEventSource.CLOSED = 2;
    window.EventSource = PreviewEventSource;
  }

  // Subtle floating staging mode pill (ONLY on GitHub preview — zero impact on real app source)
  function mountStagingSwitchPill() {
    if (window.top !== window.self) return; // Don't clutter inside mobile preview iframe
    if (document.getElementById('gp-staging-mode-pill')) return;
    var wrap = document.createElement('div');
    wrap.id = 'gp-staging-mode-pill';
    wrap.setAttribute('dir', 'rtl');
    wrap.style.cssText =
      'position:fixed;bottom:14px;left:14px;z-index:99999;display:flex;align-items:center;gap:6px;' +
      'padding:6px 10px;border-radius:999px;background:rgba(11,12,16,0.94);' +
      'border:1px solid rgba(212,168,71,0.42);box-shadow:0 8px 24px rgba(0,0,0,0.45);' +
      'font-family:Cairo,system-ui,sans-serif;font-size:11px;color:#E5E7EB;backdrop-filter:blur(8px);';

    var dot = document.createElement('span');
    dot.style.cssText = 'width:7px;height:7px;border-radius:999px;background:#39D98A;display:inline-block;';
    wrap.appendChild(dot);

    var label = document.createElement('span');
    label.style.cssText = 'color:#DFBE6F;font-weight:800;white-space:nowrap;';
    label.textContent = SIGNALS_MODE === 'test' ? 'أسعار حية • إشارات اختبار (5 حالات)' : 'أسعار حية • بيانات الموقع الحقيقية';
    wrap.appendChild(label);

    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.style.cssText =
      'border:1px solid rgba(255,255,255,0.16);background:#171923;color:#F3F4F6;border-radius:999px;' +
      'padding:3px 9px;font-size:10.5px;font-weight:700;cursor:pointer;white-space:nowrap;';
    toggleBtn.textContent = SIGNALS_MODE === 'test' ? 'العودة للبيانات الحقيقية' : 'اختبار الحالات الـ5 (LIVE)';
    toggleBtn.onclick = function () {
      var next = SIGNALS_MODE === 'test' ? 'real' : 'test';
      try { localStorage.setItem('gp_preview_signals_mode', next); } catch (_) {}
      var u = new URL(window.location.href);
      u.searchParams.set('signalsMode', next);
      window.location.href = u.toString();
    };
    wrap.appendChild(toggleBtn);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'إخفاء الشريط');
    closeBtn.style.cssText = 'border:none;background:transparent;color:#9CA3AF;font-size:13px;cursor:pointer;padding:0 3px;line-height:1;';
    closeBtn.textContent = '×';
    closeBtn.onclick = function () { wrap.remove(); };
    wrap.appendChild(closeBtn);

    document.body.appendChild(wrap);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountStagingSwitchPill);
  } else {
    mountStagingSwitchPill();
  }
})();
