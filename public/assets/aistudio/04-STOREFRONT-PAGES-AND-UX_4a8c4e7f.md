# 04 — Customer Storefront: Complete Page-by-Page & Click-by-Click Spec

> **STRICT RULE:** Every section, button, filter, modal, and click action below MUST be implemented accurately for Mobile, Tablet, Laptop, and Desktop.

---

## 1. Global Chrome (Rendered on All Storefront Pages)

1. **Top Utility Bar (`h-7`, `#f5f5f5`, `12px` text `#212121`, hidden/collapsed cleanly on mobile):**
   - Left: `Save More on App` (click opens **Install PWA App** modal/prompt) | `Help & Support` (dropdown: Help Center, Track Order, Returns & Refunds, Contact Us).
   - Right:
     - Logged out: `Login` | `Sign Up`.
     - Logged in: User Avatar + Name dropdown (`Manage My Account`, `My Orders`, `My Wishlist`, `My Reviews`, `My Returns`, `Logout`).
     - `ভাষা / Language` toggle (`EN` ↔ `বাংলা`).
   - *(Note: NO Admin Panel link or Seller link appears anywhere on the Customer Storefront.)*
2. **Main Sticky Header (`#ffffff`, sticky top-0 z-40):**
   - Left: **Site Logo** (links to `/`).
   - Center: **Search Bar** (`#eff0f5`, placeholder `"Search in [SiteName]"`):
     - Focus shows recent searches + clickable **Trending Hotwords** chips.
     - Typing (250ms debounce) shows live autocomplete suggestions.
     - Right `#f85606` Search button → `/catalog?q=<query>`.
   - Right: **Notification Bell Icon** (unread badge, when logged in) + **Cart Icon** (`ShoppingCart` + `#f85606` live count badge → `/cart`).
3. **Sub-Header Category Bar:** `Categories ⌄` 3-level nested Mega-Menu.
4. **Floating Widgets (Bottom-Right Fixed):**
   - **`Messages` Pill Button:** Opens **Customer Support Live Chat Drawer** (real-time WebSocket chat with Store Support Team, supports attaching product cards & images).
   - **Scroll-to-Top Button:** Smooth-scrolls to top.

---

## 2. Home Page (`/`)

1. **Hero Section (`max-w-[1188px]`):**
   - **Left Category Sidebar (Desktop):** Level-1 categories with icons; hover opens Level-2/3 flyout.
   - **Center Hero Carousel:** Auto-sliding banners (4s), arrows + dots, links to campaigns/categories/products.
   - **Right Promo / PWA Install Card (Configurable in Admin):** Highlights `4.8 Rated`, `Free Delivery`, `Install Web App (PWA)` button.
2. **Campaign & Service Shortcut Strip:** Horizontal icon cards (`Mart`, `Fashion`, `Official Mall`, `Free Delivery`, `Flash Sale`, `Voucher Max`, `New Arrivals`).
3. **Flash Sale Section:** `Flash Sale` + `On Sale Now` + **Live Countdown Timer** (`HH : MM : SS`) + `SHOP ALL PRODUCTS` (`/flash-sale`) + 6-col (2-col mobile) cards with price, strikethrough, `-XX%`, and stock progress bar.
4. **Official Brands / Mall Strip:** Verified brand cards linking to `/catalog?brand=[slug]`.
5. **Categories Grid (`Categories` / `বিভাগসমূহ`):** 8-col desktop / 4-col mobile grid.
6. **Just For You (`শুধুমাত্র আপনার জন্য`):** 6-col desktop / 2-col mobile feed + `LOAD MORE` button. Card shows image, `Mall`/`Choice`/`Free Delivery` badge, hover Wishlist Heart, 2-line title, price, `-XX%`, 5-star rating + `(count)` + `X sold`.
7. **Recently Viewed Products:** Horizontal strip persisted per user/browser.
8. **Global Footer (`#f4f4f6`):** `Customer Care`, `About [SiteName]`, `Install App (PWA)`, `Payment Methods` icons (`COD`, `bKash`, `Nagad`, `Rocket`, `Visa`, `Mastercard`, `Amex`), `Verified by` + `DBID`, `Follow Us` social icons, Copyright.

---

## 3. Catalog & Search Page (`/catalog` & `/category/[slug]`)

