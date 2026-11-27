# 01 — Design System, Exact Color Palette, Typography & Iconography

> **STRICT RULE:** Use these exact hex codes, spacing tokens, and icon placements across the Storefront, Seller Center, and Admin Panel. All Storefront brand colors and icons MUST read from CSS variables (`--brand-primary`, etc.) populated dynamically from `site_settings` so the Super Admin can customize them live.

---

## 1. Customer Storefront Color Palette (Daraz-Matched)

| Token Name | Default Hex | Usage |
| :--- | :--- | :--- |
| `--brand-primary` | `#f85606` | Primary CTA buttons (`Add to Cart`, `SEARCH`, `LOGIN`), active links, price text, discount highlights, active tabs. |
| `--brand-primary-hover` | `#d94802` | Hover state for primary buttons and links. |
| `--brand-secondary` | `#2abbe8` | `Buy Now` button (Daraz signature cyan-blue) & secondary info highlights. |
| `--brand-secondary-hover` | `#1da3ce` | Hover state for `Buy Now` button. |
| `--brand-accent-red` | `#ff330c` | `Mall` / `Flash Sale` urgent badges, cart count badge, live countdown highlights. |
| `--mall-badge-bg` | `#d0011b` | Official / Mall store badge background (`#ffffff` text). |
| `--bg-canvas` | `#f5f5f5` | Main page background behind white cards/sections. |
| `--bg-surface` | `#ffffff` | Product cards, header, white content containers, modals. |
| `--bg-top-bar` | `#f5f5f5` | Top utility bar background (`Save More on App`, `Become a Seller`, etc.). |
| `--bg-footer` | `#f4f4f6` | Main footer background; bottom copyright strip `#ffffff`. |
| `--text-primary` | `#212121` | Product titles, headings, body text. |
| `--text-secondary` | `#757575` | Subtitles, seller metrics, sold counts, breadcrumb links. |
| `--text-muted` | `#9e9e9e` | Original strikethrough price, placeholders, disabled states. |
| `--border-subtle` | `#eff0f5` | Card dividers, input borders, table borders. |
| `--star-gold` | `#faca51` | Filled rating stars (unfilled star `#dadada`). |
| `--success-green` | `#00a650` | `Cash on Delivery Available`, `In Stock`, `Verified Purchase`, `Free Delivery` text. |
| `--discount-pill-bg` | `#ffeae0` | Soft orange pill background for `-44%` discount tags (text `#f85606`). |

---

## 2. Admin Panel & Seller Center Color Palette

| Token Name | Default Hex | Usage |
| :--- | :--- | :--- |
| `--admin-sidebar-bg` | `#0f172a` | Left navigation sidebar (Slate 900). |
| `--admin-sidebar-text` | `#cbd5e1` | Inactive sidebar item text/icon. |
| `--admin-sidebar-active` | `#1e293b` | Active sidebar item background + left border `#f85606` + white text `#ffffff`. |
| `--admin-canvas` | `#f8fafc` | Main dashboard background (Slate 50). |
| `--admin-card` | `#ffffff` | Stat cards, tables, forms (1px solid `#e2e8f0`, shadow-sm). |
| `--admin-text` | `#0f172a` | Primary headings & table text. |
| `--admin-muted` | `#64748b` | Secondary labels & timestamps. |
| `--status-pending` | `#fef3c7` / `#b45309` | Pending order / KYC / payout pill. |
| `--status-approved` | `#dcfce7` / `#15803d` | Delivered / Approved / Healthy DB pill. |
| `--status-danger` | `#fee2e2` / `#b91c1c` | Cancelled / Suspended / Failed DB pill. |
| `--status-info` | `#dbeafe` / `#1d4ed8` | Shipped / Processing / Syncing pill. |

*(Seller Center uses the same clean layout with a `#1e1b4b` Indigo-950 sidebar to visually distinguish it from Super Admin.)*

---

## 3. Typography & Layout Grid

- **Fonts:**
  - English: `EuclidCircularA`, `Inter`, `Roboto`, sans-serif.
  - Bengali (`lang="bn"`): `Hind Siliguri`, `Noto Sans Bengali`, sans-serif.
- **Container Width:** Max width `1188px` centered on desktop (`px-3` on mobile/tablet).
- **Breakpoints:**
  - Mobile: `< 640px` (2-column product grid, bottom sticky action bar on PDP)
  - Tablet: `640px – 1023px` (3–4 column product grid, collapsible filter drawer)
  - Desktop: `>= 1024px` (5–6 column product grid on Home/Flash Sale, 4-column + 240px left filter sidebar on Catalog)
- **Border Radius:** Cards `4px`–`8px`, Buttons `4px`, Search Input `2px`–`4px`, Badges `2px`–`4px`.

---

## 3.1 Admin-Controlled Live Design Customizer Tokens

