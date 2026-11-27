import React from 'react';
import { GitCompare, Heart, ShoppingCart, Star } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import type { ProductSummary } from '../../types/store.ts';
import { SmartImage } from './SmartImage.tsx';

interface ProductCardProps {
  product: ProductSummary;
  compact?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { identity, theme, lang, t, navigate, wishlistIds, toggleWishlist, compareList, toggleCompare, addToCart } =
    useStore();

  const isWished = wishlistIds.includes(product.id);
  const isCompared = compareList.some((p) => p.id === product.id);
  const basePrice = Number(product.base_price);
  const discPrice = product.discount_price ? Number(product.discount_price) : null;
  const activePrice = discPrice && discPrice < basePrice ? discPrice : basePrice;
  const title = lang === 'bn' && product.title_bn ? product.title_bn : product.title_en;
  const ratingVal = Number(product.rating_avg || 0);

  return (
    <div
      onClick={() => navigate(`/products/${product.slug}`)}
      className="group relative flex flex-col bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md overflow-hidden"
      style={{
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Image */}
      <div className="relative aspect-square w-full bg-[#fafafa] overflow-hidden">
        <SmartImage
          primaryUrl={product.primary_image}
          backupUrl={product.backup_image}
          alt={title}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Top-left subtle badge */}
        <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
          {product.is_mall && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-[#d0011b] text-white rounded-[2px]">
              Mall
            </span>
          )}
          {!product.is_mall && product.is_choice && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-[#f85606] text-white rounded-[2px]">
              Choice
            </span>
          )}
        </div>

        {/* Hover action icons */}
        <div className="absolute top-1.5 right-1.5 flex flex-col gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            title="Wishlist"
            onClick={(e) => {
              e.stopPropagation();
              toggleWishlist(product.id);
            }}
            className="w-7 h-7 rounded-full bg-white/95 shadow flex items-center justify-center hover:scale-105 transition"
          >
            <Heart className={`w-3.5 h-3.5 ${isWished ? 'fill-[#ff330c] text-[#ff330c]' : 'text-[#757575]'}`} />
          </button>
          <button
            type="button"
            title={t('compare')}
            onClick={(e) => {
              e.stopPropagation();
              toggleCompare(product);
            }}
            className={`w-7 h-7 rounded-full shadow flex items-center justify-center hover:scale-105 transition ${
              isCompared ? 'bg-[var(--brand-secondary)] text-white' : 'bg-white/95 text-[#757575]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
          </button>
        </div>

        {product.is_free_delivery && (
          <div className="absolute bottom-0 left-0 right-0 bg-[#00a650]/90 text-white text-[10px] font-medium px-2 py-0.5 truncate">
            {t('freeDelivery')}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
        <h3 className="text-[13px] leading-[1.35] text-[var(--text-primary)] font-medium line-clamp-2 min-h-[35px]">
          {title}
        </h3>

        <div>
          <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
            <span className="text-[16px] font-bold text-[var(--brand-primary)]">
              {identity.currency_symbol}
              {activePrice.toLocaleString()}
            </span>
            {discPrice && discPrice < basePrice && (
              <>
                <span className="text-[11px] text-[#9e9e9e] line-through">
                  {identity.currency_symbol}
                  {basePrice.toLocaleString()}
                </span>
                <span className="text-[11px] font-semibold px-1 py-0.2 bg-[#ffeae0] text-[#f85606] rounded-[2px]">
                  -{product.discount_pct}%
                </span>
              </>
            )}
          </div>

          {theme.product_card_style !== 'minimal' && (
            <div className="mt-1 flex items-center justify-between text-[11px] text-[#757575] tabular-nums">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-3 h-3 ${
                      s <= Math.round(ratingVal) ? 'fill-[#faca51] text-[#faca51]' : 'fill-[#dadada] text-[#dadada]'
                    }`}
                  />
                ))}
                <span className="ml-0.5">({product.rating_count})</span>
              </div>
              {product.sold_count > 0 && (
                <span>
                  {product.sold_count} {t('sold')}
                </span>
              )}
            </div>
          )}

          {theme.product_card_style === 'quick_add_button' && (
            <button
              type="button"
              disabled={product.stock_total <= 0}
              onClick={(e) => {
                e.stopPropagation();
                addToCart(product, null, 1);
              }}
              className="mt-2 w-full py-1.5 text-xs font-semibold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] disabled:bg-gray-300 flex items-center justify-center gap-1"
              style={{ borderRadius: 'var(--radius-btn)' }}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              {product.stock_total > 0 ? t('addToCart') : t('outOfStock')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