- **Top Bar:** Breadcrumb, Heading, Item Count, `Sort By` (`Best Match`, `Price: Low-High`, `Price: High-Low`, `Top Sales`, `Newest`), Grid/List View Toggle, Active filter chips.
- **Left Faceted Filter Sidebar (Drawer on Mobile):** Category tree, Brand checkboxes, Service & Promotion (`New Arrival`, `Mall`, `Flash Sale`, `Free Delivery`, `COD`, `Voucher`, `Choice`, `Coins`), Shipped From, Price `Min-Max`, Rating (`5★`..`1★ & Up`), and **Dynamic Category Attributes** (`category_attributes`).
- **Results:** Product Grid/List + Pagination.
- **Category SEO Guide:** Rich-text SEO article (`categories.seo_description_html`) at bottom of category pages.

---

## 4. Product Detail Page (`/products/[slug]`)

- **Breadcrumb:** `Home > Level-1 > Level-2 > Product Title`.
- **Left Column:** Main image (zoom + lightbox) + thumbnail strip (supports video).
- **Middle Column:** `Mall`/`Official` badge + **Share** & **Wishlist Heart** icons + `H1` Title + 5-star rating + `Ratings (count)` + `Answered Questions (count)` + `Brand` link + `Collect Voucher` chips + Price + Original Price + `-XX%` + Variant selectors (Color swatches, Size/Storage) + Quantity stepper + **`Buy Now`** (`#2abbe8`) & **`Add to Cart`** (`#f85606`) *(sticky bottom bar on mobile)*.
- **Right Column:**
  - `Delivery Options`: Area selector (`CHANGE` modal), Standard Delivery ETA & Fee, `Cash on Delivery Available` (or `Partial Advance Required` if enabled).
  - `Return & Warranty`: `X Days Easy Return`, Warranty info.
  - `Sold By`: **`[SiteName] Official Store`** (Verified badge) + **`Chat Now`** button (opens Support Chat with this product attached).
- **Below Fold:** Specifications & Description, Ratings & Reviews (star breakdown, photo filter, verified badge, admin reply), Q&A (ask question + answers), Related Products.

---

## 5. Additional Pages, Auth, Cart, Checkout & Account

- **Flash Sale (`/flash-sale`):** Time-slot tabs, live countdown, category pills, flash deal cards.
- **Product Compare (`/compare`):** Side-by-side comparison of 2–4 products.
- **Guest Order Tracking (`/track-order`):** Track by `Order Number` + `Phone/Email`.
- **Guest Browsing vs. Auth Gate:**
  - Any visitor can browse Home, Catalog, Search, Filters, Product Details, Reviews, Q&A, Compare, and add items to a local Guest Cart **without logging in**.
  - Clicking **Wishlist (`Heart`)**, **`Buy Now`**, or **`Proceed to Checkout`** while logged out opens the Login/Sign Up modal (or `/login`). Immediately after authentication, the pending action auto-completes (product is saved to Wishlist or Guest Cart merges into Account Cart and proceeds to Checkout).
- **Auth (`/login`, `/register`, `/forgot-password`):**
  - **1-Click Google Authentication (OAuth 2.0):** `Continue with Google` button opens Google account chooser and signs in/registers immediately (no extra OTP needed since Google verifies email). Configured from Admin Panel (`Client ID` & `Secret`).
  - **Email + Password Sign Up:** User enters `Full Name`, `Email`, `Password` → clicks `Continue` → receives a **6-digit Verification Code (OTP)** in their email → enters OTP (with 60s `Resend Code`) → account is created/verified and auto-logged in.
  - **Forgot Password:** User clicks `Forgot Password?` → enters registered `Email` → backend verifies account exists and sends a new **6-digit Reset OTP** to their email → user enters OTP → sets `New Password` + `Confirm Password` (invalidates old sessions).
  - Protected with Cloudflare Turnstile.
- **Unified Cart (`/cart`):** Single store cart (no multi-seller split), `Select All`, item checkbox, Qty `+/-`, Delete, Move to Wishlist, Order Summary, Voucher input, `PROCEED TO CHECKOUT`.
- **Checkout (`/checkout`):** Shipping Address (select/add), Delivery Summary, Payment Method (`COD`, `COD + Delivery Advance`, `bKash`, `Nagad`, `SSLCommerz`, `Manual MFS TrxID`), `PLACE ORDER` → `/order-success/[orderNumber]` with PDF Invoice.
- **Customer Account (`/account/*`):** Profile, Address Book, My Orders (timeline, cancel, Buy Again, Invoice), Returns & Refunds (with photo upload), My Reviews, Wishlist, Vouchers & Coins, Notifications.