Every Storefront instance reads these design tokens from `site_settings` (`theme_config`), allowing each owner/buyer to customize the look & feel from the Admin Panel **without touching code**:

| Setting Key | Options / Range | Default |
| :--- | :--- | :--- |
| `color_preset` | `Daraz Orange`, `Ocean Blue`, `Emerald Green`, `Royal Purple`, `Dark Slate`, `Custom` | `Daraz Orange` |
| `brand_primary` | Hex Color Picker | `#f85606` |
| `brand_primary_hover` | Hex Color Picker | `#d94802` |
| `brand_secondary` | Hex Color Picker | `#2abbe8` |
| `bg_canvas` / `bg_surface` / `bg_footer` | Hex Color Pickers | `#f5f5f5` / `#ffffff` / `#f4f4f6` |
| `border_radius_style` | `sharp (0px)`, `classic (4px)`, `rounded (8px)`, `pill (12px)` | `classic (4px)` |
| `card_shadow` | `none`, `subtle`, `elevated` | `subtle` |
| `header_style` | `classic_sticky`, `compact`, `centered_logo` | `classic_sticky` |
| `product_card_style` | `daraz_classic`, `minimal`, `quick_add_button` | `daraz_classic` |
| `desktop_grid_cols` | `4`, `5`, `6` | `6` (Home) / `4` (Catalog) |
| `font_family` | `Euclid/Inter`, `Roboto`, `Poppins`, `Hind Siliguri` | `Euclid/Inter` |

---

## 4. Complete Icon Inventory & Placement

All icons use `lucide-react` by default and can be overridden via **Admin Panel → Branding → Icon Manager** (uploading custom SVG/PNG).

| Location | Icon Name (Lucide) | Size / Color | Exact Placement & Click Behavior |
| :--- | :--- | :--- | :--- |
| **Search Bar** | `Search` | `20px`, `#ffffff` on `#f85606` bg | Right end of search input; submits search query. |
| **Header Cart** | `ShoppingCart` | `26px`, `#212121` | Right of search bar with `#f85606` circular count badge; goes to `/cart`. |
| **Header Wishlist** | `Heart` | `22px`, `#212121` | Optional next to Cart; goes to `/account/wishlist`. |
| **Categories Dropdown** | `ChevronDown` | `16px`, `#212121` | Next to `Categories` text; opens 3-level mega-menu. |
| **Category Sidebar Items** | Category-specific SVG/Thumb | `18px` | Left of each Level-1 category name in Hero sidebar. |
| **Hero Carousel Arrows** | `ChevronLeft` / `ChevronRight` | `24px`, `#ffffff` on `rgba(0,0,0,0.3)` | Left/right edges of Hero banner; switches slides. |
| **Product Card Rating** | `Star` | `12px`, `#faca51` | Inline 5-star row below price + `(count)`. |
| **Product Card Wishlist** | `Heart` | `16px`, `#757575` / `#ff330c` | Top-right of product card on hover; toggles wishlist. |
| **Catalog View Toggle** | `LayoutGrid` / `List` | `18px`, `#f85606` when active | Top-right of catalog results; switches Grid vs List layout. |
| **PDP Share** | `Share2` | `18px`, `#757575` | Top-right of PDP title block; opens share popover (Copy Link, WhatsApp, Facebook). |
| **PDP Wishlist** | `Heart` | `20px`, `#757575` / `#ff330c` | Next to Share icon; toggles wishlist. |
| **PDP Delivery Location** | `MapPin` | `16px`, `#757575` | Delivery Options card; shows selected area + `CHANGE` button. |
| **PDP COD & Delivery** | `Truck` / `Banknote` | `16px`, `#00a650` | Beside Standard Delivery & Cash on Delivery Available. |
| **PDP Return & Warranty** | `RotateCcw` / `ShieldCheck` | `16px`, `#757575` | Return & Warranty sidebar section. |
| **PDP Seller Chat** | `MessageSquare` | `16px`, `#2abbe8` | `Chat Now` button inside Sold By card; opens chat drawer with product card attached. |
| **Floating Chat Widget** | `MessageCircle` | `20px`, `#ffffff` on `#003e52`/`#f85606` | Bottom-right fixed button (`Messages`); opens Buyer-Seller & Support inbox. |
| **Password Eye** | `Eye` / `EyeOff` | `18px`, `#757575` | Inside password input on Login/Register. |
| **Cart Item Actions** | `Trash2` / `Heart` | `16px`, `#757575` | Right side of each cart row; delete or move to wishlist. |
| **Footer Social Icons** | `Facebook`, `Youtube`, `Twitter`, `Instagram` | `24px` | Footer bottom-right `Follow Us` section. |
| **Footer Payment Icons** | Custom SVGs (`COD`, `Visa`, `Mastercard`, `Amex`, `bKash`, `Nagad`, `Rocket`) | `40x26px` | Footer `Payment Methods` grid (editable from Admin). |
