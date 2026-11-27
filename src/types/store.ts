export interface StoreIdentity {
  site_name: string;
  tagline: string;
  currency_symbol: string;
  currency_code: string;
  default_language: 'en' | 'bn';
  support_email: string;
  support_phone: string;
  logo_url: string;
  logo_dark_url: string;
  favicon_url: string;
  pwa_icon_192: string;
  pwa_icon_512: string;
  dbid_number: string;
  copyright_text: string;
  social_links: {
    facebook?: string;
    youtube?: string;
    twitter?: string;
    instagram?: string;
  };
}

export interface ThemeConfig {
  color_preset: string;
  brand_primary: string;
  brand_primary_hover: string;
  brand_secondary: string;
  brand_secondary_hover: string;
  bg_canvas: string;
  bg_surface: string;
  bg_footer: string;
  admin_sidebar_bg: string;
  border_radius_style: 'sharp' | 'classic' | 'rounded' | 'pill';
  card_shadow: 'none' | 'subtle' | 'elevated';
  header_style: 'classic_sticky' | 'compact' | 'centered_logo';
  product_card_style: 'daraz_classic' | 'minimal' | 'quick_add_button';
  desktop_grid_cols: 4 | 5 | 6;
  font_family: string;
}

export interface CategoryNode {
  id: string;
  parent_id: string | null;
  name_en: string;
  name_bn: string;
  slug: string;
  icon_url: string | null;
  image_url: string | null;
  sort_order: number;
}

export interface BrandItem {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  is_official: boolean;
}

export interface ProductSummary {
  id: string;
  title_en: string;
  title_bn: string;
  slug: string;
  base_price: string | number;
  discount_price: string | number | null;
  discount_pct: number;
  stock_total: number;
  sold_count: number;
  rating_avg: string | number;
  rating_count: number;
  is_mall: boolean;
  is_choice: boolean;
  is_free_delivery: boolean;
  is_cod_available: boolean;
  shipped_from: string;
  primary_image: string | null;
  backup_image: string | null;
  brand_name?: string;
  brand_slug?: string;
}

export interface CartLine {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  is_selected: boolean;
  title_en: string;
  title_bn: string;
  slug: string;
  base_price: string | number;
  discount_price: string | number | null;
  variant_name: string | null;
  variant_price: string | number | null;
  variant_discount_price: string | number | null;
  variant_image: string | null;
  primary_image: string | null;
  backup_image: string | null;
  stock_total: number;
  variant_stock: number | null;
  is_free_delivery: boolean;
  is_cod_available: boolean;
}

export interface CustomerUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatar_url?: string | null;
  coins_balance: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'sub_admin';
  permissions: string[];
  isSuperAdmin: boolean;
}

export interface DeliveryZone {
  id: string;
  division: string;
  district: string;
  area: string;
  base_fee: string | number;
  per_kg_fee: string | number;
  cod_available: boolean;
  estimated_days: string;
}
