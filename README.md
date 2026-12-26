# KAREVO Mobile App (React Native / Expo)

Single unified mobile application matching the **KAREVO** web UI (navy `#011631` + teal `#00F5E9` theme) with **only CMS & live API-integrated features** — including both **Customer discovery/enquiry** and **Garage Partner Registration**.

## Run on Your Computer or Phone
```powershell
cd "$env:USERPROFILE\Downloads\karevo-mobile"
npm install
npx expo start
```
- Scan the QR code with **Expo Go** on Android/iPhone (tap the gear icon inside the app and set your PC's Wi-Fi IP, e.g. `http://192.168.1.x:8080`, so your phone can reach your backend).
- Or press **`w`** to preview in the browser, or **`a`** for an Android emulator (`http://10.0.2.2:8080`).

## Security Note on Customer OTP Login
Customer OTP verification (`POST /api/v1/auth/token/otp`) requires the server-side `WEBSITE_CLIENT_SECRET`, which must **never** be shipped inside a mobile app. When the backend adds a public mobile OAuth client or mobile BFF endpoint, Customer Login, My Vehicles, My Bookings, and Instant Booking confirmation can be wired directly into this same app.
