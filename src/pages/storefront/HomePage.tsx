import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  ShieldCheck,
  Sparkles,
  Tag,
  Truck,
  Zap,
} from 'lucide-react';
import { ProductCard } from '../../components/shared/ProductCard.tsx';
import { SmartImage } from '../../components/shared/SmartImage.tsx';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch } from '../../lib/apiClient.ts';
import { usePWAInstall } from '../../lib/usePWAInstall.ts';
import type { BrandItem, CategoryNode, ProductSummary } from '../../types/store.ts';

interface BannerItem {
  id: string;
  placement: string;
  title: string;
  subtitle?: string;
  image_desktop_url: string;
  image_mobile_url?: string;
  backup_url?: string;
  link_url: string;
  product_id?: string | null;
  product_slug?: string | null;
  product_title?: string | null;
}

interface FlashDealItem extends ProductSummary {
  flash_price: string;
  stock_limit: number;
  sold_count: number;
}

interface HomeData {
  banners: BannerItem[];
  flashSale: { id: string; title: string; end_time: string; items: FlashDealItem[] } | null;
  officialBrands: BrandItem[];
  topCategories: CategoryNode[];
  justForYou: ProductSummary[];
}

export const HomePage: React.FC = () => {
  const {
    identity,
    theme,
    categories,
    homepageSections,
    lang,
    t,
    navigate,
    recentlyViewed,
    setPwaModalOpen,
    showToast,
  } = useStore();
  const { isInstallable, install } = usePWAInstall();

  const [home, setHome] = useState<HomeData | null>(null);
  const [heroIdx, setHeroIdx] = useState(0);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [countdown, setCountdown] = useState({ h: '00', m: '00', s: '00' });
  const [extraProducts, setExtraProducts] = useState<ProductSummary[]>([]);
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiFetch<HomeData>('/home')
      .then(setHome)
      .catch(() => {});
  }, []);

  const heroBanners = (home?.banners || []).filter((b) => b.placement === 'hero');
  const shortcutBanners = (home?.banners || []).filter(
    (b) => b.placement === 'shortcut' || b.placement === 'promo_strip'
  );
  const activeHero = heroBanners.length > 0 ? heroBanners[heroIdx % heroBanners.length] : null;

  useEffect(() => {
    if (heroBanners.length <= 1) return;
    const timer = setInterval(() => {
      setHeroIdx((i) => (i + 1) % heroBanners.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [heroBanners.length]);

  useEffect(() => {
    if (!home?.flashSale?.end_time) return;
    const endMs = new Date(home.flashSale.end_time).getTime();
    const tick = () => {
      const diff = Math.max(0, endMs - Date.now());
      const h = String(Math.floor(diff / 3600000)).padStart(2, '0');
      const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
      const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
      setCountdown({ h, m, s });
    };
    tick();
    const tmr = setInterval(tick, 1000);
    return () => clearInterval(tmr);
  }, [home?.flashSale?.end_time]);

  const l1Cats = categories.filter((c) => !c.parent_id);
  const getChildren = (pid: string) => categories.filter((c) => c.parent_id === pid);
  const catName = (c: CategoryNode) => (lang === 'bn' && c.name_bn ? c.name_bn : c.name_en);

  const loadMoreProducts = async () => {
    const nextPage = page + 1;
    const res = await apiFetch<{ items: ProductSummary[] }>(`/products?page=${nextPage}&limit=12`);
    if (res.items.length > 0) {
      setExtraProducts((prev) => [...prev, ...res.items]);
      setPage(nextPage);
    }
  };

  const gridColsClass =
    theme.desktop_grid_cols === 4
      ? 'lg:grid-cols-4'
      : theme.desktop_grid_cols === 5
      ? 'lg:grid-cols-5'
      : 'lg:grid-cols-6';

  const sectionEnabled = (key: string) => {
    if (homepageSections.length === 0) return true;
    const found = homepageSections.find((s) => s.key === key);
    return found ? found.enabled : true;
  };

  const defaultShortcuts = [
    { label: 'Official Mall', icon: ShieldCheck, url: '/catalog?mall=true', color: '#d0011b' },
    { label: 'Free Delivery', icon: Truck, url: '/catalog?free_delivery=true', color: '#00a650' },
    { label: 'Flash Sale', icon: Zap, url: '/flash-sale', color: '#f85606' },
    { label: 'Choice Picks', icon: Sparkles, url: '/catalog?choice=true', color: '#2abbe8' },
    { label: 'COD Deals', icon: Tag, url: '/catalog?cod=true', color: '#0f172a' },
    { label: 'Top Selling', icon: Flame, url: '/catalog?sort=top_sales', color: '#ff330c' },
  ];

  const allJustForYou = [...(home?.justForYou || []), ...extraProducts];

  return (
    <div className="max-w-[1188px] mx-auto px-3 py-3 space-y-5">
      {/* 1. Hero Section */}
      {sectionEnabled('hero') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Desktop Left Category Sidebar */}
          <div
            className="hidden lg:block lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] py-2 relative z-20"
            onMouseLeave={() => setHoveredCat(null)}
          >
            {l1Cats.length === 0 ? (
              <div className="px-3 py-4 text-xs text-[#757575]">No categories added yet.</div>
            ) : (
              l1Cats.slice(0, 11).map((c) => (
                <div key={c.id} onMouseEnter={() => setHoveredCat(c.id)}>
                  <button
                    type="button"
                    onClick={() => navigate(`/category/${c.slug}`)}
                    className={`w-full text-left px-3 py-1.5 text-[12px] flex items-center justify-between hover:bg-[#f5f5f5] ${
                      hoveredCat === c.id ? 'text-[var(--brand-primary)] font-semibold bg-[#f5f5f5]' : 'text-[#212121]'
                    }`}
                  >
                    <span className="truncate">{catName(c)}</span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  </button>
                </div>
              ))
            )}

            {hoveredCat && getChildren(hoveredCat).length > 0 && (
              <div className="absolute left-full top-0 w-[440px] min-h-full bg-white border border-[#eff0f5] shadow-xl p-4 grid grid-cols-2 gap-3 z-30">
                {getChildren(hoveredCat).map((c2) => (
                  <div key={c2.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/category/${c2.slug}`)}
                      className="text-xs font-bold text-[#212121] hover:text-[var(--brand-primary)]"
                    >
                      {catName(c2)}
                    </button>
                    <div className="mt-1 space-y-0.5">
                      {getChildren(c2.id).map((c3) => (
                        <button
                          key={c3.id}
                          type="button"
                          onClick={() => navigate(`/category/${c3.slug}`)}
                          className="block text-[11px] text-[#757575] hover:text-[var(--brand-primary)]"
                        >
                          {catName(c3)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Center Hero Carousel */}
          <div className="lg:col-span-8 relative rounded-[var(--radius-card)] overflow-hidden bg-gradient-to-r from-[#f85606] to-[#ff7b39] aspect-[1200/516] lg:aspect-auto lg:h-[330px] flex items-center">
            {activeHero ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      activeHero.product_slug
                        ? `/products/${activeHero.product_slug}`
                        : activeHero.link_url || '/catalog'
                    )
                  }
                  className="w-full h-full block overflow-hidden relative group"
                >
                  <SmartImage
                    primaryUrl={activeHero.image_desktop_url}
                    backupUrl={activeHero.backup_url}
                    alt={activeHero.title}
                    className="w-full h-full object-cover object-center"
                  />
                  {activeHero.product_slug && (
                    <span className="absolute bottom-3 right-3 px-2.5 py-1 bg-black/70 text-white text-[11px] font-semibold rounded opacity-90 group-hover:opacity-100">
                      {activeHero.product_title || 'View Product'} →
                    </span>
                  )}
                </button>
                {heroBanners.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setHeroIdx((heroIdx - 1 + heroBanners.length) % heroBanners.length)}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-10 bg-black/30 hover:bg-black/50 text-white flex items-center justify-center rounded"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHeroIdx((heroIdx + 1) % heroBanners.length)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-10 bg-black/30 hover:bg-black/50 text-white flex items-center justify-center rounded"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                      {heroBanners.map((b, i) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setHeroIdx(i)}
                          className={`w-2.5 h-2.5 rounded-full ${i === heroIdx ? 'bg-white' : 'bg-white/40'}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="p-6 sm:p-10 text-white max-w-lg">
                <h1 className="text-2xl sm:text-4xl font-extrabold leading-tight">{identity.site_name}</h1>
                <p className="text-sm sm:text-base opacity-95 mt-2">{identity.tagline}</p>
                <button
                  type="button"
                  onClick={() => navigate('/catalog')}
                  className="mt-5 px-5 py-2.5 bg-white text-[var(--brand-primary)] text-xs font-bold rounded shadow"
                >
                  {t('shopAllProducts')}
                </button>
              </div>
            )}
          </div>

          {/* Right Promo / PWA Install Card */}
          <div className="hidden lg:flex lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] p-3.5 flex-col justify-between">
            <div>
              <div className="text-xs font-bold text-[#212121]">{identity.site_name} App</div>
              <p className="text-[11px] text-[#757575] mt-1">Fast checkout, live order alerts & instant support.</p>
              <div className="mt-3 space-y-2 text-[11px] text-[#212121]">
                <div className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#00a650]" />
                  <span>Nationwide Delivery</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                  <span>Verified Authentic</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (isInstallable) {
                  const ok = await install();
                  if (ok) showToast(lang === 'bn' ? 'অ্যাপ ইনস্টল হয়েছে!' : 'App installed!', 'success');
                } else {
                  setPwaModalOpen(true);
                }
              }}
              className="w-full py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold rounded flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {t('installApp')}
            </button>
          </div>
        </div>
      )}

      {/* 2. Campaign & Service Shortcut Strip */}
      {sectionEnabled('shortcuts') && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] p-3 grid grid-cols-3 sm:grid-cols-6 gap-2">
          {shortcutBanners.length > 0
            ? shortcutBanners.map((sb) => (
                <button
                  key={sb.id}
                  type="button"
                  onClick={() =>
                    navigate(sb.product_slug ? `/products/${sb.product_slug}` : sb.link_url || '/catalog')
                  }
                  className="flex flex-col items-center gap-1.5 p-2 rounded hover:bg-[#f5f5f5]"
                >
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-[#f5f5f5]">
                    <SmartImage primaryUrl={sb.image_desktop_url} backupUrl={sb.backup_url} alt={sb.title} />
                  </div>
                  <span className="text-[11px] font-medium text-[#212121] text-center line-clamp-1">{sb.title}</span>
                </button>
              ))
            : defaultShortcuts.map((sc) => {
                const Icon = sc.icon;
                return (
                  <button
                    key={sc.label}
                    type="button"
                    onClick={() => navigate(sc.url)}
                    className="flex flex-col items-center gap-1.5 p-2 rounded hover:bg-[#f5f5f5]"
                  >
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white"
                      style={{ backgroundColor: sc.color }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-medium text-[#212121] text-center">{sc.label}</span>
                  </button>
                );
              })}
        </div>
      )}

      {/* 3. Flash Sale */}
      {sectionEnabled('flash_sale') && home?.flashSale && home.flashSale.items.length > 0 && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-4 flex-wrap">
              <h2 className="text-lg font-bold text-[#212121]">{t('flashSale')}</h2>
              <span className="text-xs font-bold text-[var(--brand-primary)]">{t('onSaleNow')}</span>
              <div className="flex items-center gap-1.5 text-xs tabular-nums">
                <span className="text-[#757575]">{t('endingIn')}</span>
                <span className="px-2 py-1 bg-[#ff330c] text-white font-bold rounded-[2px]">{countdown.h}</span>
                <span>:</span>
                <span className="px-2 py-1 bg-[#ff330c] text-white font-bold rounded-[2px]">{countdown.m}</span>
                <span>:</span>
                <span className="px-2 py-1 bg-[#ff330c] text-white font-bold rounded-[2px]">{countdown.s}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/flash-sale')}
              className="px-3 py-1.5 text-xs font-bold text-[var(--brand-primary)] border border-[var(--brand-primary)] rounded hover:bg-[#fff7f2]"
            >
              {t('shopAllProducts')}
            </button>
          </div>
          <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {home.flashSale.items.slice(0, 6).map((item) => {
              const pct = item.stock_limit > 0 ? Math.min(100, Math.round((item.sold_count / item.stock_limit) * 100)) : 0;
              const itemKey = (item as FlashDealItem & { item_id?: string }).item_id || item.id;
              return (
                <div key={itemKey} className="flex flex-col">
                  <ProductCard product={{ ...item, discount_price: item.flash_price }} />
                  <div className="mt-1 px-1">
                    <div className="w-full h-1.5 bg-[#eff0f5] rounded-full overflow-hidden">
                      <div className="h-full bg-[#ff330c]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[10px] text-[#757575] mt-0.5 tabular-nums">
                      {item.sold_count}/{item.stock_limit} claimed
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Official Brands / Mall Strip */}
      {sectionEnabled('mall_strip') && home && home.officialBrands.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-lg font-bold text-[#212121]">{t('officialBrands')}</h2>
            <button
              type="button"
              onClick={() => navigate('/catalog?mall=true')}
              className="text-xs font-bold text-[var(--brand-primary)]"
            >
              {t('shopAllProducts')} ›
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {home.officialBrands.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => navigate(`/catalog?brand=${b.slug}`)}
                className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] p-3 flex flex-col items-center gap-2 hover:shadow"
              >
                <div className="w-14 h-14 rounded overflow-hidden bg-[#f5f5f5]">
                  <SmartImage primaryUrl={b.logo_url} alt={b.name} className="w-full h-full object-contain p-1" />
                </div>
                <span className="text-xs font-semibold text-[#212121] truncate w-full text-center">{b.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 5. Categories Grid */}
      {sectionEnabled('categories') && l1Cats.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-[#212121] mb-2.5">{t('categories')}</h2>
          <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] overflow-hidden">
            {l1Cats.slice(0, 16).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/category/${c.slug}`)}
                className="p-3 border-r border-b border-[var(--border-subtle)] flex flex-col items-center gap-2 hover:shadow-inner hover:bg-[#fafafa]"
              >
                <div className="w-12 h-12 rounded bg-[#f5f5f5] overflow-hidden">
                  <SmartImage primaryUrl={c.image_url || c.icon_url} alt={catName(c)} />
                </div>
                <span className="text-[11px] text-[#212121] text-center line-clamp-2">{catName(c)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 6. Just For You */}
      {sectionEnabled('just_for_you') && (
        <section>
          <h2 className="text-lg font-bold text-[#212121] mb-2.5">{t('justForYou')}</h2>
          {allJustForYou.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-card)] p-10 text-center">
              <p className="text-sm font-semibold text-[#212121]">Your store catalog is ready for products.</p>
              <p className="text-xs text-[#757575] mt-1">
                Sign in to your Admin Panel to publish categories, brands, banners, and products.
              </p>
            </div>
          ) : (
            <>
              <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 ${gridColsClass} gap-2.5`}>
                {allJustForYou.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={loadMoreProducts}
                  className="px-10 py-2.5 border border-[var(--brand-primary)] text-[var(--brand-primary)] text-xs font-bold rounded hover:bg-[#fff7f2]"
                >
                  {t('loadMore')}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* 7. Recently Viewed */}
      {sectionEnabled('recently_viewed') && recentlyViewed.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-[#212121] mb-2.5">{t('recentlyViewed')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {recentlyViewed.slice(0, 6).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
