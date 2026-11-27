# 05 — Payments, Courier Integration, Notifications & PWA Spec

> **STRICT RULE:** All payments (COD and Advance) belong 100% to the Platform Owner (Super Admin). There are no third-party sellers or commissions.

---

## 1. Payment Methods & Checkout Flows

All gateways are toggled and configured from **Admin Panel → Settings → Payment Gateways**:

1. **Cash on Delivery (COD):**
   - Standard COD: Customer pays full `total_amount` to the courier upon delivery.
   - **Optional Delivery-Charge Advance (`cod_partial_advance`):** Admin can toggle a rule requiring first-time or high-risk customers (or all COD orders) to pay the delivery fee (`৳ 60–120`) in advance via bKash/Nagad/SSLCommerz, with the remaining product price collected as COD. Reduces fake orders by ~95%.
2. **Official Payment Gateway APIs (Automated):**
   - **bKash Tokenized Checkout API:** Redirects to official bKash screen → verifies `paymentID` & `trxID` server-side → auto-confirms order.
   - **Nagad Merchant API:** Official Nagad checkout + server-side verification.
   - **SSLCommerz / UddoktaPay / Stripe:** Supports Visa, Mastercard, Amex, Rocket, and mobile banking with HMAC/IPN webhook signature verification.
3. **Manual MFS Payment (`manual_mfs` — Send Money / Merchant):**
   - Displays Admin's configured bKash/Nagad/Rocket number and QR code.
   - Customer sends money and submits **Sender Phone Number** + **Transaction ID (`TrxID`)**.
   - Order enters `payment_status: 'unpaid'` (`Pending Verification`) until Admin/Order Manager verifies the `TrxID` and clicks **`Approve Payment`** or **`Reject`** in `/admin/orders`.
   - Duplicate `TrxID` reuse is strictly blocked (`UNIQUE` constraint on `payment_transactions.trx_id`).

---

## 2. Courier Integration (Steadfast / Pathao / RedX)

1. **Admin Configuration (`/admin/settings/courier`):**
   - Admin enters their own Merchant API Key & Secret for **Steadfast**, **Pathao Courier**, and/or **RedX**, plus Pickup Address & Contact Phone.
2. **1-Click Parcel Booking (`/admin/orders`):**
   - When Delivery Manager/Admin marks an order `Packed`, clicking **`Book Courier`** sends the customer's address, phone, weight, and `due_cod_amount` to the selected Courier API.
   - Backend saves `consignment_id`, `tracking_code`, and generates a printable **PDF Shipping Label + Invoice**.
3. **Automated Tracking & Return Sync:**
   - Courier webhooks (or scheduled polling) automatically update `courier_bookings.courier_status` and `orders.order_status` (`Shipped` → `Delivered` or `Returned`).
   - If `Returned`, stock can be 1-click restored from the Admin return screen, and the customer's phone `risk_score` is automatically incremented.

---

## 3. Multi-Email OTP, Real-Time Order Alerts & Admin Broadcasts

1. **Multi-Email Provider & Auto-Rotation (Zero-Code in Admin Panel):**
   - Admin Panel → **Settings → Email & OTP Providers** allows adding **multiple free/paid email accounts** simultaneously:
     - **Brevo** (300/day free, no card)
     - **Gmail SMTP** (Gmail + 16-char Google App Password, ~500/day free, no card)
     - **Resend** (3,000/month free, no card)
     - **Custom SMTP**
   - Each provider has a `Daily Limit` and `Priority`. If Provider 1 hits its daily limit or fails, the backend **automatically rotates/fails over to Provider 2**, allowing 20,000–30,000+ free OTPs/emails per month across multiple accounts. Includes **`Send Test Email`**.
2. **Customizable Company Name & Email Templates (Resellable):**
   - Admin Panel → **Settings → Email Templates** lets each site owner edit the **Sender / Company Name**, **Subject**, and **Body** for `Sign Up OTP`, `Forgot Password OTP`, and `Order Status Updates` using dynamic variables (`{{company_name}}`, `{{company_logo}}`, `{{user_name}}`, `{{otp_code}}`, `{{expire_minutes}}`)—so every buyer of the folder sends emails under their own brand without editing code.
3. **Email OTP Verification (Sign Up & Forgot Password):**
   - 6-digit hashed OTP (`otp_codes`), 10-minute expiry, max 5 attempts, 60-second resend cooldown.
3. **Automatic Real-Time Order Notifications:**
   - Every order status change (`Placed`, `Confirmed`, `Packed`, `Shipped`, `Delivered`, `Cancelled`, `Refunded`) automatically triggers:
     - **In-App Bell Notification** (live via WebSocket/SSE)
     - **PWA Web Push Notification** (if user opted in)
     - **Gmail / Email Receipt** (with order summary & tracking link)
4. **Admin Custom Broadcast (`/admin/notifications`):**
   - Super Admin or *Notification Manager* can compose a custom Title, Message, Optional Image, and Target Link, and send to:
     - **All Customers** / **Selected Customers** / **Team Admins**
     - Channels: `In-App Bell`, `Web Push`, `Gmail Email` (selectable checkboxes).

---

## 4. Installable Web App (PWA)

- **Manifest (`/manifest.json`) & Service Worker:** Dynamically reads Site Name, Short Name, Theme Color (`--brand-primary`), and App Icons (`192x192`, `512x512`) from `site_settings`.
- **Install Prompt:** Top bar `Save More on App`, Hero Promo Card, and Footer `Install App` button trigger the native `beforeinstallprompt` (on Android/Desktop Chrome/Edge) or show a clean 2-step iOS Safari `"Add to Home Screen"` guide.
- **Benefits:** Full-screen app experience, instant loading via cached shell, and Web Push notification support without Play Store fees.
