import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Home,
  Minus,
  Package,
  PartyPopper,
  Pencil,
  Plus,
  Share2,
  ShoppingCart,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** "1.234,50 TL" biçiminde para formatı (tr-TR). */
const fmtTL = (v) =>
  `${num(v).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} TL`;

/** 0,25 / 2 / 1,5 gibi kısa sayı formatı (tr-TR). */
const fmtNum = (v) =>
  num(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 });

/** Virgüllü Türkçe ondalığı da kabul eden sayı ayrıştırıcı. */
const parseDecimal = (v) => {
  const n = parseFloat(String(v ?? "").trim().replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

/** Yerel saat dilimine göre bugünün tarihi: YYYY-AA-GG */
const todayKey = () => {
  const d = new Date();
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Varsayılan alınacak adet: haftalık ihtiyaç − stok (en az 1). */
const defaultQty = (item) =>
  Math.max(1, Math.ceil(num(item.weeklyQty) - num(item.stock)));

/**
 * Geçerli alınacak adet. buyQty girilmişse (0'dan büyükse) o kullanılır;
 * buyQty yoksa/sıfırsa (örn. alışveriş bitince sıfırlanmışsa) varsayılan
 * adet hesaplanır.
 */
const effectiveQty = (item) => {
  const q = Number(item.buyQty);
  return Number.isFinite(q) && q > 0 ? Math.round(q) : defaultQty(item);
};

/** Ürünleri bölüm (section) başlıklarına göre, ilk görünme sırasıyla gruplar. */
const groupBySection = (items) => {
  const groups = [];
  const bySection = new Map();
  for (const item of items) {
    const section = (item.section || "").trim() || "Diğer";
    if (!bySection.has(section)) {
      const group = { section, items: [] };
      bySection.set(section, group);
      groups.push(group);
    }
    bySection.get(section).items.push(item);
  }
  return groups;
};

const DEFAULT_SECTIONS = [
  "Süt Dolabı",
  "Şarküteri",
  "Konserve",
  "Ekmek",
  "Kahvaltılık",
  "Atıştırmalık",
  "Kuruyemiş",
  "Baharat",
  "İçecek",
  "Temizlik",
  "İnternet",
  "Diğer",
];

const EMPTY_FORM = {
  name: "",
  price: "",
  weeklyQty: "1",
  section: "",
  unit: "paket",
  proteinPerPack: "",
};

/* ------------------------------------------------------------------ */
/* Market sekmesi                                                      */
/* ------------------------------------------------------------------ */

export default function MarketTab({ market = [], setMarket, profile }) {
  const [editingId, setEditingId] = useState(null);
  const [priceDraft, setPriceDraft] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [copied, setCopied] = useState(false);

  const items = useMemo(() => (Array.isArray(market) ? market : []), [market]);

  const toBuy = useMemo(() => items.filter((m) => !m.have), [items]);
  const haveItems = useMemo(() => items.filter((m) => m.have), [items]);

  const total = useMemo(
    () => toBuy.reduce((s, m) => s + effectiveQty(m) * num(m.price), 0),
    [toBuy],
  );
  const totalPieces = useMemo(
    () => toBuy.reduce((s, m) => s + effectiveQty(m), 0),
    [toBuy],
  );
  const weeklyBudget = useMemo(
    () => items.reduce((s, m) => s + num(m.price) * num(m.weeklyQty), 0),
    [items],
  );

  /** Gram protein başına en ucuz 3 ürün. */
  const cheapestProtein = useMemo(
    () =>
      items
        .filter((m) => num(m.proteinPerPack) > 0 && num(m.price) > 0)
        .sort(
          (a, b) =>
            num(a.price) / num(a.proteinPerPack) -
            num(b.price) / num(b.proteinPerPack),
        )
        .slice(0, 3),
    [items],
  );

  const knownSections = useMemo(() => {
    const set = new Set(DEFAULT_SECTIONS);
    items.forEach((m) => {
      if ((m.section || "").trim()) set.add(m.section.trim());
    });
    return [...set];
  }, [items]);

  /* Geri bildirim bandını birkaç saniye sonra kapat. */
  useEffect(() => {
    if (!feedback) return undefined;
    const t = setTimeout(() => setFeedback(""), 3500);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(t);
  }, [copied]);

  /* ------------------------- Güncellemeler ------------------------- */

  const updateItem = (id, patch) =>
    setMarket(items.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  const toggleHave = (item) => updateItem(item.id, { have: !item.have });

  const changeQty = (item, delta) =>
    updateItem(item.id, {
      buyQty: Math.max(1, effectiveQty(item) + delta),
    });

  const changeStock = (item, delta) =>
    updateItem(item.id, { stock: Math.max(0, num(item.stock) + delta) });

  const deleteItem = (item) => {
    if (!window.confirm(`"${item.name}" market listesinden silinsin mi?`)) return;
    if (editingId === item.id) setEditingId(null);
    setMarket(items.filter((m) => m.id !== item.id));
    setFeedback("Ürün silindi.");
  };

  /* ------------------------- Fiyat düzenleme ------------------------ */

  const startEditPrice = (item) => {
    setEditingId(item.id);
    setPriceDraft(String(num(item.price)).replace(".", ","));
  };

  const cancelEditPrice = () => {
    setEditingId(null);
    setPriceDraft("");
  };

  const savePrice = (item) => {
    const next = parseDecimal(priceDraft);
    if (Number.isNaN(next) || next <= 0) {
      setFeedback("Geçerli bir fiyat gir (örn. 54,50).");
      return;
    }
    if (next === num(item.price)) {
      cancelEditPrice();
      return;
    }
    updateItem(item.id, {
      prevPrice: num(item.price),
      price: next,
      history: [
        ...(Array.isArray(item.history) ? item.history : []),
        { date: todayKey(), price: next },
      ],
    });
    cancelEditPrice();
    setFeedback(`${item.name} fiyatı ${fmtTL(next)} olarak güncellendi.`);
  };

  /* --------------------------- Liste metni -------------------------- */

  const buildListText = () => {
    const dateLabel = new Date().toLocaleDateString("tr-TR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const lines = [`🛒 Market Listesi — ${dateLabel}`, ""];
    for (const group of groupBySection(toBuy)) {
      lines.push(`— ${group.section} —`);
      for (const item of group.items) {
        const qty = effectiveQty(item);
        lines.push(
          `• ${item.name} × ${qty} — ${fmtTL(qty * num(item.price))}`,
        );
      }
      lines.push("");
    }
    lines.push(`Toplam: ${fmtTL(total)}`);
    return lines.join("\n");
  };

  const copyText = async (text) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      throw new Error("clipboard yok");
    } catch {
      /* Eski WebView'lar için textarea yedeği. */
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const copyList = async () => {
    if (toBuy.length === 0) return;
    const ok = await copyText(buildListText());
    if (ok) {
      setCopied(true);
      setFeedback("Market listesi panoya kopyalandı.");
    } else {
      setFeedback("Kopyalama başarısız oldu, tekrar dene.");
    }
  };

  const shareList = async () => {
    if (toBuy.length === 0) return;
    const text = buildListText();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Market Listesi", text });
        return;
      } catch (err) {
        /* Kullanıcı paylaşımı iptal ettiyse kopyalamaya zorlama. */
        if (err?.name === "AbortError") return;
      }
    }
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      setFeedback("Paylaşım yok; liste panoya kopyalandı.");
    } else {
      setFeedback("Paylaşım/kopyalama başarısız oldu, tekrar dene.");
    }
  };

  /* ------------------------ Alışverişi bitir ------------------------ */

  const finishShopping = () => {
    if (toBuy.length === 0) return;
    const ok = window.confirm(
      `${toBuy.length} ürün (${totalPieces} adet, ${fmtTL(total)}) alındı olarak ` +
        `işaretlensin ve adetler stoklara eklensin mi?`,
    );
    if (!ok) return;
    setMarket(
      items.map((m) =>
        m.have
          ? m
          : {
              ...m,
              stock: num(m.stock) + effectiveQty(m),
              have: true,
              buyQty: 0,
            },
      ),
    );
    setEditingId(null);
    setFeedback("Alışveriş tamamlandı, stoklar güncellendi. Afiyet olsun!");
  };

  /* --------------------------- Yeni ürün ---------------------------- */

  const addProduct = (e) => {
    e.preventDefault();
    const name = form.name.trim();
    const price = parseDecimal(form.price);
    const weeklyQty = parseDecimal(form.weeklyQty);
    const proteinPerPack = parseDecimal(form.proteinPerPack);

    if (!name) {
      setFormError("Ürün adı boş olamaz.");
      return;
    }
    if (Number.isNaN(price) || price <= 0) {
      setFormError("Geçerli bir fiyat gir (örn. 54,50).");
      return;
    }

    const newItem = {
      id: `urun-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      price,
      prevPrice: price,
      weeklyQty: Number.isNaN(weeklyQty) || weeklyQty < 0 ? 1 : weeklyQty,
      proteinPerPack:
        Number.isNaN(proteinPerPack) || proteinPerPack < 0
          ? 0
          : proteinPerPack,
      stock: 0,
      unit: form.unit.trim() || "paket",
      section: form.section.trim() || "Diğer",
      have: false,
      buyQty: 0,
      history: [{ date: todayKey(), price }],
    };

    setMarket([...items, newItem]);
    setForm({ ...EMPTY_FORM, section: form.section });
    setFormError("");
    setShowForm(false);
    setFeedback(`"${name}" alınacaklara eklendi.`);
  };

  /* ----------------------------- Satır ------------------------------ */

  const renderItem = (item) => {
    const qty = effectiveQty(item);
    const lineTotal = qty * num(item.price);
    const stock = num(item.stock);
    const pct =
      num(item.prevPrice) > 0 && num(item.prevPrice) !== num(item.price)
        ? ((num(item.price) - num(item.prevPrice)) / num(item.prevPrice)) * 100
        : 0;
    const tlPerGram =
      num(item.proteinPerPack) > 0
        ? num(item.price) / num(item.proteinPerPack)
        : null;
    const editing = editingId === item.id;

    return (
      <article key={item.id} className="p-3.5 space-y-3">
        {/* Tik + ad + sil */}
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => toggleHave(item)}
            aria-pressed={Boolean(item.have)}
            aria-label={
              item.have
                ? `${item.name}: evde var işaretini kaldır`
                : `${item.name}: evde var olarak işaretle`
            }
            title={item.have ? "Evde var (kaldırmak için dokun)" : "Evde var işaretle"}
            className={`press shrink-0 w-[52px] h-[52px] rounded-2xl border flex items-center justify-center transition-colors ${
              item.have
                ? "bg-lime border-lime text-oled shadow-glow"
                : "bg-oled/70 border-line text-slate-600 active:border-lime/50 active:text-lime"
            }`}
          >
            <Check size={27} strokeWidth={3} className={item.have ? "" : "opacity-40"} />
          </button>

          <div className="flex-1 min-w-0">
            <button
              type="button"
              onClick={() => (editing ? cancelEditPrice() : startEditPrice(item))}
              aria-label={`${item.name} fiyatını düzenle`}
              className="w-full min-h-[48px] text-left flex items-center press"
            >
              <span
                className={`font-bold text-[15px] leading-snug break-words ${
                  item.have
                    ? "text-slate-400 line-through decoration-lime/60 decoration-2"
                    : "text-slate-100"
                }`}
              >
                {item.name}
              </span>
            </button>
            <p className="text-[11px] text-slate-400 -mt-1">
              Haftada {fmtNum(item.weeklyQty)} {item.unit || "paket"}
              {item.priceNote && <>{" • "}{item.priceNote}</>}
              {item.dailyUse && <span className="block text-lime/90 font-semibold">🍽 {item.dailyUse}</span>}
              {tlPerGram !== null && (
                <>
                  {" • "}
                  <span className="text-lime font-bold tabular-nums">
                    {fmtNum(tlPerGram)} TL/g protein
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => deleteItem(item)}
            aria-label={`${item.name} ürününü sil`}
            className="press shrink-0 min-w-[48px] min-h-[48px] rounded-2xl bg-card2 border border-line text-slate-500 flex items-center justify-center active:text-rose-300 active:border-rose-400/40"
          >
            <Trash2 size={18} />
          </button>
        </div>

        {/* Fiyat (tıklayınca inline düzenleme) + satır tutarı */}
        {editing ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 bg-oled/60 border border-lime/35 rounded-2xl p-2">
              <span className="label pl-1.5 shrink-0">Fiyat</span>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={priceDraft}
                onChange={(e) => setPriceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") savePrice(item);
                  if (e.key === "Escape") cancelEditPrice();
                }}
                aria-label={`${item.name} yeni fiyatı (TL)`}
                className="field !min-h-[48px] flex-1 min-w-0 text-center font-extrabold tabular-nums"
              />
              <span className="text-xs font-bold text-slate-400 shrink-0">TL</span>
              <button
                type="button"
                onClick={() => savePrice(item)}
                className="press shrink-0 min-h-[48px] px-4 rounded-xl bg-lime text-oled font-extrabold text-sm"
              >
                Kaydet
              </button>
              <button
                type="button"
                onClick={cancelEditPrice}
                aria-label="Fiyat düzenlemeyi iptal et"
                className="press shrink-0 min-w-[48px] min-h-[48px] rounded-xl bg-card2 border border-line text-slate-300 flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-[11px] text-slate-500 pl-1">
              Eski fiyat ({fmtTL(item.price)}) fiyat geçmişine kaydedilir.
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => startEditPrice(item)}
              aria-label={`${item.name} fiyatını düzenle: ${fmtTL(item.price)}`}
              className="press min-h-[48px] flex items-center gap-2 rounded-xl px-2 -ml-2 text-left flex-wrap"
            >
              <span className="font-extrabold text-[15px] tabular-nums">
                {fmtTL(item.price)}
              </span>
              <span className="text-xs font-semibold text-slate-400">
                / {item.unit || "paket"}
              </span>
              {pct !== 0 && (
                <span
                  className={`text-[11px] font-extrabold px-2 py-1 rounded-full flex items-center gap-0.5 tabular-nums ${
                    pct > 0
                      ? "bg-rose-400/15 text-rose-300"
                      : "bg-lime/15 text-lime"
                  }`}
                >
                  {pct > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                  {pct > 0 ? "+" : ""}
                  {fmtNum(pct)}%
                </span>
              )}
              <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Pencil size={13} /> düzenle
              </span>
            </button>

            {!item.have && (
              <div className="text-right shrink-0">
                <p className="label">Tutar</p>
                <p className="font-extrabold text-lime tabular-nums leading-tight">
                  {fmtTL(lineTotal)}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {qty} × {fmtTL(item.price)}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Stok + adet stepper */}
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="label mb-1.5 flex items-center gap-1">
              <Package size={12} /> Stok
              {stock <= 0 && <span className="text-rose-300 normal-case tracking-normal">• bitti</span>}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => changeStock(item, -1)}
                disabled={stock <= 0}
                aria-label={`${item.name} stoğunu azalt`}
                className="press min-w-[48px] min-h-[48px] rounded-xl bg-card2 border border-line text-slate-200 flex items-center justify-center disabled:opacity-35"
              >
                <Minus size={18} />
              </button>
              <span
                className={`min-w-[52px] text-center font-extrabold tabular-nums ${
                  stock <= 0 ? "text-rose-300" : "text-slate-100"
                }`}
              >
                {fmtNum(stock)}
                <span className="block text-[10px] font-semibold text-slate-500 leading-none">
                  {item.unit || "paket"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => changeStock(item, 1)}
                aria-label={`${item.name} stoğunu artır`}
                className="press min-w-[48px] min-h-[48px] rounded-xl bg-lime/15 border border-lime/35 text-lime flex items-center justify-center"
              >
                <Plus size={18} />
              </button>
            </div>
          </div>

          {!item.have ? (
            <div>
              <p className="label mb-1.5 text-right">Alınacak Adet</p>
              <div className="flex items-stretch rounded-2xl border border-lime/40 bg-lime/[0.07] overflow-hidden">
                <button
                  type="button"
                  onClick={() => changeQty(item, -1)}
                  disabled={qty <= 1}
                  aria-label={`${item.name} alınacak adedini azalt`}
                  className="min-w-[48px] min-h-[48px] flex items-center justify-center text-slate-200 active:bg-white/10 disabled:opacity-35"
                >
                  <Minus size={18} />
                </button>
                <span className="min-w-[52px] flex flex-col items-center justify-center font-extrabold text-base tabular-nums">
                  {qty}
                  <span className="text-[10px] font-semibold text-slate-500 leading-none">
                    {item.unit || "paket"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => changeQty(item, 1)}
                  aria-label={`${item.name} alınacak adedini artır`}
                  className="min-w-[48px] min-h-[48px] flex items-center justify-center text-lime active:bg-lime/15"
                >
                  <Plus size={18} />
                </button>
              </div>
            </div>
          ) : (
            <div className="text-right">
              <p className="label mb-1.5">Durum</p>
              <span className="min-h-[48px] px-3.5 rounded-2xl border border-lime/35 bg-lime/10 text-lime text-sm font-extrabold flex items-center gap-1.5">
                <Home size={16} /> Evde var
              </span>
            </div>
          )}
        </div>
      </article>
    );
  };

  const renderGroups = (list, showSubtotal) =>
    groupBySection(list).map((group) => {
      const subtotal = showSubtotal
        ? group.items.reduce((s, m) => s + effectiveQty(m) * num(m.price), 0)
        : group.items.reduce((s, m) => s + num(m.stock) * num(m.price), 0);
      return (
        <section key={group.section} className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-card2/70 border-b border-line">
            <h4 className="font-extrabold text-sm">{group.section}</h4>
            <p className="text-right shrink-0">
              <span className="block text-[11px] font-semibold text-slate-400">
                {group.items.length} ürün
                {showSubtotal ? " • ara toplam" : " • stok değeri"}
              </span>
              <span
                className={`block font-extrabold tabular-nums leading-tight ${
                  showSubtotal ? "text-lime" : "text-slate-300"
                }`}
              >
                {fmtTL(subtotal)}
              </span>
            </p>
          </div>
          <div className="divide-y divide-line">{group.items.map(renderItem)}</div>
        </section>
      );
    });

  /* ------------------------------ Ekran ------------------------------ */

  return (
    <div className="space-y-3.5 pb-32 animate-fade-up">
      {/* Başlık + özet */}
      <section className="card-lime p-4 space-y-4">
        <div className="flex items-center gap-3">
          <span className="shrink-0 w-[52px] h-[52px] rounded-2xl bg-lime/15 border border-lime/35 text-lime flex items-center justify-center">
            <ShoppingCart size={25} />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold leading-tight">Market Listesi</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {profile?.name ? `${profile.name}, ` : ""}
              evde olanları tikle, kalanı bölüm bölüm al.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-[0.8fr_1.1fr_1.1fr] gap-2">
          <div className="bg-oled/50 border border-line rounded-2xl p-3">
            <p className="label">Alınacak</p>
            <p className="text-lg font-extrabold tabular-nums leading-tight mt-1">
              {toBuy.length}
              <span className="text-xs font-bold text-slate-400"> ürün</span>
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              toplam {totalPieces} adet
            </p>
          </div>
          <div className="bg-oled/50 border border-lime/25 rounded-2xl p-3">
            <p className="label">Toplam Tutar</p>
            <p className="text-[15px] font-extrabold text-lime tabular-nums leading-tight mt-1.5 break-words">
              {fmtTL(total)}
            </p>
            <p className="text-[11px] text-slate-500">bu alışveriş</p>
          </div>
          <div className="bg-oled/50 border border-line rounded-2xl p-3">
            <p className="label">Haftalık Bütçe</p>
            <p className="text-[15px] font-extrabold tabular-nums leading-tight mt-1.5 break-words">
              {fmtTL(weeklyBudget)}
            </p>
            <p className="text-[11px] text-slate-500">tahmini / hafta</p>
          </div>
        </div>
      </section>

      {/* Kopyala / Paylaş / Bitir */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={copyList}
          disabled={toBuy.length === 0}
          className="btn-ghost !min-h-[52px] disabled:opacity-40"
        >
          {copied ? <Check size={17} className="text-lime" /> : <Copy size={17} className="text-lime" />}
          Listeyi Kopyala
        </button>
        <button
          type="button"
          onClick={shareList}
          disabled={toBuy.length === 0}
          className="btn-ghost !min-h-[52px] disabled:opacity-40"
        >
          <Share2 size={17} className="text-lime" />
          Paylaş
        </button>
      </div>
      <button
        type="button"
        onClick={finishShopping}
        disabled={toBuy.length === 0}
        className="btn-primary disabled:opacity-40 disabled:shadow-none"
      >
        <CheckCircle2 size={19} />
        Alışverişi Bitir
        {toBuy.length > 0 && <span className="tabular-nums">• {fmtTL(total)}</span>}
      </button>

      {feedback && (
        <p
          role="status"
          aria-live="polite"
          className="text-[13px] font-semibold text-lime bg-lime/10 border border-lime/30 rounded-2xl px-4 py-3 flex items-center gap-2 animate-pop"
        >
          <CheckCircle2 size={16} className="shrink-0" />
          {feedback}
        </p>
      )}

      {/* En ucuz protein */}
      <section className="card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-[15px] flex items-center gap-2">
            <Trophy size={18} className="text-lime" />
            En Ucuz Protein
          </h3>
          <span className="chip !min-h-[32px] !text-[11px]">TL / g protein</span>
        </div>

        {cheapestProtein.length === 0 ? (
          <p className="text-[13px] text-slate-400 leading-relaxed">
            Protein bilgisi girilmiş ürün yok. Ürün eklerken paket proteinini
            yazarsan en ucuz protein kaynakları burada sıralanır.
          </p>
        ) : (
          <ol className="space-y-2">
            {cheapestProtein.map((item, i) => (
              <li
                key={item.id}
                className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${
                  i === 0
                    ? "border-lime/40 bg-lime/[0.08]"
                    : "border-line bg-oled/50"
                }`}
              >
                <span
                  className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-sm ${
                    i === 0
                      ? "bg-lime text-oled"
                      : "bg-card2 border border-line text-slate-300"
                  }`}
                >
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-bold text-sm leading-snug break-words">
                    {item.name}
                  </span>
                  <span className="block text-[11px] text-slate-400 tabular-nums mt-0.5">
                    {fmtTL(item.price)} • paket başına {fmtNum(item.proteinPerPack)} g protein{item.priceNote ? ` • ${item.priceNote}` : ""}{item.dailyUse ? ` • ${item.dailyUse}` : ""}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block font-extrabold text-lime tabular-nums leading-tight">
                    {fmtNum(num(item.price) / num(item.proteinPerPack))} TL
                  </span>
                  <span className="block text-[11px] text-slate-500">/ g protein</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Alınacaklar */}
      <div className="flex items-end justify-between gap-3 px-1 pt-1">
        <h3 className="font-extrabold text-[17px] flex items-center gap-2">
          <ClipboardList size={19} className="text-lime" />
          Alınacaklar
        </h3>
        <span className="text-xs font-bold text-slate-400 tabular-nums">
          {toBuy.length} ürün • {fmtTL(total)}
        </span>
      </div>

      {items.length === 0 ? (
        <section className="card p-6 text-center space-y-3">
          <ShoppingCart size={36} className="mx-auto text-slate-500" />
          <p className="font-extrabold">Henüz ürün yok</p>
          <p className="text-[13px] text-slate-400 leading-relaxed">
            Market listen boş. Aşağıdaki formdan ilk ürününü ekle; fiyat,
            haftalık adet ve bölümünü yazman yeterli.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="btn-primary"
          >
            <Plus size={18} /> İlk Ürünü Ekle
          </button>
        </section>
      ) : toBuy.length === 0 ? (
        <section className="card-lime p-6 text-center space-y-2">
          <PartyPopper size={34} className="mx-auto text-lime" />
          <p className="font-extrabold">Alınacak ürün kalmadı</p>
          <p className="text-[13px] text-slate-300 leading-relaxed">
            Her şey evde var görünüyor. Bir ürün biterse aşağıdaki
            &quot;Evde Var&quot; listesinden tikini kaldır, tekrar buraya düşsün.
          </p>
        </section>
      ) : (
        renderGroups(toBuy, true)
      )}

      {/* Evde Var */}
      <div className="flex items-end justify-between gap-3 px-1 pt-1">
        <h3 className="font-extrabold text-[17px] flex items-center gap-2">
          <Home size={19} className="text-lime" />
          Evde Var
        </h3>
        <span className="text-xs font-bold text-slate-400 tabular-nums">
          {haveItems.length} ürün
        </span>
      </div>

      {haveItems.length === 0 ? (
        <section className="card p-5 text-center space-y-1.5">
          <Home size={28} className="mx-auto text-slate-500" />
          <p className="font-bold text-sm">Evde var işaretlenen ürün yok</p>
          <p className="text-[13px] text-slate-400 leading-relaxed">
            Alınacaklardaki büyük tik butonuna dokunarak evde olan ürünleri
            buraya taşıyabilirsin.
          </p>
        </section>
      ) : (
        renderGroups(haveItems, false)
      )}

      {/* Yeni ürün ekleme */}
      <section className="card p-4">
        <button
          type="button"
          onClick={() => {
            setShowForm((v) => !v);
            setFormError("");
          }}
          aria-expanded={showForm}
          className="press w-full min-h-[52px] flex items-center justify-between gap-3 text-left"
        >
          <span className="font-extrabold text-[15px] flex items-center gap-2">
            <Plus size={19} className="text-lime" />
            Yeni Ürün Ekle
          </span>
          <span className="text-xs font-bold text-slate-400">
            {showForm ? "Kapat" : "Aç"}
          </span>
        </button>

        {showForm && (
          <form onSubmit={addProduct} className="space-y-3 mt-3 animate-fade-up">
            <div>
              <label htmlFor="market-new-name" className="label block mb-1.5">
                Ürün Adı
              </label>
              <input
                id="market-new-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Örn. Aknaz Lor Peyniri (500g)"
                className="field"
                autoComplete="off"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="market-new-price" className="label block mb-1.5">
                  Fiyat (TL)
                </label>
                <input
                  id="market-new-price"
                  type="text"
                  inputMode="decimal"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="54,50"
                  className="field text-center font-bold tabular-nums"
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor="market-new-weekly" className="label block mb-1.5">
                  Haftalık Adet
                </label>
                <input
                  id="market-new-weekly"
                  type="text"
                  inputMode="decimal"
                  value={form.weeklyQty}
                  onChange={(e) =>
                    setForm({ ...form, weeklyQty: e.target.value })
                  }
                  placeholder="1"
                  className="field text-center font-bold tabular-nums"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="market-new-section" className="label block mb-1.5">
                  Bölüm
                </label>
                <input
                  id="market-new-section"
                  type="text"
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  placeholder="Süt Dolabı"
                  list="market-sections"
                  className="field"
                  autoComplete="off"
                />
                <datalist id="market-sections">
                  {knownSections.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="market-new-unit" className="label block mb-1.5">
                  Birim
                </label>
                <input
                  id="market-new-unit"
                  type="text"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  placeholder="paket"
                  className="field text-center"
                  autoComplete="off"
                />
              </div>
            </div>

            <div>
              <label htmlFor="market-new-protein" className="label block mb-1.5">
                Paket Proteini (g) — isteğe bağlı
              </label>
              <input
                id="market-new-protein"
                type="text"
                inputMode="decimal"
                value={form.proteinPerPack}
                onChange={(e) =>
                  setForm({ ...form, proteinPerPack: e.target.value })
                }
                placeholder="Örn. 65"
                className="field text-center font-bold tabular-nums"
                autoComplete="off"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Yazarsan ürün &quot;En Ucuz Protein&quot; sıralamasına girer.
              </p>
            </div>

            {formError && (
              <p
                role="alert"
                className="text-[13px] font-semibold text-rose-200 bg-rose-400/10 border border-rose-400/30 rounded-2xl px-4 py-3"
              >
                {formError}
              </p>
            )}

            <button type="submit" className="btn-primary">
              <Plus size={18} /> Ürünü Alınacaklara Ekle
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
